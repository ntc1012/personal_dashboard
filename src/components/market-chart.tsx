'use client';
import { useId, useMemo, useState } from 'react';
import { technicalSeries } from '@/lib/market/indicators';
import type { MarketBar } from '@/lib/market/types';
import type { MarketState } from '@/lib/market/commands';

export const marketTime = (value: string) =>
  new Date(value).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
export function marketFreshness(bar: MarketBar, readiness?: MarketState['readiness']) {
  const expected = readiness?.expected_sessions[bar.symbol];
  if (!expected) return `Chưa xác nhận lịch phiên${readiness ? ` đến ${readiness.through}` : ''}`;
  if (bar.date === expected) return `Đủ nến phiên ${expected} theo lịch đã khai báo`;
  if (bar.date < expected) return `Thiếu nến phiên hoàn tất ${expected}`;
  return `Nến sau phiên hoàn tất ${expected} · chưa đối chiếu`;
}

export function marketChartBars(bars: MarketBar[], range: string): MarketBar[] {
  const sorted = [...bars].sort(
    (a, b) => a.date.localeCompare(b.date) || a.as_of.localeCompare(b.as_of),
  );
  const daily = [...new Map(sorted.map((b) => [b.date, b])).values()];
  if (range === 'D') return daily;
  const groups = new Map<string, MarketBar>();
  for (const bar of daily) {
    const date = new Date(bar.date + 'T00:00:00Z');
    if (range === 'W') date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    const key = range === 'M' ? bar.date.slice(0, 7) : date.toISOString().slice(0, 10);
    const previous = groups.get(key);
    groups.set(
      key,
      previous
        ? {
            ...bar,
            open: previous.open,
            high: Math.max(previous.high, bar.high),
            low: Math.min(previous.low, bar.low),
            volume: previous.volume + bar.volume,
          }
        : { ...bar },
    );
  }
  return [...groups.values()];
}

