'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { dateKey } from '@/lib/domain';
import { createRepCounter, measurePose, posePhase } from '@/lib/pose-reps';
import {
  poseExerciseSchema,
  poseExercises,
  poseLibrarySchema,
  thresholdsFromSamples,
  type PoseRule,
} from '@/lib/pose-exercise';
import type { Mutation } from '@/lib/types';
import Modal from './modal';
import PoseRuleEditor from './pose-rule-editor';

type Scan = {
  stream?: MediaStream;
  tracker?: PoseLandmarker;
  frame?: number;
};
type Set = { exercise: string; reps: number; weight_kg: number };
type Position = 'start' | 'end';
type SampleRequest = { position: Position; startsAt: number; angles: number[] };
const blankRule: PoseRule = {
  label: '',
  group: '',
  joint: 'knee',
  posture: 'any',
  startAngle: NaN,
  endAngle: NaN,
  source: '',
  license: '',
};

export default function PoseWorkout({
  onSave,
  onClose,
  mode,
}: {
  onSave: (mutation: Mutation) => Promise<boolean>;
  onClose: () => void;
  mode: 'cloud' | 'demo';
}) {
  const video = useRef<HTMLVideoElement>(null);
  const scan = useRef<Scan | null>(null);
  const saveId = useRef<string | null>(null);
  const request = useRef<SampleRequest | null>(null);
  const captured = useRef<Partial<Record<Position, number>>>({});
  const [exercise, setExercise] = useState('squat');
  const [library, setLibrary] = useState<Record<string, PoseRule>>({});
  const [draft, setDraft] = useState<{ id: string; rule: PoseRule } | null>(null);
  const [samples, setSamples] = useState<Partial<Record<Position, number>>>({});
  const [sampling, setSampling] = useState(false);
  const [target, setTarget] = useState(8);
  const [reps, setReps] = useState(0);
  const [sets, setSets] = useState<Set[]>([]);
  const [status, setStatus] = useState('');
  const [active, setActive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [validation, setValidation] = useState('');
  const storageKey = 'jarvis-pose-exercises-v1:' + mode;
  const rules = { ...poseExercises, ...library } as Record<string, PoseRule>;
  const selectedRule = rules[exercise];
  const validSets =
    sets.length > 0 &&
    sets.every((set) => Number.isInteger(set.reps) && set.reps >= 1 && set.reps <= 1000);

  useEffect(() => {
    try {
      const stored = poseLibrarySchema.safeParse(
        JSON.parse(localStorage.getItem(storageKey) || '{}'),
      );
      if (stored.success) setLibrary(stored.data);
      else setValidation('Không đọc được thư viện bài tập trên thiết bị.');
    } catch {
      setValidation('Không đọc được thư viện bài tập trên thiết bị.');
    }
  }, [storageKey]);

  const release = useCallback(() => {
    const current = scan.current;
    scan.current = null;
    request.current = null;
    if (current?.frame !== undefined) cancelAnimationFrame(current.frame);
    current?.stream?.getTracks().forEach((track) => track.stop());
    current?.tracker?.close();
    if (video.current) video.current.srcObject = null;
  }, []);

  const stop = useCallback(
    (message: string) => {
      release();
      setActive(false);
      setSampling(false);
      setStatus(message);
    },
    [release],
  );

  useEffect(() => {
    function onVisibility() {
      if (document.hidden && scan.current) stop('Camera đã tắt khi bạn rời tab.');
    }
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [release, stop]);

  function editRule(id?: string) {
    captured.current = {};
    setSamples({});
    setValidation('');
    setStatus('');
    setDraft(
      id ? { id, rule: { ...rules[id] } } : { id: crypto.randomUUID(), rule: { ...blankRule } },
    );
  }

  function changeRule(rule: PoseRule) {
    if (draft && (draft.rule.joint !== rule.joint || draft.rule.posture !== rule.posture)) {
      captured.current = {};
      setSamples({});
    }
    setDraft((old) => old && { ...old, rule });
    setValidation('');
  }

  function closeEditor() {
    stop('');
    setDraft(null);
    setValidation('');
  }

  function saveRule() {
    if (!draft) return;
    const parsed = poseExerciseSchema.safeParse(draft.rule);
    if (!parsed.success) {
      setValidation(
        parsed.error.issues[0]?.path[0] === 'label'
          ? 'Nhập tên bài tập.'
          : 'Nhập hai góc từ 0° đến 180°, cách nhau ít nhất 20°.',
      );
      return;
    }
    try {
      const stored = poseLibrarySchema.parse(JSON.parse(localStorage.getItem(storageKey) || '{}'));
      const next = { ...stored, [draft.id]: parsed.data };
      localStorage.setItem(storageKey, JSON.stringify(next));
      setLibrary(next);
      setExercise(draft.id);
      closeEditor();
      setStatus('Đã lưu quy tắc trên thiết bị này.');
    } catch {
      setValidation('Không lưu được thư viện bài tập trên thiết bị.');
    }
  }

  function scheduleSample(position: Position) {
    if (!scan.current?.tracker || request.current) {
      setStatus('Đợi bộ nhận diện sẵn sàng rồi lấy mẫu.');
      return;
    }
    request.current = { position, startsAt: performance.now() + 3000, angles: [] };
    setSampling(true);
    setStatus('Vào tư thế và giữ yên. Camera sẽ lấy mẫu sau 3 giây…');
  }

  function sampleAngle(measured: number | null, time: number) {
    const sample = request.current;
    if (!sample || time < sample.startsAt) return;
    if (measured === null) sample.angles = [];
    else sample.angles.push(measured);
    if (sample.angles.length < 5 && time - sample.startsAt < 1600) return;
    request.current = null;
    setSampling(false);
    const angles = sample.angles.sort((a, b) => a - b);
    if (angles.length < 5 || angles[4] - angles[0] > 12) {
      setStatus('Mẫu chưa ổn định. Giữ khớp trong khung và thử lại.');
      return;
    }
    const value = Math.round(angles[2]);
    const next = { ...captured.current, [sample.position]: value };
    captured.current = next;
    setSamples(next);
    if (next.start === undefined || next.end === undefined) {
      setStatus('Đã lấy một mẫu. Lấy thêm tư thế còn lại.');
      return;
    }
    const thresholds = thresholdsFromSamples(next.start, next.end);
    if (!thresholds) {
      setStatus('Hai mẫu quá gần nhau. Hãy lấy lại một tư thế hoặc nhập ngưỡng bằng tay.');
      return;
    }
    setDraft((old) => old && { ...old, rule: { ...old.rule, ...thresholds } });
    setStatus('Đã tính hai ngưỡng từ mẫu. Bạn có thể chỉnh góc trước khi lưu.');
  }

  async function start(calibrating = false) {
    const rule = calibrating ? draft?.rule : selectedRule;
    if (!rule || scan.current || !video.current || (!calibrating && sets.length >= 100)) return;
    const element = video.current;
    const current: Scan = {};
    scan.current = current;
    setActive(true);
    setReps(0);
    setStatus('Đang mở camera và tải bộ nhận diện…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        stop('Trình duyệt này chưa mở được camera. Bạn có thể ghi set thủ công.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (scan.current !== current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      current.stream = stream;
      stream.getVideoTracks().forEach((track) => {
        track.addEventListener(
          'ended',
          () => {
            if (scan.current === current) stop('Camera đã ngắt. Hãy thử mở lại.');
          },
          { once: true },
        );
      });
      element.srcObject = stream;
      await element.play();
      const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
      if (scan.current !== current) return;
      const files = await FilesetResolver.forVisionTasks('/pose/runtime', false);
      if (scan.current !== current) return;
      const tracker = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: '/pose/pose-landmarker-lite-v1.task' },
        runningMode: 'VIDEO',
        numPoses: 1,
      });
      if (scan.current !== current) {
        tracker.close();
        return;
      }
      current.tracker = tracker;
      const countRep = createRepCounter();
      let total = 0;
      let lastFrame = -1;
      let lastScan = -Infinity;
      let previousStatus = '';
      const detect = (time: number) => {
        if (scan.current !== current) return;
        try {
          if (
            element.readyState >= 2 &&
            time - lastScan >= 80 &&
            lastFrame !== element.currentTime
          ) {
            lastFrame = element.currentTime;
            lastScan = time;
            const result = tracker.detectForVideo(element, time);
            const measured = measurePose(
              rule,
              result.worldLandmarks[0] ?? [],
              result.landmarks[0] ?? [],
            );
            const phase = posePhase(rule, measured);
            const message =
              measured === null
                ? 'Đứng hoặc nằm nghiêng so với camera, giữ toàn thân trong khung.'
                : 'Đang theo dõi chuyển động.';
            if (!request.current && previousStatus !== message) {
              previousStatus = message;
              setStatus(message);
            }
            if (calibrating) {
              sampleAngle(measured, time);
            } else if (countRep(phase, time)) {
              total++;
              setReps(total);
              if (total === target) {
                setSets((existing) => [
                  ...existing,
                  { exercise: rule.label, reps: total, weight_kg: 0 },
                ]);
                stop('Đủ số lần. Đã thêm 1 set vào buổi tập.');
                return;
              }
            }
          }
          current.frame = requestAnimationFrame(detect);
        } catch {
          stop('Bộ nhận diện bị gián đoạn. Bạn có thể mở lại camera hoặc ghi thủ công.');
        }
      };
      current.frame = requestAnimationFrame(detect);
    } catch (error) {
      if (scan.current !== current) return;
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      stop(
        denied
          ? 'Bạn chưa cấp quyền camera. Hãy kiểm tra quyền của trang.'
          : 'Không mở được camera hoặc bộ nhận diện. Bạn có thể ghi set thủ công.',
      );
    }
  }

  async function save() {
    if (active || saving || !validSets) return;
    setSaving(true);
    saveId.current ??= crypto.randomUUID();
    try {
      const ok = await onSave({
        entity: 'workouts',
        action: 'create',
        id: saveId.current,
        data: { title: 'Buổi tập camera', date: dateKey(), duration_min: 0, sets, notes: '' },
      });
      if (ok) onClose();
      else setStatus('Chưa lưu được buổi tập. Các set vẫn còn ở đây để thử lại.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={draft ? 'Quy tắc đếm bài tập' : 'Đếm set bằng camera'}
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="form-stack pose-workout">
        <p>Đặt camera ngang, quay từ bên cạnh. Video được xử lý trên thiết bị.</p>
        <video ref={video} playsInline muted hidden={!active} aria-label="Xem trước camera" />
        {status && <p role="status">{status}</p>}
        {validation && <p role="alert">{validation}</p>}
        {draft ? (
          <PoseRuleEditor
            rule={draft.rule}
            onChange={changeRule}
            onImport={(rule) => {
              if (scan.current) stop('');
              captured.current = {};
              setSamples({});
              changeRule(rule);
            }}
            onSave={saveRule}
            onCancel={closeEditor}
            onSample={scheduleSample}
            onCamera={() => (active ? stop('Đã tắt camera mẫu.') : void start(true))}
            active={active}
            sampling={sampling}
            samples={samples}
          />
        ) : (
          <>
            <div className="form-grid">
              <label>
                Động tác
                <select
                  value={exercise}
                  disabled={active || saving}
                  onChange={(e) => {
                    setExercise(e.target.value);
                    setReps(0);
                  }}
                >
                  {Object.entries(rules).map(([id, item]) => (
                    <option key={id} value={id}>
                      {item.label}
                      {item.group ? ' · ' + item.group : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Số lần trong một set
                <input
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={target || ''}
                  disabled={active || saving}
                  onChange={(e) => setTarget(e.currentTarget.valueAsNumber || 0)}
                />
              </label>
            </div>
            <p aria-live="polite">
              {reps}/{target || '—'} lần
            </p>
            <div className="button-row">
              <button
                type="button"
                className="button secondary"
                disabled={active || saving}
                onClick={() => editRule()}
              >
                Thêm bài tập
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={active || saving}
                onClick={() => editRule(exercise)}
              >
                Sửa quy tắc bài này
              </button>
            </div>
            <div className="button-row">
              {active ? (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => stop('Đã tắt camera. Các lần chưa đủ set chưa được ghi.')}
                >
                  Tắt camera
                </button>
              ) : (
                <button
                  type="button"
                  className="button secondary"
                  disabled={
                    saving ||
                    sets.length >= 100 ||
                    !Number.isInteger(target) ||
                    target < 1 ||
                    target > 100
                  }
                  onClick={() => void start()}
                >
                  Bắt đầu set
                </button>
              )}
              <button
                type="button"
                className="button primary"
                disabled={active || saving || !validSets}
                onClick={() => void save()}
              >
                Lưu buổi tập
              </button>
            </div>
            {sets.length > 0 && (
              <ol aria-label="Các set đã đếm">
                {sets.map((set, index) => (
                  <li key={index}>
                    {set.exercise}{' '}
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      disabled={active || saving}
                      aria-label={`Số lần của set ${index + 1}`}
                      value={set.reps || ''}
                      onChange={(event) => {
                        const nextReps = event.currentTarget.valueAsNumber;
                        setSets((existing) =>
                          existing.map((entry, i) =>
                            i === index ? { ...entry, reps: nextReps } : entry,
                          ),
                        );
                      }}
                    />{' '}
                    lần{' '}
                    <button
                      type="button"
                      disabled={active || saving}
                      onClick={() => setSets((existing) => existing.filter((_, i) => i !== index))}
                      aria-label={`Bỏ set ${index + 1}`}
                    >
                      Bỏ
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <p className="hint">
              Camera chỉ đếm theo các mốc chuyển động nhìn thấy được. Kết quả không đánh giá toàn bộ
              kỹ thuật tập.
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
