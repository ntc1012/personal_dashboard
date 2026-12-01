'use server';
import { captureEventSchema } from '@/lib/capture';
import { requireOwner } from '@/lib/supabase/server';
import { fetchCaptureMetadata } from '@/lib/server/capture-metadata';
import { z } from 'zod';

/** Uses the authenticated account, never an unverified owner supplied by the client. */
export async function syncCaptureEvent(input: unknown) {
  try {
    const event = captureEventSchema.parse(input);
    const { db, userId } = await requireOwner();
    if (event.owner !== userId) return { ok: false as const, error: 'Tài khoản không khớp.' };
    const { data, error } = await db.rpc('apply_capture_event', {
      p_event: event.id,
      p_id: event.captureId,
      p_operation: event.operation,
      p_base: event.baseVersion,
      p_fields: event.fields,
      p_created: event.createdAt,
    });
    if (error) {
      if (error.message.includes('version_conflict')) {
        const current = await db
          .from('capture_items')
          .select('*')
          .eq('id', event.captureId)
          .maybeSingle();
        return {
          ok: false as const,
          conflict: true as const,
          current: current.data || null,
          error: 'Mục đã thay đổi trên thiết bị khác.',
        };
      }
      return { ok: false as const, error: 'Chưa đồng bộ được mục; bản trên máy vẫn được giữ.' };
    }
    return { ok: true as const, value: data };
  } catch {
    return { ok: false as const, error: 'Chưa đồng bộ được mục; kiểm tra đăng nhập và dữ liệu.' };
  }
}

export async function listCloudCaptures() {
  try {
    const { db, userId } = await requireOwner();
    const rows: Record<string, unknown>[] = [];
    for (let offset = 0; offset < 10000; offset += 1000) {
      const { data, error } = await db
        .from('capture_items')
        .select('*')
        .eq('user_id', userId)
        .order('updated_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + 999);
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 1000) return { ok: true as const, value: rows };
    }
    return { ok: false as const, error: 'Hộp thu vượt 10.000 mục; chưa tải danh sách bị cắt.' };
  } catch {
    return { ok: false as const, error: 'Chưa tải được hộp thu từ đám mây.' };
  }
}

export async function enrichCaptureLink(input: unknown) {
  try {
    const url = z.url().max(4000).parse(input);
    const { db } = await requireOwner();
    const { data, error } = await db.rpc('take_rate', {
      p_bucket: 'capture-metadata',
      p_limit: 20,
      p_seconds: 60,
    });
    if (error || !data) return { ok: false as const };
    return { ok: true as const, value: await fetchCaptureMetadata(url) };
  } catch {
    return { ok: false as const };
  }
}