export default function MarketChart({
  bars,
  compact = false,
  range = 'D',
  readiness,
}: {
  bars: MarketBar[];
  compact?: boolean;
  range?: string;
  readiness?: MarketState['readiness'];
}) {
  const title = useId();
  const [options, setOptions] = useState({ ma: true, bollinger: false, rsi: false, macd: false });
  const all = useMemo(() => marketChartBars(bars, range), [bars, range]);
  const indicators = useMemo(() => technicalSeries(all), [all]);
  const start = Math.max(0, all.length - (compact ? 24 : 90));
  const data = all.slice(start);
  if (!data.length)
    return (
      <p className="market-empty">
        Chưa có nến ở loại giá này. Nhập CSV hoặc đồng bộ nguồn đã cấu hình.
      </p>
    );
  const width = 900,
    height = compact ? 170 : 360,
    left = 68,
    right = 20,
    top = 20,
    bottom = compact ? 135 : 270;
  const lows = data.map((b) => b.low),
    highs = data.map((b) => b.high);
  if (!compact && options.bollinger) {
    lows.push(...indicators.lower.slice(start).filter((v): v is number => v !== null));
    highs.push(...indicators.upper.slice(start).filter((v): v is number => v !== null));
  }
  const min = Math.min(...lows),
    max = Math.max(...highs),
    span = max - min || 1;
  const x = (i: number) => left + ((i + 0.5) * (width - left - right)) / data.length;
  const y = (v: number) => bottom - ((v - min) / span) * (bottom - top);
  const volumeMax = Math.max(...data.map((b) => b.volume), 1);
  function line(series: (number | null)[], yy: (value: number) => number) {
    let drawing = false;
    return series
      .slice(start)
      .map((v, i) => {
        if (v === null) {
          drawing = false;
          return '';
        }
        const command = drawing ? 'L' : 'M';
        drawing = true;
        return `${command}${x(i).toFixed(1)},${yy(v).toFixed(1)}`;
      })
      .join(' ');
  }
  const last = data[data.length - 1];
  return (
    <div className={compact ? 'market-chart market-chart-compact' : 'market-chart'}>
      {!compact && (
        <fieldset className="market-inline market-indicators">
          <legend>Chỉ báo</legend>
          {(['ma', 'bollinger', 'rsi', 'macd'] as const).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={options[key]}
                onChange={(e) => setOptions({ ...options, [key]: e.target.checked })}
              />
              {
                {
                  ma: 'MA20',
                  bollinger: 'Bollinger (20, 2)',
                  rsi: 'RSI14',
                  macd: 'MACD (12, 26, 9)',
                }[key]
              }
            </label>
          ))}
        </fieldset>
      )}
      <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={title}>
        <title
          id={title}
        >{`${last.symbol}: ${data.length} nến ${range}, từ ${data[0].date} đến ${last.date}; đóng cửa ${last.close.toLocaleString('vi-VN')} ${last.unit === 'points' ? 'điểm' : 'đồng'}. Bảng giá đầy đủ ở bên dưới.`}</title>
        {[0, 0.5, 1].map((t) => (
          <g key={t}>
            <line
              x1={left}
              x2={width - right}
              y1={y(min + t * span)}
              y2={y(min + t * span)}
              className="market-chart-grid"
            />
            <text x={left - 10} y={y(min + t * span) + 4} textAnchor="end">
              {(min + t * span).toLocaleString('vi-VN', {
                maximumFractionDigits: last.unit === 'points' ? 2 : 0,
              })}
            </text>
          </g>
        ))}
        {data.map((b, i) => (
          <g key={b.date} className={b.close >= b.open ? 'market-up' : 'market-down'}>
            <line x1={x(i)} x2={x(i)} y1={y(b.high)} y2={y(b.low)} stroke="currentColor" />
            <rect
              x={x(i) - Math.max(1, ((width - left - right) / data.length) * 0.3)}
              y={Math.min(y(b.open), y(b.close))}
              width={Math.max(2, ((width - left - right) / data.length) * 0.6)}
              height={Math.max(1.5, Math.abs(y(b.close) - y(b.open)))}
              fill="currentColor"
            />
            <rect
              x={x(i) - 2}
              y={height - 24 - (b.volume / volumeMax) * (compact ? 15 : 45)}
              width={4}
              height={(b.volume / volumeMax) * (compact ? 15 : 45)}
              fill="currentColor"
              opacity=".55"
            />
          </g>
        ))}
        {!compact && options.ma && <path d={line(indicators.sma, y)} className="market-line-ma" />}
        {!compact && options.bollinger && (
          <>
            {[indicators.upper, indicators.lower].map((s, i) => (
              <path key={i} d={line(s, y)} className="market-line-band" />
            ))}
          </>
        )}
        <text x={left} y={height - 4}>
          {data[0].date}
        </text>
        <text x={width - right} textAnchor="end" y={height - 4}>
          {last.date}
        </text>
      </svg>
      {!compact && (
        <>
          {options.rsi && (
            <div className="market-subchart">
              <span>RSI14 · {indicators.rsi.at(-1)?.toFixed(1) ?? 'Chưa đủ phiên'}</span>
              <svg viewBox="0 0 900 90" role="img" aria-label="RSI14, thang 0 đến 100">
                <line x1={left} x2={880} y1={27} y2={27} className="market-chart-grid" />
                <line x1={left} x2={880} y1={63} y2={63} className="market-chart-grid" />
                <path d={line(indicators.rsi, (v) => 90 - v * 0.9)} className="market-line-ma" />
              </svg>
            </div>
          )}
          {options.macd && (
            <div className="market-subchart">
              <span>MACD / tín hiệu · {indicators.macd.at(-1)?.toFixed(1) ?? 'Chưa đủ phiên'}</span>
              <svg viewBox="0 0 900 90" role="img" aria-label="MACD và đường tín hiệu">
                {(() => {
                  const bound = Math.max(
                    1,
                    ...indicators.macd.slice(start).map((v) => Math.abs(v ?? 0)),
                    ...indicators.signal.slice(start).map((v) => Math.abs(v ?? 0)),
                  );
                  const scale = (v: number) => 45 - (v / bound) * 40;
                  return (
                    <>
                      <line x1={left} x2={880} y1={45} y2={45} className="market-chart-grid" />
                      <path d={line(indicators.macd, scale)} className="market-line-ma" />
                      <path d={line(indicators.signal, scale)} className="market-line-band" />
                    </>
                  );
                })()}
              </svg>
            </div>
          )}
          <p className="market-caption">
            {last.source} · phiên {last.date} ·{' '}
            {last.price_mode === 'raw'
              ? 'Giá thô'
              : last.price_mode === 'adjusted'
                ? 'Giá điều chỉnh'
                : 'Giá chưa xác minh'}{' '}
            · bản {last.version} · lấy {marketTime(last.fetched_at)} (UTC+7) ·{' '}
            {marketFreshness(last, readiness)}
          </p>
          <details>
            <summary>Bảng OHLC và khối lượng ({all.length} phiên)</summary>
            <div className="market-table-wrap">
              <table>
                <caption>
                  Dữ liệu nến {range} · {last.unit === 'points' ? 'điểm' : 'VND'}
                </caption>
                <thead>
                  <tr>
                    {['Phiên', 'Mở', 'Cao', 'Thấp', 'Đóng', 'Khối lượng'].map((v) => (
                      <th key={v}>{v}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {all
                    .slice()
                    .reverse()
                    .map((b) => (
                      <tr key={b.date}>
                        <td>{b.date}</td>
                        {[b.open, b.high, b.low, b.close, b.volume].map((v, i) => (
                          <td key={i}>{v.toLocaleString('vi-VN')}</td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
