'use client';

import { useRef, useState } from 'react';
import { importPoseRule, poseJoints, poseRuleFileSchema, type PoseRule } from '@/lib/pose-exercise';

export default function PoseRuleEditor({
  rule,
  onChange,
  onImport,
  onSave,
  onCancel,
  onSample,
  onCamera,
  active,
  sampling,
  samples,
}: {
  rule: PoseRule;
  onChange: (rule: PoseRule) => void;
  onImport: (rule: PoseRule) => void;
  onSave: () => void;
  onCancel: () => void;
  onSample: (position: 'start' | 'end') => void;
  onCamera: () => void;
  active: boolean;
  sampling: boolean;
  samples: { start?: number; end?: number };
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  async function importRule(file: File) {
    try {
      if (file.size > 16000) throw new Error('Tệp quy tắc quá lớn.');
      onImport(importPoseRule(JSON.parse(await file.text())));
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đọc được quy tắc.');
    }
  }
  function download() {
    const result = poseRuleFileSchema.safeParse({ version: 1, rule });
    if (!result.success) {
      setError('Điền tên bài và hai ngưỡng góc hợp lệ trước khi xuất.');
      return;
    }
    const blob = new Blob([JSON.stringify(result.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'jarvis-quy-tac-bai-tap.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <div className="form-stack">
      <div className="form-grid">
        <label>
          Tên bài tập
          <input
            maxLength={100}
            value={rule.label}
            onChange={(e) => onChange({ ...rule, label: e.target.value })}
          />
        </label>
        <label>
          Nhóm cơ
          <input
            maxLength={80}
            value={rule.group}
            onChange={(e) => onChange({ ...rule, group: e.target.value })}
          />
        </label>
        <label>
          Khớp dùng để đếm
          <select
            disabled={active}
            value={rule.joint}
            onChange={(e) => onChange({ ...rule, joint: e.target.value as PoseRule['joint'] })}
          >
            {Object.entries(poseJoints).map(([id, joint]) => (
              <option key={id} value={id}>
                {joint.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tư thế thân người
          <select
            disabled={active}
            value={rule.posture}
            onChange={(e) => onChange({ ...rule, posture: e.target.value as PoseRule['posture'] })}
          >
            <option value="any">Bất kỳ</option>
            <option value="horizontal">Nằm ngang, thân gần thẳng</option>
          </select>
        </label>
        <label>
          Ngưỡng góc bắt đầu (°)
          <input
            type="number"
            min={0}
            max={180}
            disabled={sampling}
            value={Number.isFinite(rule.startAngle) ? rule.startAngle : ''}
            onChange={(e) => onChange({ ...rule, startAngle: e.target.valueAsNumber })}
          />
        </label>
        <label>
          Ngưỡng góc cuối (°)
          <input
            type="number"
            min={0}
            max={180}
            disabled={sampling}
            value={Number.isFinite(rule.endAngle) ? rule.endAngle : ''}
            onChange={(e) => onChange({ ...rule, endAngle: e.target.valueAsNumber })}
          />
        </label>
        <label>
          Nguồn tham khảo
          <input
            maxLength={500}
            value={rule.source}
            onChange={(e) => onChange({ ...rule, source: e.target.value })}
          />
        </label>
        <label>
          Giấy phép nguồn
          <input
            maxLength={100}
            value={rule.license}
            onChange={(e) => onChange({ ...rule, license: e.target.value })}
          />
        </label>
      </div>
      <p className="hint">
        Một lần hợp lệ đi từ tư thế bắt đầu đến tư thế cuối rồi trở về. Khi lấy mẫu, camera đợi 3
        giây để bạn vào tư thế.
      </p>
      <details>
        <summary>Định dạng dữ liệu nguồn mở</summary>
        <p>
          Xuất quy tắc từ bài có sẵn để lấy mẫu JSON. Với dữ liệu góc, dùng <code>version: 1</code>,{' '}
          <code>exercise</code> chứa tên, nhóm cơ, khớp, tư thế, nguồn và giấy phép, cùng{' '}
          <code>samples.start</code> và <code>samples.end</code> là hai danh sách góc theo độ.
        </p>
      </details>
      <div className="button-row">
        <button type="button" className="button secondary" onClick={onCamera}>
          {active ? 'Tắt camera mẫu' : 'Mở camera lấy mẫu'}
        </button>
        {active && (
          <>
            <button
              type="button"
              className="button secondary"
              disabled={sampling}
              onClick={() => onSample('start')}
            >
              Lấy mẫu đầu{samples.start !== undefined ? ` · ${samples.start}°` : ''}
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={sampling}
              onClick={() => onSample('end')}
            >
              Lấy mẫu cuối{samples.end !== undefined ? ` · ${samples.end}°` : ''}
            </button>
          </>
        )}
      </div>
      <div className="button-row">
        <input
          ref={fileRef}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void importRule(file);
            e.target.value = '';
          }}
        />
        <button
          type="button"
          className="button secondary"
          disabled={active}
          onClick={() => fileRef.current?.click()}
        >
          Nhập JSON
        </button>
        <button type="button" className="button secondary" onClick={download}>
          Xuất JSON mẫu
        </button>
        <button type="button" className="button secondary" onClick={onCancel}>
          Quay lại
        </button>
        <button type="button" className="button primary" disabled={sampling} onClick={onSave}>
          Lưu quy tắc
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
