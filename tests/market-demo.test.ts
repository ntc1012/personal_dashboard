import test from 'node:test';
import assert from 'node:assert/strict';
import { demoMarketSnapshot } from '../src/lib/market/demo';
import { settlementDate } from '../src/lib/market/calendar';

test('Preview demo has dated synthetic candles and enough future sessions to test T+2', () => {
  const state = demoMarketSnapshot('2026-12-03T10:00:00Z');
  assert.equal(state.demo, true);
  assert.equal(state.bars.at(-1)?.date, '2026-12-03');
  assert.equal(settlementDate('2026-12-03', state.calendar, 2), '2026-12-07');
  assert.equal(state.ledger.length, 0);
});
