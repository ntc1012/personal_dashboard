import type { LedgerEntry, PortfolioInput, Portfolio } from './types';
import {
  ledgerEntrySchema,
  marketActionSchema,
  marketBarSchema,
  marketRulesSchema,
} from './schemas';
import { settlementDate } from './calendar';
export function safeMoney(value: bigint): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error('Money exceeds safe integer boundary');
  return n;
}
export function bps(amount: bigint, rate: number): bigint {
  if (!Number.isSafeInteger(rate) || rate < 0 || rate > 10000)
    throw new Error('Invalid basis points');
  return (amount * BigInt(rate) + 5000n) / 10000n;
}
export function effectiveLedger(entries: LedgerEntry[]): LedgerEntry[] {
  const seen = new Map<string, LedgerEntry>();
  const removed = new Set<string>();
  for (const raw of entries) {
    const e = ledgerEntrySchema.parse(raw);
    const old = seen.get(e.id);
    if (old) {
      if (JSON.stringify(old) !== JSON.stringify(e))
        throw new Error('Conflicting duplicate ledger ID');
      continue;
    }
    if (e.supersedes || e.voids) {
      const target = e.supersedes || e.voids!;
      if (!seen.has(target) || removed.has(target))
        throw new Error('Invalid ledger revision target');
      removed.add(target);
    }
    seen.set(e.id, e);
  }
  return [...seen.values()]
    .filter((e) => !removed.has(e.id) && !e.voids)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at));
}
export function projectPortfolio(input: PortfolioInput): Portfolio {
  const { as_of, calendar } = input;
  marketRulesSchema.parse(input.rules);
  const entries = effectiveLedger(input.ledger).filter((e) => e.date <= as_of);
  const actions = input.actions
    .map((a) => marketActionSchema.parse(a))
    .filter((a) => a.ex_date <= as_of)
    .sort((a, b) => a.ex_date.localeCompare(b.ex_date));
  if (new Set(actions.map((a) => a.id)).size !== actions.length)
    throw new Error('Duplicate corporate action');
  const bars = input.bars.map((b) => marketBarSchema.parse(b));
  let cash = 0n,
    pendingCash = 0n,
    receivables = 0n,
    realized = 0n;
  const warnings: string[] = [];
  if (!input.rules.verified_at)
    warnings.push('Exchange rules are unverified simulation assumptions');
  const holdings = new Map<
    string,
    {
      quantity: bigint;
      available: bigint;
      cost: bigint;
      pending: { date: string; quantity: bigint }[];
    }
  >();
  const get = (symbol: string) => {
    let h = holdings.get(symbol);
    if (!h) {
      h = { quantity: 0n, available: 0n, cost: 0n, pending: [] };
      holdings.set(symbol, h);
    }
    return h;
  };
  const cashPending: { date: string; amount: bigint }[] = [];
  const release = (date: string) => {
    for (const c of cashPending)
      if (c.date <= date && c.amount) {
        cash += c.amount;
        pendingCash -= c.amount;
        c.amount = 0n;
      }
    for (const h of holdings.values())
      for (const p of h.pending)
        if (p.date <= date && p.quantity) {
          h.available += p.quantity;
          p.quantity = 0n;
        }
  };
  const events = [
    ...entries.map((e, i) => ({
      date: e.date,
      order: 1,
      i,
      e,
      a: null as (typeof actions)[number] | null,
    })),
    ...actions.map((a, i) => ({ date: a.ex_date, order: 0, i, a, e: null as LedgerEntry | null })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.i - b.i);
  const paid: { date: string; amount: bigint; symbol: string; quantity: bigint; cost: bigint }[] =
    [];
  const pay = (date: string) => {
    for (const p of paid)
      if (p.date <= date) {
        if (p.amount) {
          cash += p.amount;
          receivables -= p.amount;
          p.amount = 0n;
        }
        if (p.quantity) {
          const h = get(p.symbol);
          h.quantity += p.quantity;
          h.available += p.quantity;
          h.cost += p.cost;
          p.quantity = 0n;
          p.cost = 0n;
        }
      }
  };
  for (const event of events) {
    release(event.date);
    pay(event.date);
    if (event.a) {
      const a = event.a,
        h = get(a.symbol);
      if (a.type === 'cash_dividend') {
        const net =
          h.quantity * BigInt(a.cash_per_share) -
          bps(h.quantity * BigInt(a.cash_per_share), a.withholding_bps);
        receivables += net;
        paid.push({ date: a.pay_date, amount: net, symbol: a.symbol, quantity: 0n, cost: 0n });
      } else {
        const scale = 100000000n;
        const ratio = BigInt(Math.round(a.ratio * Number(scale)));
        const shares =
          a.type === 'split'
            ? (h.quantity * ratio) / scale - h.quantity
            : (h.quantity * ratio) / scale;
        if (a.type === 'split') {
          h.quantity += shares;
          h.available = (h.available * ratio) / scale;
          for (const p of h.pending) p.quantity = (p.quantity * ratio) / scale;
          for (const p of paid)
            if (p.symbol === a.symbol && p.quantity > 0n) p.quantity = (p.quantity * ratio) / scale;
        } else {
          // Pending rights own their average-cost share from the ex-date, before any sale.
          const cost = shares > 0n ? (h.cost * shares) / (h.quantity + shares) : 0n;
          h.cost -= cost;
          paid.push({ date: a.pay_date, amount: 0n, symbol: a.symbol, quantity: shares, cost });
        }
      }
      pay(event.date);
      continue;
    }
    const e = event.e!,
      q = BigInt(e.quantity),
      gross = q * BigInt(e.price),
      fee = BigInt(e.fee),
      tax = BigInt(e.tax);
    if (e.kind === 'deposit') {
      cash += gross - fee - tax;
      if (cash < 0n) throw new Error('Insufficient available cash');
    } else if (e.kind === 'withdrawal') {
      cash -= gross + fee + tax;
      if (cash < 0n) throw new Error('Insufficient available cash');
    } else {
      const h = get(e.symbol),
        settles = settlementDate(e.date, calendar, input.rules.settlement_sessions);
      if (e.kind === 'buy') {
        cash -= gross + fee + tax;
        if (cash < 0n) throw new Error('Insufficient available cash');
        h.quantity += q;
        h.cost += gross + fee + tax;
        h.pending.push({ date: settles, quantity: q });
      } else {
        if (h.available < q) throw new Error('Insufficient settled shares');
        const cost = (h.cost * q) / h.quantity;
        h.quantity -= q;
        h.available -= q;
        h.cost -= cost;
        const net = gross - fee - tax;
        pendingCash += net;
        cashPending.push({ date: settles, amount: net });
        realized += net - cost;
      }
    }
  }
  release(as_of);
  pay(as_of);
  let nav = cash + pendingCash + receivables;
  let missing = false;
  const result = [...holdings.entries()]
    .filter(
      ([symbol, h]) => h.quantity > 0n || paid.some((p) => p.symbol === symbol && p.quantity > 0n),
    )
    .map(([symbol, h]) => {
      const b = bars
        .filter((b) => b.symbol === symbol && b.date <= as_of && b.price_mode === 'raw' && b.unit!=='points')
        .sort((a, b) => b.date.localeCompare(a.date) || b.as_of.localeCompare(a.as_of))[0];
      const rights = paid.filter((p) => p.symbol === symbol).reduce((n, p) => n + p.quantity, 0n);
      const cost =
        h.cost + paid.filter((p) => p.symbol === symbol).reduce((n, p) => n + p.cost, 0n);
      if (b && b.date < as_of) warnings.push(`Stale raw valuation: ${symbol}, ${b.date}`);
      const misaligned = b && actions.some((a) => a.symbol === symbol && a.ex_date > b.date);
      if (misaligned)
        warnings.push(
          `Corporate action alignment unavailable: ${symbol} requires a post-action raw quote`,
        );
      const value = b && !misaligned ? (h.quantity + rights) * BigInt(b.close) : null;
      if (value === null) {
        missing = true;
        warnings.push(`Raw valuation unavailable: ${symbol}`);
      } else nav += value;
      return {
        symbol,
        quantity: safeMoney(h.quantity),
        available: safeMoney(h.available),
        pending: safeMoney(h.quantity - h.available + rights),
        cost: safeMoney(cost),
        market_value: value === null ? null : safeMoney(value),
        unrealized: value === null ? null : safeMoney(value - cost),
      };
    });
  return {
    cash: safeMoney(cash),
    pending_cash: safeMoney(pendingCash),
    receivables: safeMoney(receivables),
    holdings: result,
    nav: missing ? null : safeMoney(nav),
    realized: safeMoney(realized),
    warnings,
  };
}
export function validateTrade(entry: LedgerEntry, input: PortfolioInput): string[] {
  try {
    if (entry.date > input.as_of) throw new Error('Future ledger entry');
    if (entry.kind === 'buy' || entry.kind === 'sell') {
      if (entry.quantity % input.rules.lot_size !== 0)
        throw new Error('Quantity must match lot size');
      if (input.rules.tick_size && entry.price % input.rules.tick_size !== 0)
        throw new Error('Price must match tick size');
      const bar = input.bars
        .filter((b) => b.symbol === entry.symbol && b.date === entry.date && b.price_mode === 'raw')
        .sort((a,b)=>b.as_of.localeCompare(a.as_of)||b.fetched_at.localeCompare(a.fetched_at))[0];
      if (!bar) throw new Error('Raw EOD execution price unavailable');
      if (bar.unit==='points') throw new Error('Indices are reference points; simulated index trades are unavailable');
      if (!input.calendar.some((s) => s.date === entry.date && s.open))
        throw new Error('Trading session unavailable');
      if (bar?.suspended || bar?.volume === 0) throw new Error('Suspended or no-volume session');
      if (
        bar &&
        ((bar.ceiling !== undefined && entry.price > bar.ceiling) ||
          (bar.floor !== undefined && entry.price < bar.floor))
      )
        throw new Error('Price outside known band');
      const slip = BigInt(input.rules.slippage_bps ?? 0);
      const expected =
        input.execution === 'open'
          ? safeMoney(
              entry.kind === 'buy'
                ? (BigInt(bar.open) * (10000n + slip) + 9999n) / 10000n
                : (BigInt(bar.open) * (10000n - slip)) / 10000n,
            )
          : bar.close;
      if (entry.price !== expected)
        throw new Error(
          'Execution price must match raw close (or explicit backtest open with slippage)',
        );
      if (
        bar &&
        input.rules.max_participation_bps !== undefined &&
        BigInt(entry.quantity) * 10000n >
          BigInt(bar.volume) * BigInt(input.rules.max_participation_bps)
      )
        throw new Error('Volume participation limit exceeded');
    }
    projectPortfolio({ ...input, ledger: [...input.ledger, entry] });
    return [];
  } catch (e) {
    return [e instanceof Error ? e.message : String(e)];
  }
}
