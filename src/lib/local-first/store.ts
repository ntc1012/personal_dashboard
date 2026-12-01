import { localEventSchema, type LocalEvent } from './events';
import { captureEventSchema, captureSchema, type Capture, type CaptureEvent } from '../capture';
import { planCaptureMerge } from './capture-merge';
import type { FieldConflict } from './merge';

const DATABASE = 'jarvis-local-v1';
const STORE = 'outbox';
const CAPTURES = 'captures';
const CAPTURE_OUTBOX = 'capture_outbox';

function captureFields(capture: Capture) {
  return {
    kind: capture.kind,
    original: capture.original,
    url: capture.url,
    normalized_url: capture.normalizedUrl,
    title: capture.title,
    author: capture.author,
    cover_url: capture.coverUrl,
    notes: capture.notes,
    tags: capture.tags,
    project_id: capture.projectId,
    status: capture.status,
    source: capture.source,
  };
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 3);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        const store = request.result.createObjectStore(STORE, { keyPath: ['owner', 'id'] });
        store.createIndex('owner', 'owner');
      }
      if (!request.result.objectStoreNames.contains(CAPTURES)) {
        const store = request.result.createObjectStore(CAPTURES, { keyPath: ['owner', 'id'] });
        store.createIndex('owner', 'owner');
      }
      if (!request.result.objectStoreNames.contains(CAPTURE_OUTBOX)) {
        const store = request.result.createObjectStore(CAPTURE_OUTBOX, {
          keyPath: ['owner', 'id'],
        });
        store.createIndex('owner', 'owner');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Không mở được dữ liệu cục bộ.'));
    request.onblocked = () => reject(new Error('Dữ liệu cục bộ đang được nâng cấp ở tab khác.'));
  });
}

/** Atomically persist the capture and its event before acknowledging a local write. */
export async function saveLocalCapture(input: Capture, inputEvent: CaptureEvent): Promise<void> {
  const capture = captureSchema.parse(input);
  const event = captureEventSchema.parse(inputEvent);
  if (
    capture.owner !== event.owner ||
    capture.id !== event.captureId ||
    capture.version !== event.baseVersion + 1
  )
    throw new Error('Sự kiện hộp thu không khớp dữ liệu.');
  const projected = captureFields(capture);
  for (const [key, value] of Object.entries(event.fields))
    if (
      !Object.hasOwn(projected, key) ||
      JSON.stringify(projected[key as keyof typeof projected]) !== JSON.stringify(value)
    )
      throw new Error('Sự kiện hộp thu không khớp nội dung.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([CAPTURES, CAPTURE_OUTBOX], 'readwrite');
      const store = tx.objectStore(CAPTURES);
      const lookup = store.get([capture.owner, capture.id]);
      let conflict = false;
      lookup.onsuccess = () => {
        const current = lookup.result as Capture | undefined;
        if (
          (event.operation === 'create' && current) ||
          (event.operation === 'update' && (!current || current.version !== event.baseVersion))
        ) {
          conflict = true;
          tx.abort();
          return;
        }
        if (current && event.operation === 'update') {
          const base = captureFields(current);
          if (
            Object.entries(event.baseFields || {}).some(
              ([key, value]) =>
                JSON.stringify(base[key as keyof typeof base]) !== JSON.stringify(value),
            )
          ) {
            conflict = true;
            tx.abort();
            return;
          }
        }
        store.put(capture);
        tx.objectStore(CAPTURE_OUTBOX).add(event);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () =>
        reject(
          conflict
            ? new Error('Dữ liệu đã thay đổi trên thiết bị; hãy tải lại.')
            : tx.error || new Error('Không lưu được mục vào thiết bị.'),
        );
      tx.onerror = () => reject(tx.error || new Error('Không lưu được mục vào thiết bị.'));
    });
  } finally {
    db.close();
  }
}

export async function pendingCaptureEvents(owner: string): Promise<CaptureEvent[]> {
  if (!owner) throw new Error('Thiếu tài khoản.');
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction(CAPTURE_OUTBOX, 'readonly')
        .objectStore(CAPTURE_OUTBOX)
        .index('owner')
        .getAll(owner);
      request.onsuccess = () => {
        try {
          resolve(
            request.result
              .map((item) => captureEventSchema.parse(item))
              .sort(
                (a, b) =>
                  a.captureId.localeCompare(b.captureId) ||
                  a.baseVersion - b.baseVersion ||
                  a.id.localeCompare(b.id),
              ),
          );
        } catch {
          reject(new Error('Hàng đợi hộp thu không hợp lệ.'));
        }
      };
      request.onerror = () =>
        reject(request.error || new Error('Không đọc được hàng đợi hộp thu.'));
    });
  } finally {
    db.close();
  }
}

