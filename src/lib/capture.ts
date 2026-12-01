import { z } from 'zod';

export const captureKind = z.enum(['video', 'music', 'book', 'article', 'note']);
export const captureStatus = z.enum(['inbox', 'later', 'done', 'archived']);
const safeUrl = z
  .string()
  .max(4000)
  .refine((value) => {
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    } catch {
      return false;
    }
  });
export const captureSchema = z
  .object({
    id: z.uuid(),
    owner: z.string().min(1).max(128),
    kind: captureKind,
    original: z.string().min(1).max(10000),
    url: safeUrl.nullable(),
    normalizedUrl: safeUrl.nullable(),
    title: z.string().max(10000),
    author: z.string().max(500).default(''),
    coverUrl: safeUrl.nullable().default(null),
    notes: z.string().max(5000).default(''),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).default([]),
    projectId: z.uuid().nullable().default(null),
    status: captureStatus,
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
    statusChangedAt: z.iso.datetime(),
    source: z.enum(['app', 'share', 'bookmarklet', 'telegram', 'assistant']),
    version: z.number().int().min(1),
  })
  .strict();
export type Capture = z.infer<typeof captureSchema>;
const captureFields = z
  .object({
    kind: captureKind.optional(),
    original: z.string().min(1).max(10000).optional(),
    url: safeUrl.nullable().optional(),
    normalized_url: safeUrl.nullable().optional(),
    title: z.string().max(10000).optional(),
    author: z.string().max(500).optional(),
    cover_url: safeUrl.nullable().optional(),
    notes: z.string().max(5000).optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    project_id: z.uuid().nullable().optional(),
    status: captureStatus.optional(),
    source: z.enum(['app', 'share', 'bookmarklet', 'telegram', 'assistant']).optional(),
  })
  .strict();
export const captureEventSchema = z
  .object({
    id: z.uuid(),
    owner: z.string().min(1).max(128),
    captureId: z.uuid(),
    operation: z.enum(['create', 'update']),
    baseVersion: z.number().int().min(0),
    fields: captureFields,
    baseFields: captureFields.optional(),
    createdAt: z.iso.datetime(),
  })
  .strict()
  .superRefine((event, ctx) => {
    if (
      event.operation === 'create' &&
      (event.baseVersion !== 0 ||
        !event.fields.kind ||
        !event.fields.original ||
        event.fields.title === undefined)
    )
      ctx.addIssue({ code: 'custom', message: 'Sự kiện tạo thiếu thông tin.' });
    if (
      event.operation === 'update' &&
      (event.baseVersion < 1 ||
        !Object.keys(event.fields).length ||
        !event.baseFields ||
        Object.keys(event.fields).some((key) => !Object.hasOwn(event.baseFields!, key)))
    )
      ctx.addIssue({ code: 'custom', message: 'Sự kiện cập nhật không hợp lệ.' });
  });
export type CaptureEvent = z.infer<typeof captureEventSchema>;

const within = (hostname: string, domain: string) =>
  hostname === domain || hostname.endsWith('.' + domain);

export function classifyCapture(
  input: string,
): Pick<Capture, 'kind' | 'original' | 'url' | 'normalizedUrl' | 'title'> {
  const original = input.trim();
  if (!original || original.length > 10000)
    throw new Error('Nhập nội dung có tối đa 10.000 ký tự.');
  try {
    const url = new URL(original);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
      throw new Error('not a safe URL');
    const normalized = new URL(url.href);
    for (const key of [...normalized.searchParams.keys()])
      if (/^utm_/i.test(key) || /^fbclid$/i.test(key)) normalized.searchParams.delete(key);
    const host = url.hostname.toLowerCase();
    const kind =
      within(host, 'youtube.com') || within(host, 'youtu.be')
        ? 'video'
        : within(host, 'spotify.com') || within(host, 'soundcloud.com')
          ? 'music'
          : within(host, 'goodreads.com') || within(host, 'openlibrary.org')
            ? 'book'
            : 'article';
    return { original, kind, url: url.href, normalizedUrl: normalized.href, title: original };
  } catch {
    return { original, kind: 'note', url: null, normalizedUrl: null, title: original };
  }
}
