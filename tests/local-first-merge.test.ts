import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeFields } from '../src/lib/local-first/merge';

test('merges independent edits without discarding either change', () => {
  const result = mergeFields(
    { title: 'A', priority: 'low' },
    { title: 'B', priority: 'low' },
    { title: 'A', priority: 'high' },
  );
  assert.deepEqual(result, { merged: { title: 'B', priority: 'high' }, conflicts: [] });
});

test('preserves both competing values for explicit resolution', () => {
  const result = mergeFields({ title: 'A' }, { title: 'B' }, { title: 'C' });
  assert.equal(result.merged.title, 'B');
  assert.deepEqual(result.conflicts, [
    {
      field: 'title',
      base: 'A',
      local: 'B',
      remote: 'C',
      basePresent: true,
      localPresent: true,
      remotePresent: true,
    },
  ]);
});

test('handles identical nested edits and deletion versus change', () => {
  assert.equal(mergeFields({ tags: [] }, { tags: ['a'] }, { tags: ['a'] }).conflicts.length, 0);
  const result = mergeFields({ note: 'old' }, {}, { note: 'new' });
  assert.equal(result.conflicts.length, 1);
  assert.equal(Object.hasOwn(result.merged, 'note'), false);
});