/** Remove only a server-acknowledged event. Pending edits and captures stay intact. */
export async function acknowledgeCaptureEvent(owner: string, id: string): Promise<void> {
  if (!owner) throw new Error('Thiếu tài khoản.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CAPTURE_OUTBOX, 'readwrite');
      tx.objectStore(CAPTURE_OUTBOX).delete([owner, id]);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Chưa xác nhận được đồng bộ trên thiết bị.'));
      tx.onerror = () => reject(tx.error || new Error('Chưa xác nhận được đồng bộ trên thiết bị.'));
    });
  } finally {
    db.close();
  }
}

/** Resolve a status conflict without silently discarding unrelated edits. */
export async function resolveCaptureStatusConflict(
  local: Capture,
  remote: Capture,
  choice: 'local' | 'remote',
): Promise<void> {
  captureSchema.parse(local);
  captureSchema.parse(remote);
  if (local.owner !== remote.owner || local.id !== remote.id) throw new Error('Mục không khớp.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([CAPTURES, CAPTURE_OUTBOX], 'readwrite');
      const captures = tx.objectStore(CAPTURES),
        outbox = tx.objectStore(CAPTURE_OUTBOX);
      const pending = outbox.index('owner').getAll(local.owner);
      let reason = '';
      pending.onsuccess = () => {
        let relevant: CaptureEvent[];
        try {
          relevant = pending.result
            .map((entry) => captureEventSchema.parse(entry))
            .filter((entry) => entry.captureId === local.id);
        } catch {
          reason = 'Hàng đợi hộp thu không hợp lệ; dữ liệu được giữ nguyên.';
          tx.abort();
          return;
        }
        const lookup = captures.get([local.owner, local.id]);
        lookup.onsuccess = () => {
          const current = lookup.result as Capture | undefined;
          if (
            !current ||
            current.version !== local.version ||
            !relevant.length ||
            relevant.some(
              (event) =>
                event.operation !== 'update' ||
                Object.keys(event.fields).some((key) => key !== 'status'),
            )
          ) {
            reason = 'Các thay đổi khác vẫn được giữ; chưa thể tự xử lý xung đột.';
            tx.abort();
            return;
          }
          for (const event of relevant) outbox.delete([event.owner, event.id]);
          if (choice === 'remote' || local.status === remote.status) captures.put(remote);
          else {
            const now = new Date().toISOString();
            captures.put({
              ...remote,
              status: local.status,
              version: remote.version + 1,
              updatedAt: now,
              statusChangedAt: now,
            });
            outbox.add({
              id: crypto.randomUUID(),
              owner: local.owner,
              captureId: local.id,
              operation: 'update',
              baseVersion: remote.version,
              fields: { status: local.status },
              baseFields: { status: remote.status },
              createdAt: now,
            });
          }
        };
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(new Error(reason || 'Chưa giải quyết được xung đột.'));
      tx.onerror = () => reject(tx.error || new Error('Chưa giải quyết được xung đột.'));
    });
  } finally {
    db.close();
  }
}

