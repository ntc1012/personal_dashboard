import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

test('Market UI renders with normal React client conditions', () => {
  const env = { ...process.env };
  delete env.NODE_OPTIONS;
  delete env.NODE_TEST_CONTEXT;
  const result = spawnSync(
    process.execPath,
    ['--import', 'tsx', '--test', resolve('tests/ui/market-ui.test.tsx')],
    { env, encoding: 'utf8', timeout: 30000 },
  );
  assert.equal(
    result.status,
    0,
    `${result.error?.message || ''}\n${result.stdout}\n${result.stderr}`,
  );
  assert.match(result.stdout, /tests 7/);
});
