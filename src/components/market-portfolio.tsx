'use client';
import { useMemo, useState } from 'react';
import Modal from './modal';
import { marketTime } from './market-chart';
import { bps, effectiveLedger, projectPortfolio } from '@/lib/market/ledger';
import { marketDay, type MarketState, type MarketCommandInput } from '@/lib/market/commands';
import { exportMarketCsv, type CsvKind } from '@/lib/market/csv';
import type { LedgerEntry, MarketBar } from '@/lib/market/types';

export const money = (value: number | null | undefined) =>
  value == null ? 'Chưa đủ dữ liệu' : value.toLocaleString('vi-VN') + ' đ';
export type MarketRunCommand = (input: MarketCommandInput) => Promise<boolean>;
export function downloadMarket(name: string, text: string, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['\uFEFF' + text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export default function MarketPortfolio({
  state,
  run,
  busy,
  importCsv,
  error = '',
}: {
  state: MarketState;
  run: MarketRunCommand;
  busy: boolean;
  importCsv: (kind: CsvKind, text: string) => Promise<boolean>;
  error?: string;
}) {
  const [editor, setEditor] = useState<Partial<LedgerEntry> | null>(null);
  const [format, setFormat] = useState<CsvKind>('bars');
  const [csv, setCsv] = useState('');
  const [fileError, setFileError] = useState('');
  const [day, setDay] = useState(marketDay());
  const csvHeaders: Record<CsvKind, string> = {
    bars: 'symbol,date,open,high,low,close,volume,source,price_mode,version,as_of,fetched_at,unit',
    symbols: 'symbol,name,exchange,industry,type,active',
    calendar: 'date,open,settlement_open,exchange,source',
    financials: 'id,symbol,published_at,period,metrics,source',
    news: 'id,symbol,title,url,published_at,source',
    actions:
      'id,symbol,type,ex_date,record_date,pay_date,cash_per_share,ratio,withholding_bps,source',
    ledger: 'id,date,kind,symbol,quantity,price,fee,tax,note,created_at,supersedes,voids',
  };
  const projection = useMemo(() => {
    try {
      return { value: projectPortfolio({ ...state, as_of: day }), error: '' };
    } catch (error) {
      return {
        value: null,
        error: error instanceof Error ? error.message : 'Không tính được danh mục',
      };
    }
  }, [state, day]);
  const portfolio = projection.value;
  const active = effectiveLedger(state.ledger);
  return (
    <div className="market-stack">
      <section className="market-panel">
        <div className="market-section-head">
          <div>
            <h2>Danh mục mô phỏng</h2>
            <p>
              Vốn do bạn nạp. Mọi giao dịch được ghi theo giá đóng cửa thô, không đặt lệnh thật.
            </p>
          </div>
          <div className="market-inline">
            <button onClick={() => setEditor({ kind: 'deposit' })} disabled={busy}>
              Nạp / rút vốn
            </button>
            <button
              className="market-primary"
              onClick={() => setEditor({ kind: 'buy' })}
              disabled={busy}
            >
              Ghi giao dịch
            </button>
          </div>
        </div>
        <label className="market-date">
          Định giá tại phiên
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
        </label>
        {projection.error && (
          <p role="alert" className="market-warning">
            {projection.error}
          </p>
        )}
        {portfolio && (
          <>
            <dl className="market-balances">
              {[
                ['Tài sản ròng', portfolio.nav],
                ['Tiền khả dụng', portfolio.cash],
                ['Tiền bán chờ về', portfolio.pending_cash],
                ['Quyền phải thu', portfolio.receivables],
                ['Lãi / lỗ đã chốt', portfolio.realized],
              ].map(([label, value]) => (
                <div key={String(label)}>
                  <dt>{label}</dt>
                  <dd>{money(value as number | null)}</dd>
                </div>
              ))}
            </dl>
            {portfolio.warnings.map((text, i) => (
              <p className="market-warning" key={i}>
                {text}
              </p>
            ))}
            <div className="market-table-wrap">
              <table>
                <caption>Cổ phiếu nắm giữ · tách số lượng khả dụng và chờ về</caption>
                <thead>
                  <tr>
                    <th>Mã</th>
                    <th>Tổng</th>
                    <th>Khả dụng</th>
                    <th>Chờ về</th>
                    <th>Giá vốn</th>
                    <th>Thị giá</th>
                    <th>Lãi / lỗ chưa chốt</th>
                  </tr>
                </thead>
                <tbody>
                  {portfolio.holdings.map((h) => (
                    <tr key={h.symbol}>
                      <th>{h.symbol}</th>
                      <td>{h.quantity.toLocaleString('vi-VN')}</td>
                      <td>{h.available.toLocaleString('vi-VN')}</td>
                      <td>{h.pending.toLocaleString('vi-VN')}</td>
                      <td>{money(h.cost)}</td>
                      <td>{money(h.market_value)}</td>
                      <td>{money(h.unrealized)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!portfolio.holdings.length && (
                <p className="market-empty">
                  Chưa nắm giữ cổ phiếu. Nạp vốn rồi ghi một giao dịch mô phỏng.
                </p>
              )}
            </div>
          </>
        )}
        <p className="market-caption">
          Quy tắc {state.rules.version} · T+{state.rules.settlement_sessions} phiên · lô{' '}
          {state.rules.lot_size} · phí {state.rules.fee_bps / 100}% · thuế bán{' '}
          {state.rules.sell_tax_bps / 100}% · {state.rules.source}
        </p>
        {!state.rules.verified_at && (
          <p className="market-warning">
            Quy tắc mô phỏng chưa được đối chiếu với nguồn chính thức. Ngày nghỉ chỉ được tính khi
            có trong lịch phiên.
          </p>
        )}
      </section>
      <section className="market-panel">
        <div className="market-section-head">
          <div>
            <h2>Sổ giao dịch</h2>
            <p>Sửa tạo bút toán thay thế; hoàn tác giữ lại lịch sử.</p>
          </div>
          <button
            disabled={!state.ledger.length}
            onClick={() =>
              downloadMarket(
                'market-ledger.csv',
                exportMarketCsv(state.ledger.map((e) => ({ ...e }))),
              )
            }
          >
            Xuất toàn bộ CSV
          </button>
        </div>
        <div className="market-table-wrap">
          <table>
            <caption>Bút toán đang có hiệu lực</caption>
            <thead>
              <tr>
                <th>Phiên</th>
                <th>Loại / mã</th>
                <th>Số lượng</th>
                <th>Giá / vốn</th>
                <th>Phí / thuế</th>
                <th>Lý do</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {[...active].reverse().map((e) => (
                <tr key={e.id}>
                  <td>{e.date}</td>
                  <td>
                    {{ deposit: 'Nạp', withdrawal: 'Rút', buy: 'Mua', sell: 'Bán' }[e.kind]}{' '}
                    {e.symbol}
                  </td>
                  <td>{e.quantity}</td>
                  <td>{money(e.price)}</td>
                  <td>
                    {money(e.fee)} / {money(e.tax)}
                  </td>
                  <td className="market-prose-cell">{e.note}</td>
                  <td>
                    <div className="market-inline">
                      <button disabled={busy} onClick={() => setEditor(e)}>
                        Sửa
                      </button>
                      <button disabled={busy} onClick={() => void run({ kind: 'undo', id: e.id })}>
                        Hoàn tác
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!active.length && (
            <p className="market-empty">Chưa có bút toán. Không có vốn mặc định.</p>
          )}
        </div>
        <details>
          <summary>Lịch sử bất biến ({state.ledger.length} bút toán)</summary>
          <ul className="market-list">
            {state.ledger.map((e) => (
              <li key={e.id}>
                <strong>
                  {e.date} · {e.kind} {e.symbol}
                </strong>
                <small>
                  {e.id} {e.supersedes ? `· thay ${e.supersedes}` : ''}{' '}
                  {e.voids ? `· hủy ${e.voids}` : ''}
                </small>
              </li>
            ))}
          </ul>
        </details>
      </section>
      <section className="market-panel">
        <div className="market-section-head">
          <h2>Nhập dữ liệu CSV</h2>
          <button
            onClick={() =>
              downloadMarket(`market-${format}-template.csv`, csvHeaders[format] + '\r\n')
            }
          >
            Tải mẫu {format}
          </button>
        </div>
        <p>
          Dữ liệu mới được kiểm tra trước khi ghi. Tối đa{' '}
          {state.demo ? '5 MB' : '800.000 ký tự / 2.000 hàng'}; giữ nguyên cột nguồn, loại giá và
          phiên bản.
        </p>
        <form
          className="market-form"
          onSubmit={(e) => {
            e.preventDefault();
            void importCsv(format, csv).then((ok) => {
              if (ok) setCsv('');
            });
          }}
        >
          <label>
            Loại dữ liệu
            <select value={format} onChange={(e) => setFormat(e.target.value as CsvKind)}>
              {(
                ['bars', 'symbols', 'calendar', 'financials', 'news', 'actions', 'ledger'] as const
              ).map((kind) => (
                <option key={kind} value={kind}>
                  {
                    {
                      bars: 'Nến OHLC',
                      symbols: 'Danh sách mã',
                      calendar: 'Lịch phiên',
                      financials: 'Tài chính',
                      news: 'Tin tức',
                      actions: 'Sự kiện doanh nghiệp',
                      ledger: 'Sổ giao dịch',
                    }[kind]
                  }
                </option>
              ))}
            </select>
          </label>
          <label>
            Chọn tệp CSV
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setFileError('');
                if (file) {
                  if (file.size > 5000000) {
                    setFileError('Tệp vượt 5 MB.');
                    return;
                  }
                  void file
                    .text()
                    .then(setCsv)
                    .catch(() => setFileError('Không đọc được tệp.'));
                }
              }}
            />
          </label>
          <label className="market-full">
            Hoặc dán nội dung
            <textarea
              rows={6}
              value={csv}
              onChange={(e) => setCsv(e.target.value)}
              placeholder={csvHeaders[format]}
              required
            />
          </label>
          {fileError && <p role="alert">{fileError}</p>}
          <button className="market-primary" disabled={busy || !csv.trim()} type="submit">
            Kiểm tra và nhập
          </button>
        </form>
        <details>
          <summary>Các cột bắt buộc</summary>
          <p className="market-code">{csvHeaders[format]}</p>
          <p>
            Tiền và giá tính bằng VND nguyên. Ngày dùng YYYY-MM-DD; thời điểm dùng ISO. Giá trị
            boolean: true / false. metrics là JSON. Tệp mẫu chỉ gồm tiêu đề, không có dữ liệu giả.
          </p>
        </details>
      </section>
      <section className="market-panel">
        <div className="market-section-head">
          <h2>Nguồn, quy tắc và bản sao</h2>
          <button
            onClick={() =>
              downloadMarket(
                'market-private-backup.json',
                JSON.stringify(
                  {
                    exported_at: new Date().toISOString(),
                    revision: state.revision,
                    ledger: state.ledger,
                    journal: state.journal,
                    alerts: state.alerts,
                    notes: state.notes || [],
                    rules: state.rules,
                    backtests: state.backtests,
                    watchlist: state.watchlist,
                    audit: state.audit || [],
                  },
                  null,
                  2,
                ),
                'application/json',
              )
            }
          >
            Xuất dữ liệu riêng JSON
          </button>
        </div>
        <p>
          {state.demo
            ? 'Demo tổng hợp, không kết nối nguồn ngoài.'
            : state.source_status || 'Chưa có thông tin cấu hình nguồn.'}
        </p>
        <p className="market-caption">
          Nguồn và khóa truy cập được cấu hình ở máy chủ. Giao diện không nhận hoặc đọc khóa. DNSE
          cần quyền truy cập do bạn đăng ký; loại giá chưa xác minh không dùng khớp lệnh. CSV là
          đường nhập độc lập.
        </p>
        <details>
          <summary>Quy tắc mô phỏng</summary>
          <MarketRulesEditor state={state} run={run} busy={busy} />
        </details>
        <details>
          <summary>Nhật ký thao tác ({state.audit?.length || 0})</summary>
          {state.audit?.length ? (
            <ul className="market-list">
              {state.audit.map((a) => (
                <li key={a.id}>
                  <div>
                    <strong>{marketTime(a.created_at)} (UTC+7)</strong>
                    <small>{a.id}</small>
                    <pre className="market-code">{JSON.stringify(a.operations, null, 2)}</pre>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="market-empty">Chưa có nhật ký thao tác được tải.</p>
          )}
        </details>
      </section>
      {editor && (
        <LedgerEditor
          state={state}
          initial={editor}
          busy={busy}
          run={run}
          error={error}
          close={() => setEditor(null)}
        />
      )}
    </div>
  );
}

function MarketRulesEditor({
  state,
  run,
  busy,
}: {
  state: MarketState;
  run: MarketRunCommand;
  busy: boolean;
}) {
  const [rules, setRules] = useState(state.rules);
  return (
    <form
      className="market-form"
      onSubmit={(e) => {
        e.preventDefault();
        void run({
          kind: 'rules',
          rules: { ...rules, verified_at: null, version: `user-${Date.now()}` },
        });
      }}
    >
      {(
        [
          ['settlement_sessions', 'Phiên chờ thanh toán'],
          ['fee_bps', 'Phí (basis point; 100 = 1%)'],
          ['sell_tax_bps', 'Thuế bán (basis point)'],
          ['lot_size', 'Lô giao dịch'],
          ['tick_size', 'Bước giá (VND)'],
          ['max_participation_bps', 'Tỷ lệ khối lượng tối đa (basis point)'],
          ['slippage_bps', 'Trượt giá (basis point)'],
        ] as const
      ).map(([key, label]) => (
        <label key={key}>
          {label}
          <input
            type="number"
            min={key === 'lot_size' || key === 'tick_size' ? 1 : 0}
            step={1}
            value={rules[key] ?? ''}
            onChange={(e) =>
              setRules({
                ...rules,
                [key]: e.target.value === '' ? undefined : Number(e.target.value),
              })
            }
            required={['settlement_sessions', 'fee_bps', 'sell_tax_bps', 'lot_size'].includes(key)}
          />
        </label>
      ))}
      <label className="market-full">
        Nguồn / ghi chú giả định
        <input
          value={rules.source}
          onChange={(e) => setRules({ ...rules, source: e.target.value })}
          maxLength={1000}
          required
        />
      </label>
      <p className="market-caption market-full">
        Quy tắc tự sửa luôn được đánh dấu chưa xác minh. Áp dụng lại cho danh mục hiện tại; snapshot
        backtest cũ giữ nguyên.
      </p>
      <label className="market-full">
        Liên kết công ty chứng khoán (tùy chọn, HTTPS)
        <input
          type="url"
          value={rules.broker_url_template || ''}
          onChange={(e) => setRules({ ...rules, broker_url_template: e.target.value || undefined })}
          placeholder="https://…/{symbol}"
          maxLength={2000}
        />
        <small>
          Bạn tự chọn liên kết. Có thể dùng {'{symbol}'} để điền mã. Ứng dụng chỉ mở trang, không
          gửi lệnh giao dịch.
        </small>
      </label>
      <button className="market-primary" disabled={busy}>
        Lưu quy tắc mô phỏng
      </button>
    </form>
  );
}

function LedgerEditor({
  state,
  initial,
  busy,
  run,
  close,
  error,
}: {
  state: MarketState;
  initial: Partial<LedgerEntry>;
  busy: boolean;
  run: MarketRunCommand;
  close: () => void;
  error: string;
}) {
  const [entryId] = useState(() => crypto.randomUUID());
  const [createdAt] = useState(() => new Date().toISOString());
  const [kind, setKind] = useState<LedgerEntry['kind']>(initial.kind ?? 'buy');
  const [symbol, setSymbol] = useState(
    initial.symbol ||
      state.watchlist[0]?.symbol ||
      state.symbols.find((s) => s.type === 'stock')?.symbol ||
      '',
  );
  const [date, setDate] = useState(initial.date || marketDay());
  const [quantity, setQuantity] = useState(initial.quantity ?? state.rules.lot_size);
  const [amount, setAmount] = useState(initial.price ?? 0);
  const [note, setNote] = useState(initial.note || '');
  const cash = kind === 'deposit' || kind === 'withdrawal';
  const bars = state.bars
    .filter((b) => b.symbol === symbol && b.date === date && b.price_mode === 'raw')
    .sort((a, b) => b.as_of.localeCompare(a.as_of));
  const bar: MarketBar | undefined = bars[0];
  const price = cash ? amount : (bar?.close ?? 0);
  const gross =
    Number.isSafeInteger(quantity) && Number.isSafeInteger(price)
      ? BigInt(Math.max(0, quantity)) * BigInt(Math.max(0, price))
      : 0n;
  const fee = cash ? 0 : Number(bps(gross, state.rules.fee_bps)),
    tax = kind === 'sell' ? Number(bps(gross, state.rules.sell_tax_bps)) : 0;
  return (
    <Modal
      title={
        initial.id
          ? 'Thay thế bút toán'
          : cash
            ? 'Điều chỉnh vốn mô phỏng'
            : 'Ghi giao dịch mô phỏng'
      }
      onClose={close}
    >
      <form
        className="market-form"
        onSubmit={(e) => {
          e.preventDefault();
          const entry: LedgerEntry = {
            id: entryId,
            created_at: createdAt,
            date,
            kind,
            symbol: cash ? '' : symbol,
            quantity: cash ? 1 : quantity,
            price,
            fee,
            tax,
            note,
            ...(initial.id ? { supersedes: initial.id } : {}),
          };
          void run({ kind: 'ledger', entry }).then((ok) => {
            if (ok) close();
          });
        }}
      >
        <label>
          Loại
          <select value={kind} onChange={(e) => setKind(e.target.value as LedgerEntry['kind'])}>
            {(['deposit', 'withdrawal', 'buy', 'sell'] as const).map((k) => (
              <option key={k} value={k}>
                {
                  {
                    deposit: 'Nạp vốn',
                    withdrawal: 'Rút vốn',
                    buy: 'Mua mô phỏng',
                    sell: 'Bán mô phỏng',
                  }[k]
                }
              </option>
            ))}
          </select>
        </label>
        <label>
          Phiên
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </label>
        {cash ? (
          <label className="market-full">
            Số tiền (VND)
            <input
              autoFocus
              type="number"
              min="1"
              step="1"
              max="1000000000000"
              value={amount || ''}
              onChange={(e) => setAmount(Number(e.target.value))}
              required
            />
          </label>
        ) : (
          <>
            <label>
              Mã
              <select value={symbol} onChange={(e) => setSymbol(e.target.value)} required>
                <option value="">Chọn mã</option>
                {state.symbols
                  .filter((s) => s.type === 'stock')
                  .map((s) => (
                    <option value={s.symbol} key={s.symbol}>
                      {s.symbol}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Số lượng
              <input
                type="number"
                min={1}
                step={1}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                required
              />
            </label>
            <p className="market-full">
              Giá khớp: <strong>{money(bar?.close)}</strong> · Phí {money(fee)} · Thuế {money(tax)}
              <br />
              Giá trị {money(Number(gross))}. Cổ phiếu / tiền bán chờ T+
              {state.rules.settlement_sessions} phiên.
              <br />
              <span className="market-caption">
                {bar
                  ? `${bar.source} · ${bar.version} · ${marketTime(bar.as_of)} (UTC+7)`
                  : 'Chưa có giá thô ở phiên này'}{' '}
                · sử dụng bản thô mới nhất của phiên.
              </span>
            </p>
          </>
        )}
        <label className="market-full">
          {cash ? 'Ghi chú' : 'Lý do giao dịch (bắt buộc)'}
          <textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            required={!cash}
            maxLength={10000}
          />
        </label>
        {!cash && !bar && (
          <p className="market-warning market-full">
            Cần nến thô và lịch mở cửa rõ ràng của phiên này. Giá điều chỉnh không dùng để khớp.
          </p>
        )}
        {error && (
          <p className="market-warning market-full" role="alert">
            {error}
          </p>
        )}
        <div className="market-inline market-full">
          <button type="button" onClick={close}>
            Hủy
          </button>
          <button className="market-primary" type="submit" disabled={busy || (!cash && !bar)}>
            {busy ? 'Đang ghi…' : 'Ghi sổ mô phỏng'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
