'use client';

import { useState } from 'react';
import type { Mutation, Task } from '@/lib/types';
import Modal from './modal';

export default function CloseDay({
  completed,
  open,
  tomorrow,
  disabled,
  onSave,
  onClose,
}: {
  completed: Task[];
  open: Task[];
  tomorrow: string;
  disabled: boolean;
  onSave: (operations: Mutation[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [error, setError] = useState(false);
  const picked = open.filter((task) => selected[task.id] === task.version);

  async function moveTasks() {
    setError(false);
    const ok = await onSave(
      picked.map((task) => ({
        entity: 'tasks',
        action: 'update',
        id: task.id,
        expectedVersion: task.version,
        data: { due_date: tomorrow },
      })),
    );
    if (ok) onClose();
    else setError(true);
  }

  return (
    <Modal title="Chốt ngày" onClose={onClose}>
      <div className="close-day">
        <h3>Đã xong hôm nay · {completed.length}</h3>
        {completed.length > 0 && (
          <ul>
            {completed.map((task) => (
              <li key={task.id}>{task.title}</li>
            ))}
          </ul>
        )}
        {open.length > 0 ? (
          <fieldset disabled={disabled}>
            <legend>Chọn việc chuyển sang ngày mai</legend>
            {open.map((task) => (
              <label key={task.id}>
                <input
                  type="checkbox"
                  checked={selected[task.id] === task.version}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    setSelected((current) => {
                      const next = { ...current };
                      if (checked) next[task.id] = task.version;
                      else delete next[task.id];
                      return next;
                    });
                  }}
                />
                {task.title}
              </label>
            ))}
          </fieldset>
        ) : (
          <p>Không còn việc đến hạn cần chuyển.</p>
        )}
        {error && (
          <p role="alert">
            Chưa chuyển được việc. Hãy kiểm tra kết nối hoặc tải lại danh sách rồi thử lại.
          </p>
        )}
        <div className="button-row">
          <button type="button" className="button secondary" onClick={onClose}>
            Đóng
          </button>
          {open.length > 0 && (
            <button
              type="button"
              className="button primary"
              disabled={disabled || !picked.length}
              onClick={() => void moveTasks()}
            >
              Chuyển {picked.length || ''} việc sang mai
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
