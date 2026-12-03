import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import MarketChart, {
  marketChartBars,
  marketFreshness,
  marketTime,
} from '../../src/components/market-chart';
import MarketPortfolio from '../../src/components/market-portfolio';
import MarketJournalView from '../../src/components/market-journal';
import { emptyMarketSnapshot } from '../../src/lib/market/demo';
import type { MarketBar } from '../../src/lib/market/types';

function bar(date: string, values: Partial<MarketBar> = {}): MarketBar {
  return {
    symbol: 'TEST',
    date,
    open: 100,
    high: 120,
    low: 90,
    close: 110,
    volume: 1000,
    source: 'CSV user',
    price_mode: 'raw',
    version: '1',
    as_of: date + 'T16:00:00+07:00',
    fetched_at: date + 'T16:00:00+07:00',
    ...values,
  };
}
test('chart weekly candles preserve actual open/high/low/close and summed volume', () => {
  const candles = marketChartBars(
    [
      bar('2026-11-03', { open: 105, high: 140, low: 95, close: 135, volume: 2000 }),
      bar('2026-11-02'),
    ],
    'W',
  );
  assert.equal(candles.length, 1);
  assert.deepEqual(
    [candles[0].open, candles[0].high, candles[0].low, candles[0].close, candles[0].volume],
    [100, 140, 90, 135, 3000],
  );
  assert.equal(candles[0].date, '2026-11-03');
});
test('chart uses latest correction and groups month independently of week', () => {
  const candles = marketChartBars(
    [
      bar('2026-10-30'),
      bar('2026-11-02'),
      bar('2026-11-02', { close: 115, as_of: '2026-11-03T00:00:00Z' }),
    ],
    'M',
  );
  assert.equal(candles.length, 2);
  assert.equal(candles[1].close, 115);
  assert.equal(candles[1].volume, 1000);
});
test('chart renders genuine wick geometry, source attribution and accessible table', () => {
  const html = renderToStaticMarkup(createElement(MarketChart, { bars: [bar('2026-11-02')] }));
  assert.match(html, /role="img"/);
  assert.match(html, /<line x1="474" x2="474" y1="20" y2="270" stroke="currentColor"/);
  assert.match(html, /CSV user/);
  assert.match(html, /<caption>Dữ liệu nến D · VND<\/caption>/);
  assert.match(
    html,
    /<td>2026-11-02<\/td><td>100<\/td><td>120<\/td><td>90<\/td><td>110<\/td><td>1.000<\/td>/,
  );
});
test('chart labels index points and displays no invented candles for missing data', () => {
  const points = renderToStaticMarkup(
    createElement(MarketChart, { bars: [bar('2026-11-02', { unit: 'points' })] }),
  );
  assert.match(points, /điểm/);
  const empty = renderToStaticMarkup(createElement(MarketChart, { bars: [] }));
  assert.match(empty, /Chưa có nến/);
  assert.doesNotMatch(empty, /<svg/);
});
test('freshness distinguishes missing completed session from unknown calendar and timestamps use UTC+7', () => {
  const readiness = {
    ready: false,
    calendar_complete: true,
    missing_symbols: ['TEST'],
    expected_sessions: { TEST: '2026-11-03' },
    through: '2026-11-03',
    detail: 'Thiếu nến',
  };
  assert.match(
    marketFreshness(bar('2026-11-02'), readiness),
    /Thiếu nến phiên hoàn tất 2026-11-03/,
  );
  assert.match(marketFreshness(bar('2026-11-03'), readiness), /Đủ nến phiên 2026-11-03 theo lịch/);
  assert.match(
    marketFreshness(bar('2026-11-03'), {
      ...readiness,
      calendar_complete: false,
      expected_sessions: {},
    }),
    /Chưa xác nhận lịch phiên đến 2026-11-03/,
  );
  assert.match(marketFreshness(bar('2026-11-04'), readiness), /chưa đối chiếu/);
  assert.equal(
    marketTime('2026-11-02T18:30:00Z'),
    new Date('2026-11-02T18:30:00Z').toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
  );
  const html = renderToStaticMarkup(
    createElement(MarketChart, { bars: [bar('2026-11-02')], readiness }),
  );
  assert.match(html, /Thiếu nến phiên hoàn tất 2026-11-03/);
  assert.match(html, /UTC\+7/);
});
test('empty portfolio has zero funded cash, explicit assumptions and independent CSV formats', () => {
  const html = renderToStaticMarkup(
    createElement(MarketPortfolio, {
      state: emptyMarketSnapshot(),
      run: async () => true,
      busy: false,
      importCsv: async () => true,
    }),
  );
  assert.match(html, /Không có vốn mặc định/);
  assert.match(html, /Quy tắc mô phỏng chưa được đối chiếu/);
  for (const value of ['bars', 'symbols', 'calendar', 'financials', 'news', 'actions', 'ledger'])
    assert.match(html, new RegExp(`value="${value}"`));
  assert.match(html, /Xuất dữ liệu riêng JSON/);
  assert.match(html, /Liên kết công ty chứng khoán/);
  assert.match(html, /0 đ/);
});
test('journal exposes thesis risks checklist review and no fabricated history', () => {
  const html = renderToStaticMarkup(
    createElement(MarketJournalView, {
      state: emptyMarketSnapshot(),
      run: async () => true,
      busy: false,
      openSymbol: () => {},
    }),
  );
  assert.match(html, /Giả thuyết/);
  assert.match(html, /Rủi ro/);
  assert.match(html, /Ngày xem lại/);
  assert.match(html, /Nhắc xem lại khi/);
  assert.match(html, /Giá vượt ngưỡng/);
  assert.match(html, /Có công bố mới/);
  assert.match(html, /Kết quả xem lại/);
  assert.match(html, /Nhận xét kết quả/);
  assert.match(html, /Chưa có nhật ký phù hợp/);
});
