import Papa from 'papaparse';
import type {
  MarketBar,
  MarketAction,
  LedgerEntry,
  MarketSymbol,
  MarketSession,
  MarketFinancial,
  MarketNews,
} from './types';
import {
  marketBarSchema,
  marketActionSchema,
  ledgerEntrySchema,
  marketSymbolSchema,
  marketSessionSchema,
  marketFinancialSchema,
  marketNewsSchema,
} from './schemas';
export type CsvKind =
  'bars' | 'actions' | 'ledger' | 'symbols' | 'calendar' | 'financials' | 'news';
export function parseMarketCsv(text: string, kind?: 'bars'): MarketBar[];
export function parseMarketCsv(text: string, kind: 'actions'): MarketAction[];
export function parseMarketCsv(text: string, kind: 'ledger'): LedgerEntry[];
export function parseMarketCsv(text: string, kind: 'symbols'): MarketSymbol[];
export function parseMarketCsv(text: string, kind: 'calendar'): MarketSession[];
export function parseMarketCsv(text: string, kind: 'financials'): MarketFinancial[];
export function parseMarketCsv(text: string, kind: 'news'): MarketNews[];
export function parseMarketCsv(
  text: string,
  kind: CsvKind,
): (
  | MarketBar
  | MarketAction
  | LedgerEntry
  | MarketSymbol
  | MarketSession
  | MarketFinancial
  | MarketNews
)[];
export function parseMarketCsv(text: string, kind: CsvKind = 'bars') {
  if (text.length > 5000000) throw new Error('CSV exceeds 5 MB limit');
  const parsed = Papa.parse<Record<string, string>>(text.replace(/^\uFEFF/, ''), {
    header: true,
    skipEmptyLines: 'greedy',
  });
  if (parsed.errors.length) throw new Error('Invalid CSV: ' + parsed.errors[0].message);
  if (!parsed.meta.fields?.length || parsed.data.length === 0)
    throw new Error('CSV requires header and data');
  if (parsed.meta.renamedHeaders && Object.keys(parsed.meta.renamedHeaders).length)
    throw new Error('Duplicate CSV headers');
  const seen = new Set<string>();
  const numericField = (raw: string | undefined, key: string, index: number) => {
    const syntax = key === 'ratio' ? /^\d+(?:\.\d{1,8})?$/ : /^\d+$/;
    if (raw === undefined || !syntax.test(raw))
      throw new Error(`CSV invalid integer number or ratio precision ${key} row ${index + 2}`);
    if (key !== 'ratio' && BigInt(raw) > BigInt(Number.MAX_SAFE_INTEGER))
      throw new Error(`CSV integer exceeds safe number ${key} row ${index + 2}`);
    return Number(raw);
  };
  return parsed.data.map((row, index) => {
    for (const value of Object.values(row))
      if (typeof value !== 'string' || /^[\s]*[=+@]/.test(value))
        throw new Error(`CSV formula or invalid field at row ${index + 2}`);
    const numbers =
      kind === 'bars'
        ? ['open', 'high', 'low', 'close', 'volume']
        : kind === 'ledger'
          ? ['quantity', 'price', 'fee', 'tax']
          : kind === 'actions'
            ? ['cash_per_share', 'ratio', 'withholding_bps']
            : [];
    const value: Record<string, unknown> = { ...row };
    for (const key of numbers) {
      value[key] = numericField(row[key], key, index);
    }
    if (kind === 'bars') {
      value.source = row.source || 'CSV manual import';
      value.price_mode = row.price_mode || 'unverified';
      value.version = row.version || 'csv-1';
      value.as_of = row.as_of || row.date + 'T23:59:59+07:00';
      value.fetched_at = row.fetched_at || value.as_of;
      for (const key of ['reference', 'ceiling', 'floor'])
        if (row[key]) value[key] = numericField(row[key], key, index);
    }
    if (kind === 'ledger')
      for (const key of ['supersedes', 'voids']) if (row[key] === '') delete value[key];
    for (const key of kind === 'symbols'
      ? ['active']
      : kind === 'calendar'
        ? ['open', 'settlement_open']
        : kind === 'bars'
          ? ['suspended']
          : [])
      if (row[key] !== undefined && row[key] !== '') {
        if (row[key] !== 'true' && row[key] !== 'false')
          throw new Error(`CSV invalid boolean ${key}`);
        value[key] = row[key] === 'true';
      } else delete value[key];
    if (kind === 'financials') {
      try {
        value.metrics = JSON.parse(row.metrics);
      } catch {
        throw new Error('Financial metrics must be JSON');
      }
    }
    const schema = {
      bars: marketBarSchema,
      actions: marketActionSchema,
      ledger: ledgerEntrySchema,
      symbols: marketSymbolSchema,
      calendar: marketSessionSchema,
      financials: marketFinancialSchema,
      news: marketNewsSchema,
    }[kind];
    const result = schema.safeParse(value);
    if (!result.success) throw new Error(`CSV row ${index + 2}: ${result.error.message}`);
    const key =
      kind === 'bars'
        ? `${row.symbol}:${row.date}`
        : kind === 'symbols'
          ? row.symbol
          : kind === 'calendar'
            ? `${row.exchange ?? ''}:${row.date}`
            : row.id;
    if (seen.has(key)) throw new Error(`CSV duplicate ${key}`);
    seen.add(key);
    return result.data;
  });
}
export function exportMarketCsv(rows: Record<string, unknown>[]): string {
  const safe = rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([key, value]) => [
        key,
        typeof value === 'string' && /^[\s]*[=+\-@\t\r]/.test(value)
          ? "'" + value
          : typeof value === 'object' && value !== null
            ? JSON.stringify(value)
            : value,
      ]),
    ),
  );
  return Papa.unparse(safe, { escapeFormulae: true });
}