/** Rebase pending field changes atomically, or return conflicts without changing either copy. */
export async function rebaseCapture(
  local: Capture,
  remote: Capture,
  choices: Record<string, 'local' | 'remote'> = {},
): Promise<FieldConflict[]> {
  captureSchema.parse(local);
  captureSchema.parse(remote);
  if (local.owner !== remote.owner || local.id !== remote.id) throw new Error('Mục không khớp.');
  const db = await openDatabase();
  try {
    return await new Promise<FieldConflict[]>((resolve, reject) => {
      const tx = db.transaction([CAPTURES, CAPTURE_OUTBOX], 'readwrite');
      const captures = tx.objectStore(CAPTURES),
        outbox = tx.objectStore(CAPTURE_OUTBOX);
      const pending = outbox.index('owner').getAll(local.owner);
      let reason = '',
        unresolved: FieldConflict[] = [];
      pending.onsuccess = () => {
        const lookup = captures.get([local.owner, local.id]);
        lookup.onsuccess = () => {
          try {
            const current = captureSchema.parse(lookup.result);
            if (current.version !== local.version)
              throw new Error('Mục trên máy đã thay đổi; hãy thử lại.');
            const events = pending.result
              .map((item) => captureEventSchema.parse(item))
              .filter((item) => item.captureId === local.id);
            const plan = planCaptureMerge(current, remote, events, choices);
            unresolved = plan.unresolved;
            if (unresolved.length || !plan.patch || !plan.baseFields) return;
            for (const event of events) outbox.delete([event.owner, event.id]);
            const patch = plan.patch;
            const now = new Date().toISOString();
            const merged = captureSchema.parse({
              ...remote,
              kind: patch.kind ?? remote.kind,
              original: patch.original ?? remote.original,
              url: Object.hasOwn(patch, 'url') ? patch.url : remote.url,
              normalizedUrl: Object.hasOwn(patch, 'normalized_url')
                ? patch.normalized_url
                : remote.normalizedUrl,
              title: patch.title ?? remote.title,
              author: patch.author ?? remote.author,
              coverUrl: Object.hasOwn(patch, 'cover_url') ? patch.cover_url : remote.coverUrl,
              notes: patch.notes ?? remote.notes,
              tags: patch.tags ?? remote.tags,
              projectId: Object.hasOwn(patch, 'project_id') ? patch.project_id : remote.projectId,
              status: patch.status ?? remote.status,
              source: patch.source ?? remote.source,
              version: remote.version + (Object.keys(patch).length ? 1 : 0),
              updatedAt: Object.keys(patch).length ? now : remote.updatedAt,
              statusChangedAt: Object.hasOwn(patch, 'status') ? now : remote.statusChangedAt,
            });
            captures.put(merged);
            if (Object.keys(patch).length) {
              const event = captureEventSchema.parse({
                id: crypto.randomUUID(),
                owner: local.owner,
                captureId: local.id,
                operation: 'update',
                baseVersion: remote.version,
                fields: patch,
                baseFields: plan.baseFields,
                createdAt: now,
              });
              outbox.add(event);
            }
          } catch (e) {
            reason = e instanceof Error ? e.message : 'Chưa gộp được mục.';
            tx.abort();
          }
        };
      };
      tx.oncomplete = () => resolve(unresolved);
      tx.onabort = () => reject(new Error(reason || 'Chưa gộp được mục; dữ liệu vẫn được giữ.'));
      tx.onerror = () => reject(tx.error || new Error('Chưa gộp được mục.'));
    });
  } finally {
    db.close();
  }
}

/** Refresh local projections only where there are no unsent local edits. */
export async function mergeRemoteCaptures(owner: string, input: Capture[]): Promise<void> {
  const captures = input.map((item) => captureSchema.parse(item));
  if (!owner || captures.some((item) => item.owner !== owner))
    throw new Error('Tài khoản không khớp.');
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([CAPTURES, CAPTURE_OUTBOX], 'readwrite');
      const localStore = tx.objectStore(CAPTURES);
      const pending = tx.objectStore(CAPTURE_OUTBOX).index('owner').getAll(owner);
      pending.onsuccess = () => {
        const dirty = new Set(pending.result.map((event) => event.captureId));
        for (const capture of captures) {
          if (dirty.has(capture.id)) continue;
          const lookup = localStore.get([owner, capture.id]);
          lookup.onsuccess = () => {
            const local = lookup.result as Capture | undefined;
            if (!local || local.version < capture.version) localStore.put(capture);
          };
        }
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Chưa cập nhật được hộp thu trên thiết bị.'));
      tx.onerror = () => reject(tx.error || new Error('Chưa cập nhật được hộp thu trên thiết bị.'));
    });
  } finally {
    db.close();
  }
}

export async function readLocalCaptures(owner: string): Promise<Capture[]> {
  if (!owner) throw new Error('Thiếu tài khoản.');
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CAPTURES, 'readonly');
      const request = tx.objectStore(CAPTURES).index('owner').getAll(owner);
      request.onsuccess = () => {
        try {
          resolve(request.result.map((item) => captureSchema.parse(item)));
        } catch {
          reject(new Error('Dữ liệu hộp thu trên thiết bị không hợp lệ.'));
        }
      };
      request.onerror = () =>
        reject(request.error || new Error('Không đọc được hộp thu trên thiết bị.'));
    });
  } finally {
    db.close();
  }
}

/** Commit to IndexedDB before acknowledging a local write. */
export async function enqueueLocalEvent(input: LocalEvent): Promise<void> {
  const event = localEventSchema.parse(input);
  const db = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).add(event);
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error('Không lưu được dữ liệu cục bộ.'));
      tx.onerror = () => reject(tx.error || new Error('Không lưu được dữ liệu cục bộ.'));
    });
  } finally {
    db.close();
  }
}

export async function pendingLocalEvents(owner: string): Promise<LocalEvent[]> {
  if (!owner) throw new Error('Thiếu tài khoản.');
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).index('owner').getAll(owner);
      request.onsuccess = () => {
        try {
          resolve(request.result.map((item) => localEventSchema.parse(item)));
        } catch {
          reject(new Error('Hàng đợi trên thiết bị không hợp lệ.'));
        }
      };
      request.onerror = () => reject(request.error || new Error('Không đọc được dữ liệu cục bộ.'));
    });
  } finally {
    db.close();
  }
}
