export type Exchange = 'HOSE' | 'HNX' | 'UPCOM';
export interface MarketSymbol {
  symbol: string;
  name: string;
  exchange: Exchange;
  industry: string;
  type: 'stock' | 'index';
  active: boolean;
}
export interface MarketBar {
  unit?: 'VND' | 'points';
  symbol: string;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  source: string;
  price_mode: 'raw' | 'adjusted' | 'unverified';
  version: string;
  as_of: string;
  fetched_at: string;
  reference?: number;
  ceiling?: number;
  floor?: number;
  suspended?: boolean;
}
export interface MarketAction {
  id: string;
  symbol: string;
  type: 'cash_dividend' | 'stock_dividend' | 'split';
  ex_date: string;
  record_date: string;
  pay_date: string;
  cash_per_share: number;
  ratio: number;
  withholding_bps: number;
  source: string;
}
export interface LedgerEntry {
  id: string;
  date: string;
  kind: 'deposit' | 'withdrawal' | 'buy' | 'sell';
  symbol: string;
  quantity: number;
  price: number;
  fee: number;
  tax: number;
  note: string;
  supersedes?: string | null;
  voids?: string | null;
  created_at: string;
}
export interface MarketSession {
  date: string;
  open: boolean;
  settlement_open?: boolean;
  exchange?: Exchange;
  source: string;
}
export interface MarketRules {
  broker_url_template?: string;
  version: string;
  verified_at: string | null;
  settlement_sessions: number;
  fee_bps: number;
  sell_tax_bps: number;
  lot_size: number;
  source: string;
  tick_size?: number;
  max_participation_bps?: number;
  slippage_bps?: number;
}
export interface MarketFinancial {
  id: string;
  symbol: string;
  published_at: string;
  period: string;
  metrics: Record<string, number | null>;
  source: string;
}
export interface MarketNews {
  kind?: 'press' | 'disclosure';
  id: string;
  symbol: string;
  title: string;
  url: string;
  published_at: string;
  source: string;
}
export interface MarketJournal {
  review_trigger?: 'date' | 'price_above' | 'price_below' | 'disclosure';
  review_price?: number | null;
  outcome?: 'good' | 'bad' | 'unclear';
  outcome_note?: string;
  id: string;
  symbol: string;
  date: string;
  thesis: string;
  risks: string;
  checklist: string[];
  review_date: string | null;
  created_at: string;
}
export interface MarketAlert {
  id: string;
  symbol: string;
  kind: 'above' | 'below' | 'volume' | 'disclosure';
  threshold: number;
  enabled: boolean;
}
export interface MarketNotice {
  id: string;
  message: string;
  created_at: string;
  read: boolean;
  kind: string;
}
export interface MarketRun {
  id: string;
  status: string;
  started_at: string;
  finished_at?: string;
  error?: string;
}
export interface MarketSnapshot {
  revision?: number;
  configured: boolean;
  error: string | null;
  symbols: MarketSymbol[];
  bars: MarketBar[];
  actions: MarketAction[];
  financials: MarketFinancial[];
  news: MarketNews[];
  calendar: MarketSession[];
  watchlist: { symbol: string }[];
  ledger: LedgerEntry[];
  journal: MarketJournal[];
  alerts: MarketAlert[];
  notices: MarketNotice[];
  runs: MarketRun[];
  backtests: BacktestResult[];
  rules: MarketRules;
  demo?: boolean;
}
export interface Holding {
  symbol: string;
  quantity: number;
  available: number;
  pending: number;
  cost: number;
  market_value: number | null;
  unrealized: number | null;
}
export interface Portfolio {
  cash: number;
  pending_cash: number;
  receivables: number;
  holdings: Holding[];
  nav: number | null;
  realized: number;
  warnings: string[];
}
export interface PortfolioInput {
  execution?: 'close' | 'open';
  ledger: LedgerEntry[];
  bars: MarketBar[];
  actions: MarketAction[];
  calendar: MarketSession[];
  rules: MarketRules;
  as_of: string;
}
export interface BacktestInput {
  signal_bars?: MarketBar[];
  symbol: string;
  bars: MarketBar[];
  actions: MarketAction[];
  financials: MarketFinancial[];
  calendar: MarketSession[];
  rules: MarketRules;
  start: string;
  end: string;
  initial_cash: number;
  fast: number;
  slow: number;
  price_mode: 'raw' | 'adjusted';
  as_of: string;
}
export interface BacktestResult {
  id: string;
  engine_version: string;
  input: BacktestInput;
  trades: LedgerEntry[];
  equity: { date: string; nav: number | null }[];
  final_nav: number | null;
  total_return: number | null;
  max_drawdown: number | null;
  warnings: string[];
}
export type MarketCommand = { kind: string; [key: string]: unknown };
