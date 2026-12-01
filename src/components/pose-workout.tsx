'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { PoseLandmarker } from '@mediapipe/tasks-vision';
import { dateKey } from '@/lib/domain';
import { createRepCounter, poseExercises, posePhase, type PoseExercise } from '@/lib/pose-reps';
import type { Mutation } from '@/lib/types';
import Modal from './modal';

type Scan = {
  stream?: MediaStream;
  tracker?: PoseLandmarker;
  frame?: number;
};
type Set = { exercise: string; reps: number; weight_kg: number };

export default function PoseWorkout({
  onSave,
  onClose,
}: {
  onSave: (mutation: Mutation) => Promise<boolean>;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const scan = useRef<Scan | null>(null);
  const saveId = useRef<string | null>(null);
  const [exercise, setExercise] = useState<PoseExercise>('squat');
  const [target, setTarget] = useState(8);
  const [reps, setReps] = useState(0);
  const [sets, setSets] = useState<Set[]>([]);
  const [status, setStatus] = useState('');
  const [active, setActive] = useState(false);
  const [saving, setSaving] = useState(false);

  const release = useCallback(() => {
    const current = scan.current;
    scan.current = null;
    if (current?.frame !== undefined) cancelAnimationFrame(current.frame);
    current?.stream?.getTracks().forEach((track) => track.stop());
    current?.tracker?.close();
    if (video.current) video.current.srcObject = null;
  }, []);

  const stop = useCallback(
    (message: string) => {
      release();
      setActive(false);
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

  async function start() {
    if (scan.current || !video.current || sets.length >= 100) return;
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
            const phase = posePhase(
              exercise,
              result.worldLandmarks[0] ?? [],
              result.landmarks[0] ?? [],
            );
            const message =
              phase === 'missing'
                ? 'Đứng hoặc nằm nghiêng so với camera, giữ toàn thân trong khung.'
                : 'Đang theo dõi chuyển động.';
            if (previousStatus !== message) {
              previousStatus = message;
              setStatus(message);
            }
            if (countRep(phase, time)) {
              total++;
              setReps(total);
              if (total === target) {
                setSets((existing) => [
                  ...existing,
                  { exercise: poseExercises[exercise].label, reps: total, weight_kg: 0 },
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
    if (active || saving || !sets.length) return;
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
      title="Đếm set bằng camera"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <div className="form-stack pose-workout">
        <p>Đặt camera ngang, quay từ bên cạnh. Video được xử lý trên thiết bị.</p>
        <div className="form-grid">
          <label>
            Động tác
            <select
              value={exercise}
              disabled={active || saving}
              onChange={(e) => setExercise(e.target.value as PoseExercise)}
            >
              {Object.entries(poseExercises).map(([id, item]) => (
                <option key={id} value={id}>
                  {item.label} · {item.group}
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
        <video ref={video} playsInline muted hidden={!active} aria-label="Xem trước camera" />
        <p role="status">
          {reps}/{target || '—'} lần{status ? ' · ' + status : ''}
        </p>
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
            disabled={active || saving || !sets.length}
            onClick={() => void save()}
          >
            Lưu buổi tập
          </button>
        </div>
        {sets.length > 0 && (
          <ol aria-label="Các set đã đếm">
            {sets.map((set, index) => (
              <li key={index}>
                {set.exercise} · {set.reps} lần{' '}
                <button
                  type="button"
                  disabled={saving}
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
          Camera chỉ đếm theo các mốc chuyển động nhìn thấy được. Kết quả không đánh giá toàn bộ kỹ
          thuật tập.
        </p>
      </div>
    </Modal>
  );
}
