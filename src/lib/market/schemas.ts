import { z } from 'zod';
import { brokerLink } from './links';
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T00:00:00Z');
    return !isNaN(+d) && d.toISOString().slice(0, 10) === v;
  }, 'Invalid calendar date');
const symbol = z.string().regex(/^[A-Z0-9]{2,12}$/);
export const marketSymbolSchema = z.object({
  symbol,
  name: z.string().min(1),
  exchange: z.enum(['HOSE', 'HNX', 'UPCOM']),
  industry: z.string(),
  type: z.enum(['stock', 'index']),
  active: z.boolean(),
});
export const marketBarSchema = z
  .object({
    symbol,
    date: dateSchema,
    open: z.number().positive().finite().max(Number.MAX_SAFE_INTEGER),
    high: z.number().positive().finite().max(Number.MAX_SAFE_INTEGER),
    low: z.number().positive().finite().max(Number.MAX_SAFE_INTEGER),
    close: z.number().positive().finite().max(Number.MAX_SAFE_INTEGER),
    unit: z.enum(['VND','points']).optional(),
    volume: integer,
    source: z.string().min(1),
    price_mode: z.enum(['raw', 'adjusted', 'unverified']),
    version: z.string().min(1),
    as_of: z.string().min(1),
    fetched_at: z.string().min(1),
    reference: integer.optional(),
    ceiling: integer.optional(),
    floor: integer.optional(),
    suspended: z.boolean().optional(),
  })
  .refine(
    (b) => b.high >= Math.max(b.open, b.close, b.low) && b.low <= Math.min(b.open, b.close),
    'Invalid OHLC high/low',
  ).refine(b=>b.unit==='points'||[b.open,b.high,b.low,b.close].every(Number.isSafeInteger),'Stock prices must use integer VND');
export const marketActionSchema = z
  .object({
    id: z.string().min(1),
    symbol,
    type: z.enum(['cash_dividend', 'stock_dividend', 'split']),
    ex_date: dateSchema,
    record_date: dateSchema,
    pay_date: dateSchema,
    cash_per_share: integer,
    ratio: z.number().finite().nonnegative(),
    withholding_bps: integer.max(10000),
    source: z.string().min(1),
  })
  .refine((a) => a.ex_date <= a.record_date && a.ex_date <= a.pay_date, 'Invalid action dates')
  .refine((a) => a.type !== 'split' || a.ratio > 0, 'Split ratio must be positive');
export const ledgerEntrySchema = z
  .object({
    id: z.string().min(1),
    date: dateSchema,
    kind: z.enum(['deposit', 'withdrawal', 'buy', 'sell']),
    symbol: z.string(),
    quantity: integer.positive(),
    price: integer.positive(),
    fee: integer,
    tax: integer,
    note: z.string().max(10000),
    supersedes: z.string().nullable().optional(),
    voids: z.string().nullable().optional(),
    created_at: z.string().min(1),
  })
  .refine(
    (e) => !['buy', 'sell'].includes(e.kind) || symbol.safeParse(e.symbol).success,
    'Invalid trade symbol',
  )
  .refine((e) => !(e.supersedes && e.voids), 'Cannot replace and void together')
  .refine(
    (e) => !['deposit', 'withdrawal'].includes(e.kind) || e.quantity === 1,
    'Cash entries require quantity one',
  );
export const marketRulesSchema = z.object({
  broker_url_template: z.string().max(1000).refine(v=>!v||brokerLink(v,'TEST')!==null,'Broker link must be HTTPS without credentials').optional(),
  version: z.string().min(1),
  verified_at: z.string().nullable(),
  settlement_sessions: integer.max(10),
  fee_bps: integer.max(10000),
  sell_tax_bps: integer.max(10000),
  lot_size: integer.positive(),
  source: z.string().min(1),
  tick_size: integer.positive().optional(),
  max_participation_bps: integer.max(10000).optional(),
  slippage_bps: integer.max(10000).optional(),
});
export const marketCommandSchema = z.object({ kind: z.string().min(1) }).catchall(z.unknown());
export const parseLedgerEntry = (value: unknown) => ledgerEntrySchema.parse(value);

export const marketSessionSchema = z.object({
  date: dateSchema,
  open: z.boolean(),
  settlement_open: z.boolean().optional(),
  exchange: z.enum(['HOSE', 'HNX', 'UPCOM']).optional(),
  source: z.string().min(1),
});
export const marketFinancialSchema = z.object({
  id: z.string().min(1),
  symbol,
  published_at: z.string().min(1),
  period: z.string().min(1),
  metrics: z.record(z.string(), z.number().finite().nullable()),
  source: z.string().min(1),
});
export const marketNewsSchema = z.object({
  kind: z.enum(['press','disclosure']).optional(),
  id: z.string().min(1),
  symbol,
  title: z.string().min(1),
  url: z.url().refine((s) => /^https?:/.test(s), 'Only HTTP links allowed'),
  published_at: z.string().min(1),
  source: z.string().min(1),
});
