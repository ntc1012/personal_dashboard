import test from 'node:test';
import assert from 'node:assert/strict';
import { localEventSchema } from '../src/lib/local-first/events';

test('offline events are scoped to an owner and exclude vault entities', () => {
  const event = {
    id: 'a0000000-0000-4000-8000-000000000001',
    owner: 'person',
    entity: 'tasks',
    recordId: 'b0000000-0000-4000-8000-000000000001',
    operation: 'create',
    baseVersion: 0,
    fields: { title: 'Học' },
    createdAt: '2026-12-01T03:00:00.000Z',
  };
  assert.equal(localEventSchema.safeParse(event).success, true);
  assert.equal(localEventSchema.safeParse({ ...event, entity: 'vault_items' }).success, false);
  assert.equal(localEventSchema.safeParse({ ...event, owner: '' }).success, false);
});
