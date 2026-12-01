'use client';
import { useEffect, useRef, useState } from 'react';
import { Inbox, X } from 'lucide-react';
import { classifyCapture, captureSchema, type Capture, type CaptureEvent } from '@/lib/capture';
import {
  acknowledgeCaptureEvent,
  mergeRemoteCaptures,
  pendingCaptureEvents,
  readLocalCaptures,
  rebaseCapture,
  saveLocalCapture,
} from '@/lib/local-first/store';
import { enrichCaptureLink, listCloudCaptures, syncCaptureEvent } from '@/app/capture-actions';
import type { Mutation, Project } from '@/lib/types';
import type { FieldConflict } from '@/lib/local-first/merge';

function fromCloud(value: Record<string, unknown>, owner: string): Capture {
  return captureSchema.parse({
    id: value.id,
    owner,
    kind: value.kind,
    original: value.original,
    url: value.url,
    normalizedUrl: value.normalized_url,
    title: value.title,
    author: value.author,
    coverUrl: value.cover_url,
    notes: value.notes,
    tags: value.tags,
    projectId: value.project_id,
    status: value.status,
    source: value.source,
    version: value.version,
    createdAt: new Date(String(value.created_at)).toISOString(),
    updatedAt: new Date(String(value.updated_at)).toISOString(),
    statusChangedAt: new Date(String(value.status_changed_at)).toISOString(),
  });
}
export default function CaptureInbox({
  owner,
  mode,
  onTask,
  onItems,
  projects,
  onStudy,
}: {
  owner: string;
  mode: 'cloud' | 'demo';
  onTask: (m: Mutation) => Promise<boolean>;
  onItems: (items: Capture[]) => void;
  projects: Project[];
  onStudy: () => void;
}) {
  const [open, setOpen] = useState(false),
    [text, setText] = useState(''),
    [items, setItems] = useState<Capture[]>([]),
    [message, setMessage] = useState(''),
    [showArchived, setShowArchived] = useState(false);
  const [undo, setUndo] = useState<{ item: Capture; previous: Capture['status'] } | null>(null);
  const [conflicts, setConflicts] = useState<
    Record<string, { remote: Capture; fields: FieldConflict[] }>
  >({});
  const [choices, setChoices] = useState<Record<string, Record<string, 'local' | 'remote'>>>({});
  const syncing = useRef(false),
    syncAgain = useRef(false),
    archiving = useRef(false),
    metadataAttempted = useRef(new Set<string>()),
    input = useRef<HTMLTextAreaElement>(null),
    latest = useRef(onItems);
  latest.current = onItems;
  async function refresh() {
    const rows = (await readLocalCaptures(owner)).sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );
    setItems(rows);
    latest.current(rows);
  }
  async function sync() {
    if (mode !== 'cloud' || !navigator.onLine) return;
    if (syncing.current) {
      syncAgain.current = true;
      return;
    }
    syncing.current = true;
    try {
      const events = await pendingCaptureEvents(owner);
      const blocked = new Set<string>();
      for (const event of events) {
        if (blocked.has(event.captureId)) continue;
        const result = await syncCaptureEvent(event);
        if (!result.ok) {
          blocked.add(event.captureId);
          if ('conflict' in result && result.conflict && result.current) {
            const remote = fromCloud(result.current, owner);
            const local = (await readLocalCaptures(owner)).find(
              (item) => item.id === event.captureId,
            );
            if (local) {
              const fields = await rebaseCapture(local, remote);
              if (fields.length)
                setConflicts((old) => ({ ...old, [event.captureId]: { remote, fields } }));
              else syncAgain.current = true;
            }
          }
          setMessage(result.error);
          continue;
        }
        await acknowledgeCaptureEvent(owner, event.id);
        setConflicts((old) => {
          if (!old[event.captureId]) return old;
          const next = { ...old };
          delete next[event.captureId];
          return next;
        });
      }
      const result = await listCloudCaptures();
      if (result.ok)
        await mergeRemoteCaptures(
          owner,
          result.value.map((row) => fromCloud(row, owner)),
        );
      else setMessage(result.error);
      await refresh();
      if (result.ok && blocked.size === 0 && events.length) setMessage('Đã đồng bộ hộp thu.');
    } catch {
      setMessage('Chưa đồng bộ được; mục vẫn nằm trên thiết bị.');
    } finally {
      syncing.current = false;
      if (syncAgain.current) {
        syncAgain.current = false;
        void sync();
      }
    }
  }
  useEffect(() => {
    if (!owner) return;
    void refresh()
      .then(() => sync())
      .catch(() => setMessage('Không mở được hộp thu trên thiết bị.'));
    const online = () => {
      metadataAttempted.current.clear();
      void sync();
    };
    const key = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.repeat ||
        e.key.toLowerCase() !== 'c' ||
        document.querySelector('dialog[open]') ||
        (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"]')
      )
        return;
      e.preventDefault();
      setOpen(true);
    };
    window.addEventListener('online', online);
    window.addEventListener('keydown', key);
    const openInbox = () => setOpen(true);
    const changed = () => void sync();
    window.addEventListener('jarvis:open-captures', openInbox);
    window.addEventListener('jarvis:captures-changed', changed);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('keydown', key);
      window.removeEventListener('jarvis:open-captures', openInbox);
      window.removeEventListener('jarvis:captures-changed', changed);
    };
  }, [owner, mode]);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);
  useEffect(() => {
    const expired = items.filter(
      (item) =>
        item.status === 'later' && Date.now() - Date.parse(item.statusChangedAt) >= 30 * 86400000,
    );
    if (!expired.length || archiving.current) return;
    archiving.current = true;
    void (async () => {
      for (const item of expired) await changeStatus(item, 'archived');
      setMessage('Đã lưu trữ mục đọc sau quá 30 ngày. Có thể mở mục lưu trữ để khôi phục.');
    })().finally(() => {
      archiving.current = false;
    });
  }, [items]);
  useEffect(() => {
    if (mode !== 'cloud' || !navigator.onLine) return;
    for (const item of items
      .filter(
        (entry) =>
          entry.url &&
          entry.title === entry.original &&
          entry.status !== 'archived' &&
          !metadataAttempted.current.has(entry.id),
      )
      .slice(0, 3)) {
      metadataAttempted.current.add(item.id);
      void enrich(item).catch(() => {});
    }
  }, [items, mode]);
  async function add() {
    try {
      const classified = classifyCapture(text),
        now = new Date().toISOString();
      if (
        classified.normalizedUrl &&
        items.some(
          (item) => item.normalizedUrl === classified.normalizedUrl && item.status !== 'archived',
        )
      ) {
        setMessage('Liên kết đã có trong hộp thu.');
        return;
      }
      const item: Capture = {
        id: crypto.randomUUID(),
        owner,
        ...classified,
        author: '',
        coverUrl: null,
        notes: '',
        tags: [],
        projectId: null,
        source: 'app',
        status: 'inbox',
        version: 1,
        createdAt: now,
        updatedAt: now,
        statusChangedAt: now,
      };
      const event: CaptureEvent = {
        id: crypto.randomUUID(),
        owner,
        captureId: item.id,
        operation: 'create',
        baseVersion: 0,
        createdAt: now,
        fields: {
          kind: item.kind,
          original: item.original,
          url: item.url,
          normalized_url: item.normalizedUrl,
          title: item.title,
          status: item.status,
          source: item.source,
        },
      };
      await saveLocalCapture(item, event);
      setText('');
      setUndo({ item, previous: 'archived' });
      setMessage(
        mode === 'cloud' ? 'Đã lưu trên thiết bị · chờ đồng bộ' : 'Đã lưu trong bản dùng thử',
      );
      await refresh();
      void sync();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Không lưu được trên thiết bị.');
    }
  }
  async function enrich(item: Capture) {
    if (!item.url || !navigator.onLine) return;
    const result = await enrichCaptureLink(item.url);
    if (!result.ok) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = (await readLocalCaptures(owner)).find((row) => row.id === item.id);
      if (!current || current.status === 'archived') return;
      const fields: CaptureEvent['fields'] = {};
      if (result.value.title && current.title === current.original)
        fields.title = result.value.title;
      if (result.value.author && !current.author) fields.author = result.value.author;
      if (result.value.coverUrl && !current.coverUrl) fields.cover_url = result.value.coverUrl;
      if (!Object.keys(fields).length) return;
      const now = new Date().toISOString();
      const next: Capture = {
        ...current,
        title: fields.title ?? current.title,
        author: fields.author ?? current.author,
        coverUrl: fields.cover_url ?? current.coverUrl,
        version: current.version + 1,
        updatedAt: now,
      };
      const event: CaptureEvent = {
        id: crypto.randomUUID(),
        owner,
        captureId: current.id,
        operation: 'update',
        baseVersion: current.version,
        fields,
        baseFields: Object.fromEntries(
          Object.keys(fields).map((key) => [
            key,
            key === 'cover_url' ? current.coverUrl : current[key as 'title' | 'author'],
          ]),
        ),
        createdAt: now,
      };
      try {
        await saveLocalCapture(next, event);
        await refresh();
        void sync();
        return;
      } catch {
        /* A concurrent edit wins; reread before retrying. */
      }
    }
  }
  async function changeStatus(item: Capture, status: Capture['status']) {
    if (item.status === status) return;
    const now = new Date().toISOString();
    const next = {
      ...item,
      status,
      version: item.version + 1,
      updatedAt: now,
      statusChangedAt: item.status === status ? item.statusChangedAt : now,
    };
    const event: CaptureEvent = {
      id: crypto.randomUUID(),
      owner,
      captureId: item.id,
      operation: 'update',
      baseVersion: item.version,
      fields: { status },
      baseFields: { status: item.status },
      createdAt: now,
    };
    try {
      await saveLocalCapture(next, event);
      await refresh();
      setUndo({ item: next, previous: item.status });
      void sync();
    } catch {
      setMessage('Mục đã thay đổi hoặc chưa lưu được; hãy thử lại.');
      await refresh();
    }
  }
  async function convert(item: Capture) {
    const ok = await onTask({
      entity: 'tasks',
      action: 'create',
      id: crypto.randomUUID(),
      data: {
        title: item.title.slice(0, 240),
        notes: item.original.slice(0, 5000),
        priority: 'medium',
        status: 'todo',
        project_id: null,
        due_date: null,
      },
    });
    if (ok) await changeStatus(item, 'done');
  }
  async function updateDetails(
    item: Capture,
    fields: { tags?: string[]; project_id?: string | null },
  ) {
    const now = new Date().toISOString();
    const next = {
      ...item,
      tags: fields.tags ?? item.tags,
      projectId: Object.hasOwn(fields, 'project_id') ? (fields.project_id ?? null) : item.projectId,
      version: item.version + 1,
      updatedAt: now,
    };
    const baseFields: CaptureEvent['fields'] = {};
    if (fields.tags) baseFields.tags = item.tags;
    if (Object.hasOwn(fields, 'project_id')) baseFields.project_id = item.projectId;
    const event: CaptureEvent = {
      id: crypto.randomUUID(),
      owner,
      captureId: item.id,
      operation: 'update',
      baseVersion: item.version,
      fields,
      baseFields,
      createdAt: now,
    };
    try {
      await saveLocalCapture(next, event);
      await refresh();
      void sync();
      return true;
    } catch {
      setMessage('Mục đã thay đổi hoặc chưa lưu được; hãy thử lại.');
      await refresh();
      return false;
    }
  }
  async function resolveConflict(item: Capture) {
    if (syncing.current) {
      setMessage('Đang đồng bộ, vui lòng thử lại.');
      return;
    }
    const conflict = conflicts[item.id];
    if (!conflict) return;
    try {
      const unresolved = await rebaseCapture(item, conflict.remote, choices[item.id] || {});
      if (unresolved.length) {
        setMessage('Chọn cách xử lý cho từng trường.');
        return;
      }
      setConflicts((old) => {
        const next = { ...old };
        delete next[item.id];
        return next;
      });
      setMessage('Đã chọn cách xử lý xung đột.');
      await refresh();
      void sync();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Chưa xử lý được xung đột.');
    }
  }
  return (
    <div className="capture-dock">
      <button
        type="button"
        className="button secondary"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Inbox size={16} /> Hộp thu
      </button>
      {open && (
        <section className="capture-sheet" aria-label="Hộp thu">
          <header>
            <strong>Hộp thu</strong>
            <button type="button" aria-label="Đóng hộp thu" onClick={() => setOpen(false)}>
              <X size={18} />
            </button>
          </header>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <label className="sr-only" htmlFor="capture-input">
              Nội dung cần lưu
            </label>
            <textarea
              id="capture-input"
              ref={input}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Dán link hoặc ghi nhanh…"
              maxLength={10000}
            />
            <button className="button primary" disabled={!text.trim()}>
              Lưu
            </button>
          </form>
          {message && <p role="status">{message}</p>}
          {items.some(
            (item) =>
              item.status === 'inbox' && Date.now() - Date.parse(item.createdAt) >= 7 * 86400000,
          ) && <p>Có mục trong hộp thu đã chờ hơn 7 ngày.</p>}
          <button type="button" onClick={() => setShowArchived((value) => !value)}>
            {showArchived ? 'Ẩn mục lưu trữ' : 'Xem mục lưu trữ'}
          </button>
          {undo && (
            <button
              type="button"
              onClick={() => {
                const current = items.find((item) => item.id === undo.item.id);
                setUndo(null);
                if (current) void changeStatus(current, undo.previous);
              }}
            >
              Hoàn tác
            </button>
          )}
          <div className="capture-list">
            {items
              .filter((item) => item.status !== 'archived' || showArchived || conflicts[item.id])
              .map((item) => (
                <article key={item.id}>
                  <strong>{item.title}</strong>
                  <small>
                    {item.kind} ·{' '}
                    {item.status === 'archived'
                      ? 'Đã lưu trữ'
                      : item.status === 'inbox'
                        ? 'Hộp thu'
                        : item.status === 'later'
                          ? 'Đọc sau'
                          : 'Đã xong'}
                  </small>
                  {item.author && <small>{item.author}</small>}
                  {item.tags.length > 0 && <small>{item.tags.join(' · ')}</small>}
                  {conflicts[item.id] && (
                    <div role="alert">
                      <p>Mục có thay đổi khác nhau trên hai thiết bị.</p>
                      {conflicts[item.id].fields.map((field) => (
                        <fieldset key={field.field}>
                          <legend>{field.field}</legend>
                          {(['local', 'remote'] as const).map((choice) => (
                            <label key={choice}>
                              <input
                                type="radio"
                                name={`${item.id}-${field.field}`}
                                checked={choices[item.id]?.[field.field] === choice}
                                onChange={() =>
                                  setChoices((old) => ({
                                    ...old,
                                    [item.id]: { ...old[item.id], [field.field]: choice },
                                  }))
                                }
                              />
                              {choice === 'local' ? 'Trên máy' : 'Đám mây'}:{' '}
                              {JSON.stringify(choice === 'local' ? field.local : field.remote)}
                            </label>
                          ))}
                        </fieldset>
                      ))}
                      <button type="button" onClick={() => void resolveConflict(item)}>
                        Áp dụng lựa chọn
                      </button>
                    </div>
                  )}
                  <div>
                    {item.url && (
                      <a href={item.url} target="_blank" rel="noopener noreferrer">
                        Mở
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        void changeStatus(item, item.status === 'archived' ? 'inbox' : 'later')
                      }
                    >
                      {item.status === 'archived' ? 'Khôi phục' : 'Đọc sau'}
                    </button>
                    <button type="button" onClick={() => void convert(item)}>
                      Tạo việc
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void (async () => {
                          if (
                            item.tags.includes('Học') ||
                            (await updateDetails(item, { tags: [...item.tags, 'Học'] }))
                          ) {
                            setOpen(false);
                            onStudy();
                          }
                        })()
                      }
                    >
                      Đưa vào Học
                    </button>
                    <button type="button" onClick={() => void changeStatus(item, 'archived')}>
                      Lưu trữ
                    </button>
                  </div>
                  <label>
                    Tham khảo cho dự án{' '}
                    <select
                      value={item.projectId || ''}
                      onChange={(event) =>
                        void updateDetails(item, { project_id: event.target.value || null })
                      }
                    >
                      <option value="">Không gắn dự án</option>
                      {projects
                        .filter((project) => !project.archived_at)
                        .map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.name}
                          </option>
                        ))}
                    </select>
                  </label>
                </article>
              ))}
          </div>
        </section>
      )}
    </div>
  );
}
