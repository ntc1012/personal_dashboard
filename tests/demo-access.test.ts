import test from 'node:test';
import assert from 'node:assert/strict';
import { isDemoEnabled } from '../src/lib/demo-access';

test('synthetic demo is available on Preview and never on Vercel Production', () => {
  assert.equal(isDemoEnabled({ VERCEL: '1', VERCEL_ENV: 'preview' }), true);
  assert.equal(isDemoEnabled({ VERCEL: '1', VERCEL_ENV: 'production', JARVIS_ENABLE_DEMO: 'true' }), false);
  assert.equal(isDemoEnabled({ VERCEL: '1', JARVIS_ENABLE_DEMO: 'true' }), false);
  assert.equal(isDemoEnabled({ JARVIS_ENABLE_DEMO: 'true' }), true);
  assert.equal(isDemoEnabled({}), false);
});
