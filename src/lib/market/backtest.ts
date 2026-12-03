import type { BacktestInput, BacktestResult, LedgerEntry, MarketBar } from './types';
import { sma } from './indicators';
import { bps, projectPortfolio, safeMoney, validateTrade } from './ledger';
import { dateSchema, marketBarSchema, marketRulesSchema } from './schemas';
import { stableMarketId, canonicalMarketJson } from './identity';
function freeze<T>(value: T): T {
  if (value && typeof value === 'object') {
    for (const nested of Object.values(value)) freeze(nested);
    Object.freeze(value);
  }
  return value;
}
export function runBacktest(raw: BacktestInput): BacktestResult {
  const input = structuredClone(raw);
  marketRulesSchema.parse(input.rules);
  dateSchema.parse(input.start);
  dateSchema.parse(input.end);
  if (!Number.isSafeInteger(input.initial_cash) || input.initial_cash <= 0)
    throw new Error('Invalid initial cash');
  if (
    input.start > input.end ||
    !Number.isInteger(input.fast) ||
    input.fast < 1 ||
    !Number.isInteger(input.slow) ||
    input.slow <= input.fast
  )
    throw new Error('Invalid backtest range or periods');
  input.financials = input.financials.filter(
    (f) => f.published_at <= input.as_of && f.published_at.slice(0, 10) <= input.end,
  );
  input.actions = input.actions.filter((a) => a.ex_date <= input.end);
  const byDate = new Map<string, MarketBar>();
  const signals = new Map<string, MarketBar>();
  for (const rawBar of [...input.bars, ...(input.signal_bars ?? [])]) {
    const b = marketBarSchema.parse(rawBar);
    if (
      b.symbol !== input.symbol ||
      b.date < input.start ||
      b.date > input.end ||
      b.as_of > input.as_of
    )
      continue;
    if (b.price_mode === 'adjusted') {
      const old = signals.get(b.date);
      if (!old || old.as_of < b.as_of) signals.set(b.date, b);
    }
    if (b.price_mode !== input.price_mode) continue;
    const old = byDate.get(b.date);
    if (!old || old.as_of < b.as_of) byDate.set(b.date, b);
  }
  input.bars = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  input.signal_bars = [...signals.values()].sort((a, b) => a.date.localeCompare(b.date));
  if (!input.bars.length) throw new Error('No bars for requested backtest price mode');
  const calendar = new Map(input.calendar.map((s) => [s.date, s]));
  const absentCalendar: string[] = [];
  const absentBars: string[] = [];
  for (
    let time = Date.parse(input.start + 'T00:00:00Z');
    time <= Date.parse(input.end + 'T00:00:00Z');
    time += 86400000
  ) {
    const date = new Date(time).toISOString().slice(0, 10),
      session = calendar.get(date);
    if (!session) absentCalendar.push(date);
    else if (session.open && !byDate.has(date)) absentBars.push(date);
    else if (!session.open && byDate.has(date))
      throw new Error(`Bar supplied for known closed session: ${date}`);
  }
  if (absentCalendar.length)
    throw new Error(`Calendar coverage missing: ${absentCalendar.join(', ')}`);
  if (absentBars.length)
    throw new Error(`Missing bars for open-session coverage: ${absentBars.join(', ')}`);
  if (input.bars.length < input.slow + 1) throw new Error('Insufficient bars for backtest');
  const warnings = [
    'Simulation only. EOD signals fill at next session open. Configured slippage and fee assumptions applied; intraday liquidity is unknown.',
  ];
  if (!input.rules.verified_at) warnings.push('Unverified exchange rules');
  if (input.price_mode === 'adjusted')
    warnings.push('Adjusted-price total-return proxy; corporate actions are not applied again');
  const adjustedSignalsComplete = input.bars.every((b) => signals.has(b.date));
  if (input.price_mode === 'raw' && !adjustedSignalsComplete)
    warnings.push(
      'Adjusted signal history unavailable or incomplete; entire run uses all-raw SMA signals, which can be distorted by corporate actions',
    );
  if (!calendar.get(input.start)?.open)
    warnings.push(
      `Requested start ${input.start} is a known closure; first open session is ${input.bars[0].date}`,
    );
  if (!calendar.get(input.end)?.open)
    warnings.push(
      `Requested end ${input.end} is a known closure; final valuation is from ${input.bars.at(-1)!.date}`,
    );
  const first = input.bars[0].date;
  const trades: LedgerEntry[] = [
    {
      id: 'initial',
      date: first,
      kind: 'deposit',
      symbol: '',
      quantity: 1,
      price: input.initial_cash,
      fee: 0,
      tax: 0,
      note: 'Backtest initial capital',
      created_at: first + 'T00:00:00Z',
    },
  ];
  const signalCloses = input.bars.map((b) =>
    adjustedSignalsComplete ? signals.get(b.date)!.close : b.close,
  );
  const fast = sma(signalCloses, input.fast),
    slow = sma(signalCloses, input.slow);
  const equity: BacktestResult['equity'] = [];
  const projection = (date: string, open?: MarketBar) => ({
    ledger: trades,
    bars: [
      ...input.bars
        .filter((b) => b.date <= date)
        .map((b) => ({ ...b, price_mode: 'raw' as const })),
      ...(open ? [{ ...open, close: open.open, price_mode: 'raw' as const }] : []),
    ],
    actions: input.price_mode === 'raw' ? input.actions : [],
    calendar: input.calendar,
    rules: input.rules,
    as_of: date,
    execution: 'open' as const,
  });
  for (let i = 0; i < input.bars.length; i++) {
    const b = input.bars[i];
    if (i > 0 && fast[i - 1] !== null && slow[i - 1] !== null) {
      const p = projectPortfolio(projection(b.date, b));
      const h = p.holdings.find((h) => h.symbol === input.symbol);
      const buy = fast[i - 1]! > slow[i - 1]! && !h?.quantity;
      const sell = fast[i - 1]! < slow[i - 1]! && (h?.available ?? 0) > 0;
      const slip = BigInt(input.rules.slippage_bps ?? 0);
      const execution = safeMoney(
        buy
          ? (BigInt(b.open) * (10000n + slip) + 9999n) / 10000n
          : (BigInt(b.open) * (10000n - slip)) / 10000n,
      );
      let q = 0;
      if (buy) {
        const lot = BigInt(input.rules.lot_size);
        q = safeMoney(
          ((BigInt(p.cash) * 10000n) /
            (BigInt(execution) * (10000n + BigInt(input.rules.fee_bps))) /
            lot) *
            lot,
        );
      } else if (sell) q = h!.available;
      if (q > 0) {
        const gross = BigInt(q) * BigInt(execution);
        const e: LedgerEntry = {
          id: `trade-${i}`,
          date: b.date,
          kind: buy ? 'buy' : 'sell',
          symbol: input.symbol,
          quantity: q,
          price: execution,
          fee: safeMoney(bps(gross, input.rules.fee_bps)),
          tax: buy ? 0 : safeMoney(bps(gross, input.rules.sell_tax_bps)),
          note: 'SMA signal from previous close',
          created_at: b.date + 'T00:00:00Z',
        };
        const errors = validateTrade(e, projection(b.date, b));
        if (errors.length) warnings.push(`${b.date}: ${errors.join('; ')}`);
        else trades.push(e);
      }
    }
    const p = projectPortfolio(projection(b.date));
    equity.push({ date: b.date, nav: p.nav });
  }
  const finalNav = equity.at(-1)!.nav;
  let peak = input.initial_cash,
    drawdown = 0;
  for (const p of equity)
    if (p.nav !== null) {
      peak = Math.max(peak, p.nav);
      drawdown = Math.min(drawdown, p.nav / peak - 1);
    }
  return {
    id: stableMarketId('backtest:'+canonicalMarketJson(input)),
    engine_version: 'market-engine-1',
    input: freeze(input),
    trades,
    equity,
    final_nav: finalNav,
    total_return: finalNav === null ? null : finalNav / input.initial_cash - 1,
    max_drawdown: drawdown,
    warnings: [...new Set(warnings)],
  };
}
