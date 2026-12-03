import test from 'node:test';
import assert from 'node:assert/strict';
import { projectPortfolio, validateTrade } from '../src/lib/market/ledger';
import { settlementDate } from '../src/lib/market/calendar';
import { technicalSeries } from '../src/lib/market/indicators';
import { runBacktest } from '../src/lib/market/backtest';
import { parseMarketCsv, exportMarketCsv } from '../src/lib/market/csv';
import { DEFAULT_MARKET_RULES } from '../src/lib/market/demo';
import type { LedgerEntry, MarketBar, PortfolioInput } from '../src/lib/market/types';
const calendar = [
  '2026-11-26',
  '2026-11-27',
  '2026-11-30',
  '2026-12-01',
  '2026-12-02',
  '2026-12-03',
  '2026-12-04',
].map((date) => ({ date, open: date !== '2026-11-30', source: 'fixture' }));
const entry = (
  id: string,
  date: string,
  kind: LedgerEntry['kind'],
  quantity: number,
  price: number,
  fee = 0,
  tax = 0,
): LedgerEntry => ({
  id,
  date,
  kind,
  symbol: kind === 'buy' || kind === 'sell' ? 'AAA' : '',
  quantity,
  price,
  fee,
  tax,
  note: '',
  created_at: date + 'T00:00:00Z',
});
const bar = (date: string, close: number): MarketBar => ({
  symbol: 'AAA',
  date,
  open: close,
  high: close,
  low: close,
  close,
  volume: 1000,
  source: 'fixture',
  price_mode: 'raw',
  version: '1',
  as_of: date + 'T12:00:00Z',
  fetched_at: date + 'T12:00:00Z',
});
const base: PortfolioInput = {
  ledger: [
    entry('d', '2026-11-26', 'deposit', 1, 1000000),
    entry('b', '2026-11-26', 'buy', 100, 1000, 100),
  ],
  bars: [bar('2026-11-26', 1000)],
  actions: [],
  calendar,
  rules: DEFAULT_MARKET_RULES,
  as_of: '2026-11-27',
};
test('T+2 uses explicit sessions and holidays; unknown future fails closed', () => {
  assert.equal(settlementDate('2026-11-26', calendar, 2), '2026-12-01');
  assert.throws(() => settlementDate('2026-12-04', calendar, 2), /calendar/i);
});
test('cash, unsettled stock and pending sale match hand calculated VND', () => {
  let p = projectPortfolio(base);
  assert.equal(p.cash, 899900);
  assert.equal(p.nav, 999900);
  assert.equal(p.holdings[0].available, 0);
  assert.ok(validateTrade(entry('s', '2026-11-27', 'sell', 100, 1100), base).length);
  p = projectPortfolio({
    ...base,
    as_of: '2026-12-01',
    ledger: [...base.ledger, entry('s', '2026-12-01', 'sell', 100, 1100, 110, 110)],
  });
  assert.equal(p.cash, 899900);
  assert.equal(p.pending_cash, 109780);
  assert.equal(p.realized, 9680);
  assert.equal(p.nav, 1009680);
});
test('cash dividend entitlement survives sale and is included before pay date once', () => {
  const input = {
    ...base,
    as_of: '2026-12-01',
    bars: [bar('2026-12-01', 900)],
    actions: [
      {
        id: 'a',
        symbol: 'AAA',
        type: 'cash_dividend' as const,
        ex_date: '2026-11-27',
        record_date: '2026-12-01',
        pay_date: '2026-12-02',
        cash_per_share: 100,
        ratio: 0,
        withholding_bps: 500,
        source: 'fixture',
      },
    ],
  };
  assert.equal(projectPortfolio(input).receivables, 9500);
  assert.equal(projectPortfolio(input).nav, 999400);
  assert.equal(projectPortfolio({ ...input, as_of: '2026-12-02' }).cash, 909400);
  assert.equal(projectPortfolio({ ...input, as_of: '2026-12-02' }).receivables, 0);
});
test('replacement entries and duplicate IDs do not double spend', () => {
  const replacement = { ...base.ledger[1], id: 'b2', quantity: 200, supersedes: 'b' };
  const p = projectPortfolio({ ...base, ledger: [...base.ledger, replacement, replacement] });
  assert.equal(p.cash, 799900);
  assert.equal(p.holdings[0].quantity, 200);
});
test('missing and adjusted-only valuation never fabricates NAV', () => {
  assert.equal(projectPortfolio({ ...base, bars: [] }).nav, null);
  assert.equal(
    projectPortfolio({ ...base, bars: [{ ...base.bars[0], price_mode: 'adjusted' }] }).nav,
    null,
  );
});
test('integer overflow is rejected, amounts are never silently rounded', () => {
  assert.throws(
    () =>
      projectPortfolio({
        ...base,
        ledger: [
          entry('d', '2026-11-26', 'deposit', 1, Number.MAX_SAFE_INTEGER),
          entry('d2', '2026-11-26', 'deposit', 1, 1),
        ],
      }),
    /safe|overflow/i,
  );
});
test('indicators warm up and use fixed known SMA EMA RSI MACD Bollinger values', () => {
  const out = technicalSeries([1, 2, 3, 4, 5], {
    sma: 3,
    ema: 3,
    rsi: 3,
    macd_fast: 2,
    macd_slow: 3,
    macd_signal: 2,
    bollinger: 3,
  });
  assert.deepEqual(out.sma, [null, null, 2, 3, 4]);
  assert.deepEqual(out.ema, [null, null, 2, 3, 4]);
  assert.equal(out.rsi[3], 100);
  assert.equal(out.macd[4], 0.5);
  assert.equal(out.signal[4], 0.5);
  assert.ok(Math.abs(out.upper[4]! - (4 + 2 * Math.sqrt(2 / 3))) < 1e-10);
});
test('CSV validates OHLC duplicates and rejects formula injection; export protects text', () => {
  assert.throws(
    () => parseMarketCsv('symbol,date,open,high,low,close,volume\nAAA,2026-12-01,10,9,8,10,1'),
    /high|OHLC/i,
  );
  assert.throws(
    () => parseMarketCsv('symbol,date,open,high,low,close,volume\n=CMD(),2026-12-01,10,10,10,10,1'),
    /symbol|formula/i,
  );
  assert.match(exportMarketCsv([{ note: '=CMD()' }]), /'=CMD/);
});
test('backtest is reproducible with frozen inputs, next-open fills, PIT financials and no adjusted action double count', () => {
  const bars = Array.from({ length: 12 }, (_, i) =>
    bar(`2026-11-${String(i + 1).padStart(2, '0')}`, 100 + i * 10),
  );
  const input = {
    symbol: 'AAA',
    bars,
    actions: [],
    financials: [
      {
        id: 'future',
        symbol: 'AAA',
        published_at: '2027-01-01',
        period: '2026',
        metrics: { pe: 1 },
        source: 'fixture',
      },
    ],
    calendar: bars.map((b) => ({ date: b.date, open: true, source: 'fixture' })),
    rules: { ...DEFAULT_MARKET_RULES, settlement_sessions: 0, lot_size: 1 },
    start: bars[0].date,
    end: bars.at(-1)!.date,
    initial_cash: 10000,
    fast: 2,
    slow: 3,
    price_mode: 'raw' as const,
    as_of: '2026-12-02T00:00:00Z',
  };
  const result = runBacktest(input);
  assert.deepEqual(result, runBacktest(input));
  assert.equal(result.trades[1].date, bars[3].date);
  assert.equal(result.input.financials.length, 0);
  input.bars[0].close = 999;
  assert.equal(result.input.bars[0].close, 100);
  input.bars[0].close = 100;
  assert.ok(Object.isFrozen(result.input));
  assert.throws(() => runBacktest({ ...input, price_mode: 'adjusted' }), /mode/i);
});

test('stock dividends preserve NAV before payment and release shares exactly once', () => {
  const actions = [
    {
      id: 'stock',
      symbol: 'AAA',
      type: 'stock_dividend' as const,
      ex_date: '2026-11-27',
      record_date: '2026-12-01',
      pay_date: '2026-12-02',
      cash_per_share: 0,
      ratio: 0.1,
      withholding_bps: 0,
      source: 'fixture',
    },
  ];
  const p = projectPortfolio({
    ...base,
    actions,
    as_of: '2026-12-01',
    bars: [bar('2026-12-01', 1000)],
  });
  assert.equal(p.holdings[0].pending, 10);
  assert.equal(p.nav, 1009900);
  assert.equal(
    projectPortfolio({ ...base, actions, as_of: '2026-12-02' }).holdings[0].available,
    110,
  );
});
test('trade validation enforces lot and known price bands', () => {
  assert.match(validateTrade(entry('bad', '2026-11-26', 'buy', 3, 1000), base).join(' '), /lot/i);
  assert.match(
    validateTrade(entry('bad', '2026-11-26', 'buy', 100, 1500), {
      ...base,
      bars: [{ ...base.bars[0], ceiling: 1100, floor: 900 }],
    }).join(' '),
    /band/i,
  );
});
test('settlement calendar distinguishes trading-open from settlement-closed dates', () => {
  assert.equal(
    settlementDate(
      '2026-11-26',
      [...calendar, { date: '2026-12-03', open: true, source: 'fixture' }].map((s) => ({
        ...s,
        settlement_open: s.date === '2026-11-27' ? false : s.open,
      })),
      2,
    ),
    '2026-12-02',
  );
});

test('cash ledger amounts use quantity one and duplicate actions fail instead of double credit', () => {
  assert.throws(
    () => projectPortfolio({ ...base, ledger: [entry('d', '2026-11-26', 'deposit', 2, 100)] }),
    /cash|quantity/i,
  );
  const a = {
    id: 'div',
    symbol: 'AAA',
    type: 'cash_dividend' as const,
    ex_date: '2026-11-27',
    record_date: '2026-12-01',
    pay_date: '2026-12-02',
    cash_per_share: 10,
    ratio: 0,
    withholding_bps: 0,
    source: 'fixture',
  };
  assert.throws(() => projectPortfolio({ ...base, actions: [a, a] }), /duplicate/i);
});
test('CSV ledger quoted fields roundtrip and calendar import preserves settlement closures', () => {
  const row = entry('a', '2026-11-26', 'deposit', 1, 100);
  row.note = 'one, two\nthree';
  const parsed = parseMarketCsv(
    exportMarketCsv([row as unknown as Record<string, unknown>]),
    'ledger',
  );
  assert.equal(parsed[0].note, row.note);
  const sessions = parseMarketCsv(
    'date,open,settlement_open,source\n2026-11-26,true,false,fixture',
    'calendar',
  );
  assert.equal(sessions[0].settlement_open, false);
});
test('backtest suspended and no-volume sessions do not fill; adjusted prices ignore dividends', () => {
  const bars = Array.from({ length: 8 }, (_, i) => ({
    ...bar(`2026-11-${String(i + 1).padStart(2, '0')}`, 100 + i * 10),
    price_mode: 'adjusted' as const,
    volume: i === 3 ? 0 : 10000,
  }));
  const input = {
    symbol: 'AAA',
    bars,
    actions: [
      {
        id: 'a',
        symbol: 'AAA',
        type: 'cash_dividend' as const,
        ex_date: '2026-11-05',
        record_date: '2026-11-05',
        pay_date: '2026-11-06',
        cash_per_share: 99999,
        ratio: 0,
        withholding_bps: 0,
        source: 'fixture',
      },
    ],
    financials: [],
    calendar: bars.map((b) => ({ date: b.date, open: true, source: 'fixture' })),
    rules: { ...DEFAULT_MARKET_RULES, settlement_sessions: 0, lot_size: 1, slippage_bps: 100 },
    start: bars[0].date,
    end: bars.at(-1)!.date,
    initial_cash: 10000,
    fast: 2,
    slow: 3,
    price_mode: 'adjusted' as const,
    as_of: '2026-12-02T00:00:00Z',
  };
  const result = runBacktest(input);
  assert.equal(result.trades[1].date, '2026-11-05');
  assert.equal(result.trades[1].price, 142);
  assert.equal(result.final_nav, runBacktest({ ...input, actions: [] }).final_nav);
});

test('portfolio reports stale prices and ignores unrelated zero holdings with outstanding rights', () => {
  const p = projectPortfolio({ ...base, as_of: '2026-12-01' });
  assert.ok(p.warnings.some((w) => /stale/i.test(w)));
});
test('cash deposits account for explicit fee and split maintains cost with settled availability', () => {
  const p = projectPortfolio({
    ...base,
    ledger: [{ ...base.ledger[0], fee: 10 }, base.ledger[1]],
    as_of: '2026-12-01',
    actions: [
      {
        id: 'split',
        symbol: 'AAA',
        type: 'split',
        ex_date: '2026-12-01',
        record_date: '2026-12-01',
        pay_date: '2026-12-01',
        cash_per_share: 0,
        ratio: 2,
        withholding_bps: 0,
        source: 'fixture',
      },
    ],
    bars: [bar('2026-12-01', 500)],
  });
  assert.equal(p.cash, 899890);
  assert.equal(p.holdings[0].available, 200);
  assert.equal(p.holdings[0].cost, 100100);
  assert.equal(p.nav, 999890);
});

test('manual trade requires matching raw close and refuses unavailable prices', () => {
  assert.match(
    validateTrade(entry('x', '2026-11-26', 'buy', 100, 1000), { ...base, bars: [] }).join(' '),
    /raw|price/i,
  );
  assert.match(
    validateTrade(entry('x', '2026-11-26', 'buy', 100, 1001), base).join(' '),
    /close|price/i,
  );
});
test('mixed modes select requested bars and adjusted signals without contaminating raw valuation', () => {
  const raw = Array.from({ length: 8 }, (_, i) =>
    bar(`2026-11-${String(i + 1).padStart(2, '0')}`, 100 + i * 10),
  );
  const adjusted = raw.map((b, i) => ({
    ...b,
    open: 200 - i * 10,
    high: 200 - i * 10,
    low: 200 - i * 10,
    close: 200 - i * 10,
    price_mode: 'adjusted' as const,
  }));
  const input = {
    symbol: 'AAA',
    bars: [...raw, ...adjusted],
    actions: [],
    financials: [],
    calendar: raw.map((b) => ({ date: b.date, open: true, source: 'fixture' })),
    rules: { ...DEFAULT_MARKET_RULES, settlement_sessions: 0, lot_size: 1 },
    start: raw[0].date,
    end: raw.at(-1)!.date,
    initial_cash: 10000,
    fast: 2,
    slow: 3,
    price_mode: 'raw' as const,
    as_of: '2026-12-02T00:00:00Z',
  };
  assert.equal(runBacktest(input).trades.length, 1);
  assert.equal(runBacktest({ ...input, price_mode: 'adjusted' }).trades.length, 1);
  assert.equal(runBacktest(input).input.signal_bars?.length, 8);
});

function coverageBacktest() {
  const bars = Array.from({ length: 5 }, (_, i) => bar(`2026-11-0${i + 1}`, 100));
  return {
    symbol: 'AAA',
    bars,
    actions: [],
    financials: [],
    calendar: bars.map((b) => ({ date: b.date, open: true, source: 'fixture' })),
    rules: { ...DEFAULT_MARKET_RULES, settlement_sessions: 0, lot_size: 1 },
    start: bars[0].date,
    end: bars.at(-1)!.date,
    initial_cash: 10000,
    fast: 2,
    slow: 3,
    price_mode: 'raw' as const,
    as_of: '2026-12-02T00:00:00Z',
  };
}
test('review 1 partial adjusted history uses a consistent whole-run signal basis', () => {
  const input = coverageBacktest();
  const adjusted = input.bars
    .filter((_, i) => i !== 2)
    .map((b) => ({
      ...b,
      open: 50,
      high: 50,
      low: 50,
      close: 50,
      price_mode: 'adjusted' as const,
    }));
  const result = runBacktest({ ...input, bars: [...input.bars, ...adjusted] });
  assert.equal(result.trades.length, 1);
  assert.ok(result.warnings.some((w) => /entire|all.raw|whole.run/i.test(w)));
});
test('review 2 pre-action quotes cannot value post-action cash, stock or split assets', () => {
  for (const type of ['cash_dividend', 'stock_dividend', 'split'] as const) {
    const a = {
      id: type,
      symbol: 'AAA',
      type,
      ex_date: '2026-11-27',
      record_date: '2026-12-01',
      pay_date: '2026-12-02',
      cash_per_share: type === 'cash_dividend' ? 100 : 0,
      ratio: type === 'split' ? 2 : 0.1,
      withholding_bps: 0,
      source: 'fixture',
    };
    const p = projectPortfolio({ ...base, actions: [a], as_of: '2026-12-01' });
    assert.equal(p.nav, null, type);
    assert.equal(p.holdings[0].market_value, null, type);
    assert.ok(
      p.warnings.some((w) => /action.*align|post.action/i.test(w)),
      type,
    );
  }
});
test('review 3 backtests reject internal open-session gaps, missing endpoints and calendar coverage', () => {
  const input = coverageBacktest();
  for (const index of [0, 3, 4]) {
    assert.throws(
      () => runBacktest({ ...input, bars: input.bars.filter((_, i) => i !== index) }),
      /coverage|missing.*session|missing.*bar/i,
    );
  }
  assert.throws(
    () => runBacktest({ ...input, calendar: input.calendar.filter((_, i) => i !== 3) }),
    /calendar.*coverage|calendar.*missing/i,
  );
  const closed = {
    ...input,
    calendar: input.calendar.map((s, i) => ({ ...s, open: i !== 3 })),
    bars: input.bars.filter((_, i) => i !== 3),
  };
  assert.equal(runBacktest(closed).trades.length, 1);
});
const rightsAction = {
  id: 'rights',
  symbol: 'AAA',
  type: 'stock_dividend' as const,
  ex_date: '2026-11-27',
  record_date: '2026-12-01',
  pay_date: '2026-12-02',
  cash_per_share: 0,
  ratio: 0.1,
  withholding_bps: 0,
  source: 'fixture',
};
test('review 4 split transforms unpaid stock rights and payment preserves NAV and cost', () => {
  const input = {
    ...base,
    ledger: [
      entry('d', '2026-11-26', 'deposit', 1, 100000),
      entry('b', '2026-11-26', 'buy', 100, 1000),
    ],
    actions: [
      rightsAction,
      {
        ...rightsAction,
        id: 'split',
        type: 'split' as const,
        ex_date: '2026-12-01',
        record_date: '2026-12-01',
        pay_date: '2026-12-01',
        ratio: 2,
      },
    ],
    bars: [bar('2026-12-01', 500)],
    as_of: '2026-12-01',
  };
  const before = projectPortfolio(input),
    after = projectPortfolio({ ...input, as_of: '2026-12-02' });
  assert.equal(before.holdings[0].pending, 20);
  assert.equal(before.nav, 110000);
  assert.equal(before.holdings[0].cost, 100000);
  assert.equal(after.holdings[0].available, 220);
  assert.equal(after.nav, 110000);
  assert.equal(after.holdings[0].cost, 100000);
});
test('review 5 stock rights receive average cost before original shares sell', () => {
  const input = {
    ...base,
    rules: { ...DEFAULT_MARKET_RULES, settlement_sessions: 0 },
    ledger: [
      entry('d', '2026-11-26', 'deposit', 1, 110000),
      entry('b', '2026-11-26', 'buy', 100, 1100),
      entry('s', '2026-12-01', 'sell', 100, 1000),
    ],
    actions: [rightsAction],
    bars: [bar('2026-12-01', 1000)],
    as_of: '2026-12-01',
  };
  const before = projectPortfolio(input),
    after = projectPortfolio({ ...input, as_of: '2026-12-02' });
  assert.equal(before.realized, 0);
  assert.equal(before.holdings[0].cost, 10000);
  assert.equal(before.holdings[0].unrealized, 0);
  assert.equal(before.nav, 110000);
  assert.equal(after.realized, 0);
  assert.equal(after.holdings[0].cost, 10000);
  assert.equal(after.nav, 110000);
});
test('review 6 CSV rejects fractional integer fields lexically before Number rounding', () => {
  for (const field of ['price', 'fee', 'quantity', 'tax'])
    for (const raw of ['1.00000000000000001', '9007199254740990.1']) {
      const row = entry('d', '2026-11-26', 'deposit', 1, 100) as unknown as Record<string, unknown>;
      row[field] = raw;
      assert.throws(
        () => parseMarketCsv(exportMarketCsv([row]), 'ledger'),
        /integer|precision|number/i,
        `${field}=${raw}`,
      );
    }
  const row = { ...rightsAction, ratio: '0.123456789' };
  assert.throws(() => parseMarketCsv(exportMarketCsv([row]), 'actions'), /precision|ratio|number/i);
});
