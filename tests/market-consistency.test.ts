import test from 'node:test';
import assert from 'node:assert/strict';
import { readConsistentPrivate } from '../src/lib/market/consistency';
test('a revision moving around record reads retries instead of accepting a torn private snapshot',async()=>{
  const revisions=[1,2,2,2];let calls=0;
  const value=await readConsistentPrivate(async()=>revisions.shift()!,async()=>++calls===1?['old deposit']:['new withdrawal']);
  assert.equal(value.revision,2);assert.deepEqual(value.records,['new withdrawal']);assert.equal(calls,2);
});
test('continuous changes fail closed after bounded snapshot retries',async()=>{
  let revision=0;
  await assert.rejects(readConsistentPrivate(async()=>++revision,async()=>[]),/phiên khác|snapshot/i);
});
