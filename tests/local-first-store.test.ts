import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyCapture, type Capture } from '../src/lib/capture';
import {
  saveLocalCapture,
  readLocalCaptures,
  enqueueLocalEvent,
  pendingLocalEvents,
  pendingCaptureEvents,
  acknowledgeCaptureEvent,
  mergeRemoteCaptures,
  resolveCaptureStatusConflict,
  rebaseCapture,
} from '../src/lib/local-first/store';

test('IndexedDB lưu hộp thu và hàng đợi theo từng tài khoản', async () => {
  const now = '2026-12-01T03:00:00.000Z';
  const capture: Capture = {
    id: 'a0000000-0000-4000-8000-000000000001',
    owner: 'alice',
    ...classifyCapture('Một ghi chú'),
    author: '',
    coverUrl: null,
    notes: '',
    tags: [],
    projectId: null,
    status: 'inbox',
    source: 'app',
    version: 1,
    createdAt: now,
    updatedAt: now,
    statusChangedAt: now,
  };
  const captureEvent = {
    id: 'd0000000-0000-4000-8000-000000000001',
    owner: 'alice',
    captureId: capture.id,
    operation: 'create' as const,
    baseVersion: 0,
    fields: { title: capture.title, kind: capture.kind, original: capture.original },
    createdAt: now,
  };
  await saveLocalCapture(capture, captureEvent);
  assert.deepEqual(await readLocalCaptures('alice'), [capture]);
  assert.deepEqual(await readLocalCaptures('bob'), []);
  assert.deepEqual(await pendingCaptureEvents('alice'), [captureEvent]);
  assert.deepEqual(await pendingCaptureEvents('bob'), []);
  await mergeRemoteCaptures('alice', [{ ...capture, version: 2, title: 'Từ nơi khác' }]);
  assert.equal((await readLocalCaptures('alice'))[0].title, capture.title);
  await acknowledgeCaptureEvent('alice', captureEvent.id);
  await mergeRemoteCaptures('alice', [{ ...capture, version: 2, title: 'Từ nơi khác' }]);
  assert.equal((await readLocalCaptures('alice'))[0].title, 'Từ nơi khác');
  await assert.rejects(saveLocalCapture({ ...capture, title: 'Không được lưu' }, captureEvent));
  assert.equal((await readLocalCaptures('alice'))[0].title, 'Từ nơi khác');
  const event = {
    id: 'c0000000-0000-4000-8000-000000000001',
    owner: 'alice',
    entity: 'tasks' as const,
    recordId: 'b0000000-0000-4000-8000-000000000001',
    operation: 'create' as const,
    baseVersion: 0,
    fields: { title: 'Việc' },
    createdAt: now,
  };
  await enqueueLocalEvent(event);
  assert.deepEqual(await pendingLocalEvents('alice'), [event]);
  assert.deepEqual(await pendingLocalEvents('bob'), []);
  await assert.rejects(enqueueLocalEvent(event));
});

test('field-level rebase keeps independent remote changes and asks before competing edits', async () => {
  const now = '2026-12-01T03:00:00.000Z';
  const base: Capture = {
    id: 'b0000000-0000-4000-8000-000000000003',
    owner: 'field-owner',
    ...classifyCapture('Original'),
    author: '',
    coverUrl: null,
    notes: '',
    tags: [],
    projectId: null,
    status: 'inbox',
    source: 'app',
    version: 1,
    createdAt: now,
    updatedAt: now,
    statusChangedAt: now,
  };
  const create = {
    id: 'c0000000-0000-4000-8000-000000000003',
    owner: base.owner,
    captureId: base.id,
    operation: 'create' as const,
    baseVersion: 0,
    fields: { kind: base.kind, original: base.original, title: base.title },
    createdAt: now,
  };
  await saveLocalCapture(base, create);
  await acknowledgeCaptureEvent(base.owner, create.id);
  const local: Capture = { ...base, status: 'later', version: 2 };
  await saveLocalCapture(local, {
    id: 'd0000000-0000-4000-8000-000000000003',
    owner: base.owner,
    captureId: base.id,
    operation: 'update',
    baseVersion: 1,
    fields: { status: 'later' },
    baseFields: { status: 'inbox' },
    createdAt: now,
  });
  const remote: Capture = { ...base, title: 'Remote title', status: 'done', version: 2 };
  const conflicts = await rebaseCapture(local, remote);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].field, 'status');
  assert.equal((await readLocalCaptures(base.owner))[0].title, 'Original');
  assert.deepEqual(await rebaseCapture(local, remote, { status: 'local' }), []);
  const merged = (await readLocalCaptures(base.owner))[0];
  assert.equal(merged.title, 'Remote title');
  assert.equal(merged.status, 'later');
  assert.equal(merged.version, 3);
  assert.equal((await pendingCaptureEvents(base.owner))[0].baseVersion, 2);
});

test('conflicting status is retained until explicitly rebased on the remote version', async () => {
  const now = '2026-12-01T03:00:00.000Z';
  const base: Capture = {
    id: 'b0000000-0000-4000-8000-000000000002',
    owner: 'conflict-owner',
    ...classifyCapture('Link'),
    author: '',
    coverUrl: null,
    notes: '',
    tags: [],
    projectId: null,
    status: 'inbox',
    source: 'app',
    version: 1,
    createdAt: now,
    updatedAt: now,
    statusChangedAt: now,
  };
  const create = {
    id: 'c0000000-0000-4000-8000-000000000002',
    owner: base.owner,
    captureId: base.id,
    operation: 'create' as const,
    baseVersion: 0,
    fields: { kind: base.kind, original: base.original, title: base.title },
    createdAt: now,
  };
  await saveLocalCapture(base, create);
  await acknowledgeCaptureEvent(base.owner, create.id);
  const local = { ...base, status: 'later' as const, version: 2 };
  await saveLocalCapture(local, {
    id: 'd0000000-0000-4000-8000-000000000002',
    owner: base.owner,
    captureId: base.id,
    operation: 'update',
    baseVersion: 1,
    fields: { status: 'later' },
    baseFields: { status: 'inbox' },
    createdAt: now,
  });
  const remote = { ...base, status: 'done' as const, version: 2 };
  await resolveCaptureStatusConflict(local, remote, 'local');
  const result = await readLocalCaptures(base.owner);
  assert.equal(result[0].status, 'later');
  assert.equal(result[0].version, 3);
  const pending = await pendingCaptureEvents(base.owner);
  assert.equal(pending.length, 1);
  assert.equal(pending[0].baseVersion, 2);
  assert.equal(pending[0].fields.status, 'later');
});
