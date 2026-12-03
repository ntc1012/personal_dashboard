import type { MarketSnapshot, MarketRules } from './types';
export const DEFAULT_MARKET_RULES: MarketRules = {
  version: 'simulation-1',
  verified_at: null,
  settlement_sessions: 2,
  fee_bps: 15,
  sell_tax_bps: 10,
  lot_size: 100,
  source: 'Simulation assumptions; verify exchange and broker rules before interpretation',
};
export function emptyMarketSnapshot(error: string | null = null): MarketSnapshot {
  return {
    configured: false,
    error,
    symbols: [],
    bars: [],
    actions: [],
    financials: [],
    news: [],
    calendar: [],
    watchlist: [],
    ledger: [],
    journal: [],
    alerts: [],
    notices: [],
    runs: [],
    backtests: [],
    rules: { ...DEFAULT_MARKET_RULES },
  };
}
export function demoMarketSnapshot(now = new Date().toISOString()): MarketSnapshot {
  const result = emptyMarketSnapshot();
  result.configured = true;
  result.demo = true;
  result.symbols = [
    {
      symbol: 'DEMO',
      name: 'Công ty mô phỏng — không phải dữ liệu thật',
      exchange: 'HOSE',
      industry: 'Mô phỏng',
      type: 'stock',
      active: true,
    },
  ];
  let index = 0;
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(now));
  const start = Date.parse(today + 'T00:00:00Z');
  for (let day = -70; day <= 14; day++) {
    const date = new Date(start + day * 86400000);
    const d = date.toISOString().slice(0, 10);
    const open = date.getUTCDay() !== 0 && date.getUTCDay() !== 6;
    result.calendar.push({ date: d, open, source: 'DEMO calendar; excludes weekends only' });
    if (open && d <= today) {
      const close = 20000 + index * 100 + Math.round(Math.sin(index / 3) * 800);
      result.bars.push({
        symbol: 'DEMO',
        date: d,
        open: close - 100,
        high: close + 200,
        low: close - 200,
        close,
        volume: 100000 + index * 1000,
        source: 'DEMO synthetic data',
        price_mode: 'raw',
        version: 'demo-1',
        as_of: d === today ? now : d + 'T16:00:00+07:00',
        fetched_at: now,
      });
      index++;
    }
  }
  result.watchlist = [{ symbol: 'DEMO' }];
  result.notices = [
    {
      id: 'demo-only',
      message: 'Dữ liệu mô phỏng. Không phải giá thị trường hoặc khuyến nghị đầu tư.',
      created_at: now,
      read: false,
      kind: 'demo',
    },
  ];
  return result;
}
