import { captureEventSchema, captureSchema, type Capture, type CaptureEvent } from '../capture';
import { mergeFields, type FieldConflict } from './merge';

export function captureFields(c: Capture): Record<string, unknown> {
  return {
    kind: c.kind,
    original: c.original,
    url: c.url,
    normalized_url: c.normalizedUrl,
    title: c.title,
    author: c.author,
    cover_url: c.coverUrl,
    notes: c.notes,
    tags: c.tags,
    project_id: c.projectId,
    status: c.status,
    source: c.source,
  };
}

export function planCaptureMerge(
  local: Capture,
  remote: Capture,
  pending: CaptureEvent[],
  choices: Record<string, 'local' | 'remote'> = {},
) {
  captureSchema.parse(local);
  captureSchema.parse(remote);
  if (local.owner !== remote.owner || local.id !== remote.id || !pending.length)
    throw new Error('Mục không khớp.');
  const events = pending
    .map((event) => captureEventSchema.parse(event))
    .sort((a, b) => a.baseVersion - b.baseVersion);
  if (
    events.some(
      (event) =>
        event.owner !== local.owner ||
        event.captureId !== local.id ||
        event.operation !== 'update' ||
        !event.baseFields,
    )
  )
    throw new Error('Không thể tự gộp loại thay đổi này; dữ liệu vẫn được giữ.');
  const base: Record<string, unknown> = {},
    ours: Record<string, unknown> = {},
    theirs: Record<string, unknown> = {};
  const localFields = captureFields(local),
    remoteFields = captureFields(remote);
  for (const event of events)
    for (const key of Object.keys(event.fields)) {
      if (!Object.hasOwn(base, key))
        base[key] = event.baseFields![key as keyof typeof event.baseFields];
      ours[key] = localFields[key];
      theirs[key] = remoteFields[key];
    }
  const result = mergeFields(base, ours, theirs);
  const unresolved: FieldConflict[] = result.conflicts.filter(
    (conflict) => !choices[conflict.field],
  );
  if (unresolved.length) return { unresolved, patch: null, baseFields: null };
  const selected = { ...result.merged };
  for (const conflict of result.conflicts)
    selected[conflict.field] =
      choices[conflict.field] === 'remote' ? conflict.remote : conflict.local;
  const patch: Record<string, unknown> = {},
    baseFields: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(selected))
    if (JSON.stringify(value) !== JSON.stringify(remoteFields[key])) {
      patch[key] = value;
      baseFields[key] = remoteFields[key];
    }
  return { unresolved: [], patch, baseFields };
}
