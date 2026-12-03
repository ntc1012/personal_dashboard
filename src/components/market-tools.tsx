'use client';
import { useState } from 'react';
import { marketTime } from './market-chart';
import type { MarketState } from '@/lib/market/commands';
import type { MarketAlert } from '@/lib/market/types';
import { downloadMarket, money, type MarketRunCommand } from './market-portfolio';

const alertLabels = {
  above: 'Giá vượt ngưỡng',
  below: 'Giá xuống ngưỡng',
  volume: 'Khối lượng / phiên trước (%)',
  disclosure: 'Tin công bố mới',
};
export function MarketAlerts({
  state,
  run,
  busy,
}: {
  state: MarketState;
  run: MarketRunCommand;
  busy: boolean;
}) {
  const [symbol, setSymbol] = useState(state.watchlist[0]?.symbol || '');
  const [kind, setKind] = useState<MarketAlert['kind']>('above');
  const [threshold, setThreshold] = useState(1);
  return (
    <section className="market-panel">
      <div className="market-section-head">
        <h2>Cần xem</h2>
        <span className="market-caption">Đánh giá sau khi đồng bộ cuối ngày</span>
      </div>
      {!state.notices.some((n) => !n.read) && (
        <p className="market-empty">Không có thông báo chưa xem.</p>
      )}
      <ul className="market-list">
        {state.notices
          .filter((n) => !n.read)
          .map((n) => (
            <li key={n.id}>
              <span>
                {n.message}
                <small>{marketTime(n.created_at)} (UTC+7)</small>
              </span>
              <button
                disabled={busy || (state.demo && n.id === 'demo-only')}
                onClick={() => void run({ kind: 'notice', id: n.id })}
              >
                Đã xem
              </button>
            </li>
          ))}
      </ul>
      <details>
        <summary>Quản lý cảnh báo ({state.alerts.length})</summary>
        <form
          className="market-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run({
              kind: 'alert',
              entry: {
                id: crypto.randomUUID(),
                symbol,
                kind,
                threshold: kind === 'disclosure' ? 1 : threshold,
                enabled: true,
              },
            });
          }}
        >
          <label>
            Mã
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              pattern="[A-Z0-9]{2,12}"
              maxLength={12}
              list="market-symbols"
              required
            />
          </label>
          <label>
            Điều kiện
            <select value={kind} onChange={(e) => setKind(e.target.value as MarketAlert['kind'])}>
              {Object.entries(alertLabels).map(([key, label]) => (
                <option value={key} key={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {kind !== 'disclosure' && (
            <label>
              Ngưỡng {kind === 'volume' ? '(%)' : '(VND)'}
              <input
                type="number"
                min={1}
                step={1}
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                required
              />
            </label>
          )}
          <button type="submit" disabled={busy} className="market-primary">
            Thêm cảnh báo
          </button>
        </form>
        <ul className="market-list">
          {state.alerts.map((a) => (
            <li key={a.id}>
              <label>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={a.enabled}
                  onChange={(e) =>
                    void run({ kind: 'alert', entry: { ...a, enabled: e.target.checked } })
                  }
                />
                {a.symbol} · {alertLabels[a.kind]}{' '}
                {a.kind !== 'disclosure' ? a.threshold.toLocaleString('vi-VN') : ''}
              </label>
              <button
                disabled={busy}
                onClick={() => void run({ kind: 'delete', entity: 'alert', id: a.id })}
              >
                Lưu trữ
              </button>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
export function MarketBacktest({
  state,
  run,
  busy,
  defaultSymbol,
}: {
  state: MarketState;
  run: MarketRunCommand;
  busy: boolean;
  defaultSymbol: string;
}) {
  const [symbol, setSymbol] = useState(defaultSymbol || state.watchlist[0]?.symbol || '');
  const [start, setStart] = useState(state.bars.map((b) => b.date).sort()[0] || '');
  const [end, setEnd] = useState(
    state.bars
      .map((b) => b.date)
      .sort()
      .at(-1) || '',
  );
  const [cash, setCash] = useState(100000000);
  const [fast, setFast] = useState(10),
    [slow, setSlow] = useState(20);
  const [mode, setMode] = useState<'raw' | 'adjusted'>('raw');
  return (
    <section className="market-panel">
      <details>
        <summary>Backtest SMA · {state.backtests.length} snapshot</summary>
        <p>
          Tín hiệu giao cắt SMA tại đóng cửa; khớp mở cửa phiên sau. Kết quả mô phỏng không dự báo
          hiệu suất tương lai.
        </p>
        <form
          className="market-form"
          onSubmit={(e) => {
            e.preventDefault();
            void run({
              kind: 'backtest',
              symbol,
              start,
              end,
              initial_cash: cash,
              fast,
              slow,
              price_mode: mode,
            });
          }}
        >
          <label>
            Mã
            <input
              value={symbol}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              list="market-symbols"
              pattern="[A-Z0-9]{2,12}"
              required
            />
          </label>
          <label>
            Vốn ban đầu (VND)
            <input
              type="number"
              value={cash}
              onChange={(e) => setCash(Number(e.target.value))}
              min={1}
              max={1000000000000}
              step={1}
              required
            />
          </label>
          <label>
            Từ phiên
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} required />
          </label>
          <label>
            Đến phiên
            <input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              min={start}
              required
            />
          </label>
          <label>
            SMA nhanh
            <input
              type="number"
              value={fast}
              onChange={(e) => setFast(Number(e.target.value))}
              min={1}
              max={200}
              required
            />
          </label>
          <label>
            SMA chậm
            <input
              type="number"
              value={slow}
              onChange={(e) => setSlow(Number(e.target.value))}
              min={fast + 1}
              max={300}
              required
            />
          </label>
          <label>
            Chế độ giá
            <select value={mode} onChange={(e) => setMode(e.target.value as 'raw' | 'adjusted')}>
              <option value="raw">Giá thô + sự kiện</option>
              <option value="adjusted">Giá điều chỉnh, không áp lại sự kiện</option>
            </select>
          </label>
          <div>
            <button className="market-primary" disabled={busy} type="submit">
              Chạy và đóng băng đầu vào
            </button>
          </div>
        </form>
        <p className="market-caption">
          Mỗi snapshot lưu nến, lịch, sự kiện, tài chính, quy tắc và phiên bản engine. Tài chính chỉ
          dùng sau ngày công bố.
        </p>
        {!state.backtests.length && <p className="market-empty">Chưa có kết quả backtest.</p>}
        {[...state.backtests].reverse().map((result) => (
          <article className="market-backtest-result" key={result.id}>
            <h3>
              {result.input.symbol} · SMA {result.input.fast}/{result.input.slow}
            </h3>
            <p>
              {result.input.start} → {result.input.end} · {result.input.price_mode} ·{' '}
              {result.engine_version} · {result.input.rules.version}
            </p>
            <dl className="market-balances">
              <div>
                <dt>NAV cuối</dt>
                <dd>{money(result.final_nav)}</dd>
              </div>
              <div>
                <dt>Lợi nhuận</dt>
                <dd>
                  {result.total_return == null
                    ? 'Thiếu dữ liệu'
                    : (result.total_return * 100).toFixed(2) + '%'}
                </dd>
              </div>
              <div>
                <dt>Sụt giảm tối đa</dt>
                <dd>
                  {result.max_drawdown == null
                    ? 'Thiếu dữ liệu'
                    : (result.max_drawdown * 100).toFixed(2) + '%'}
                </dd>
              </div>
              <div>
                <dt>Giao dịch</dt>
                <dd>{result.trades.length}</dd>
              </div>
            </dl>
            {result.warnings.map((w, i) => (
              <p className="market-warning" key={i}>
                {w}
              </p>
            ))}
            <div className="market-inline">
              <button disabled={busy} onClick={() => void run({ kind: 'replay', id: result.id })}>
                Phát lại snapshot
              </button>
              <button
                onClick={() =>
                  downloadMarket(
                    `market-backtest-${result.id}.json`,
                    JSON.stringify(result, null, 2),
                    'application/json',
                  )
                }
              >
                Tải snapshot JSON
              </button>
            </div>
            <details>
              <summary>Đường vốn và giao dịch</summary>
              <div className="market-table-wrap">
                <table>
                  <caption>Đường vốn đã đóng băng</caption>
                  <thead>
                    <tr>
                      <th>Phiên</th>
                      <th>NAV</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.equity.map((row) => (
                      <tr key={row.date}>
                        <td>{row.date}</td>
                        <td>{money(row.nav)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <table>
                  <caption>Giao dịch mô phỏng</caption>
                  <thead>
                    <tr>
                      <th>Phiên</th>
                      <th>Loại</th>
                      <th>Số lượng</th>
                      <th>Giá</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.trades.map((t) => (
                      <tr key={t.id}>
                        <td>{t.date}</td>
                        <td>{t.kind}</td>
                        <td>{t.quantity}</td>
                        <td>{money(t.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          </article>
        ))}
      </details>
    </section>
  );
}
