'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createBrowserClient } from '@supabase/ssr';
import { RefreshCw, Search, ExternalLink, Plus, X } from 'lucide-react';
import { loadMarket, marketCommand, importMarketData, syncMarket } from '@/app/market-actions';
import {
  applyMarketCommand,
  evaluateMarketNotices,
  marketDay,
  stableMarketId,
  type MarketCommandInput,
  type MarketState,
  type MarketNote,
} from '@/lib/market/commands';
import { projectPortfolio } from '@/lib/market/ledger';
import { demoMarketSnapshot } from '@/lib/market/demo';
import { parseMarketCsv, type CsvKind } from '@/lib/market/csv';
import type { MarketBar, MarketSymbol } from '@/lib/market/types';
import MarketChart, { marketFreshness, marketTime } from './market-chart';
import { marketReadiness } from '@/lib/market/readiness';
import { brokerLink } from '@/lib/market/links';
import MarketPortfolio, { money, type MarketRunCommand } from './market-portfolio';
import MarketJournalView from './market-journal';
import { MarketAlerts, MarketBacktest } from './market-tools';

type View = 'overview' | 'symbol' | 'portfolio' | 'journal';
type DetailTab = 'chart' | 'financials' | 'news' | 'notes';
const views: Record<View, string> = {
  overview: 'Tổng quan',
  symbol: 'Chi tiết mã',
  portfolio: 'Danh mục',
  journal: 'Nhật ký',
};
function latestBar(state: MarketState, symbol: string) {
  return state.bars
    .filter((b) => b.symbol === symbol && b.date <= marketDay())
    .sort((a, b) => b.date.localeCompare(a.date) || b.as_of.localeCompare(a.as_of))[0];
}
function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'Không hoàn tất được thao tác. Thử tải lại dữ liệu.';
}

export default function MarketDashboard({
  mode,
  ownerId,
  notify,
}: {
  mode: 'cloud' | 'demo';
  ownerId: string;
  notify?: (text: string, error?: boolean) => void;
}) {
  const [state, setState] = useState<MarketState | null>(null);
  const stateRef = useRef<MarketState | null>(null);
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [message, setMessage] = useState('');
  const busyRef = useRef(false),
    requestSequence = useRef(0),
    storageBlocked = useRef(false);
  const commandRequests = useRef(new Map<string, string>());
  const [live, setLive] = useState('');
  const [view, setView] = useState<View>('overview'),
    [symbol, setSymbol] = useState(''),
    [tab, setTab] = useState<DetailTab>('chart'),
    [range, setRange] = useState('D');
  const [locationReady, setLocationReady] = useState(false);
  const key = `jarvis:market:demo:v1:${ownerId}`;
  const update = useCallback(
    (value: MarketState) => {
      const next = mode === 'demo' ? { ...value, readiness: marketReadiness(value) } : value;
      stateRef.current = next;
      setState(next);
    },
    [mode],
  );
  const notifyRef = useRef(notify);
  notifyRef.current = notify;
  const tell = useCallback((text: string, failed = false) => {
    if (failed) setError(text);
    else {
      setError('');
      setMessage(text);
    }
    notifyRef.current?.(text, failed);
  }, []);
  const refresh = useCallback(async () => {
    if (mode === 'demo' || busyRef.current) return;
    const sequence = ++requestSequence.current;
    try {
      const result = await loadMarket();
      if (sequence !== requestSequence.current) return;
      if (!result.ok) {
        setError(result.error);
        return;
      }
      update(result.value);
      setError(result.value.error || '');
    } catch (err) {
      if (sequence === requestSequence.current) setError(errorText(err));
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [mode, update]);
  useEffect(() => {
    setLoading(true);
    stateRef.current = null;
    setState(null);
    setError('');
    setMessage('');
    if (mode === 'demo') {
      try {
        const raw = localStorage.getItem(key);
        const value = raw ? (JSON.parse(raw) as MarketState) : demoMarketSnapshot();
        if (
          !Array.isArray(value.bars) ||
          !Array.isArray(value.ledger) ||
          !value.rules ||
          !value.demo
        )
          throw new Error(
            'Bản demo lưu trên máy không hợp lệ. Xuất bản sao trong bộ nhớ trình duyệt trước khi xóa khóa demo.',
          );
        // Demo notices use the same UUID contract as persisted commands.
        value.notices = value.notices.map((n) => ({
          ...n,
          id: n.id === 'demo-only' ? stableMarketId('demo-only') : n.id,
        }));
        storageBlocked.current = false;
        update(value);
      } catch (err) {
        storageBlocked.current = true;
        setError(errorText(err));
      }
      setLoading(false);
    } else void refresh();
    return () => {
      requestSequence.current++;
    };
  }, [mode, key, refresh, update]);
  useEffect(() => {
    if (mode !== 'demo') return;
    function changed(event: StorageEvent) {
      if (event.key !== key || !event.newValue) return;
      try {
        const value = JSON.parse(event.newValue) as MarketState;
        if (!value.demo || !Array.isArray(value.ledger) || !Array.isArray(value.bars))
          throw new Error('Bản demo từ tab khác không hợp lệ.');
        update(value);
        setMessage('Đã nhận thay đổi demo từ tab khác.');
      } catch (err) {
        setError(errorText(err));
      }
    }
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [key, mode, update]);
  useEffect(() => {
    function readLocation() {
      const params = new URLSearchParams(window.location.search);
      const next = params.get('view') as View;
      setView(next && next in views ? next : 'overview');
      setSymbol(params.get('symbol') || '');
      const nextTab = params.get('tab');
      setTab(
        nextTab && ['chart', 'financials', 'news', 'notes'].includes(nextTab)
          ? (nextTab as DetailTab)
          : 'chart',
      );
      const nextRange = params.get('range');
      setRange(nextRange && ['D', 'W', 'M'].includes(nextRange) ? nextRange : 'D');
      setLocationReady(true);
    }
    readLocation();
    window.addEventListener('popstate', readLocation);
    return () => window.removeEventListener('popstate', readLocation);
  }, []);
  useEffect(() => {
    if (!locationReady) return;
    const url = new URL(window.location.href);
    url.searchParams.set('view', view);
    if (symbol) url.searchParams.set('symbol', symbol);
    else url.searchParams.delete('symbol');
    url.searchParams.set('tab', tab);
    url.searchParams.set('range', range);
    window.history.replaceState(null, '', url);
  }, [view, symbol, tab, range, locationReady]);
  useEffect(() => {
    if (mode !== 'cloud') return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
      publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !publishable) {
      setLive('Chưa cấu hình kết nối dữ liệu.');
      return;
    }
    const db = createBrowserClient(url, publishable);
    let stopped = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof db.channel> | undefined;
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!document.hidden && !busyRef.current) void refresh();
      }, 700);
    };
    function visible() {
      if (!document.hidden) schedule();
    }
    void db.auth
      .getClaims()
      .then(({ data, error: authError }) => {
        if (stopped) return;
        if (authError || data?.claims?.sub !== ownerId) {
          setLive('Phiên đăng nhập không hợp lệ. Đăng nhập lại để nhận cập nhật.');
          return;
        }
        channel = db
          .channel(`market-${ownerId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'market_accounts',
              filter: `user_id=eq.${ownerId}`,
            },
            schedule,
          )
          .on(
            'postgres_changes',
            { event: '*', schema: 'public', table: 'market_sync_runs' },
            schedule,
          )
          .subscribe((status) => {
            if (!stopped)
              setLive(
                status === 'SUBSCRIBED'
                  ? 'Đang nhận thay đổi từ cơ sở dữ liệu'
                  : 'Chưa kết nối Realtime · dùng Tải lại để đối soát',
              );
          });
      })
      .catch(() => {
        if (!stopped) setLive('Không xác minh được phiên đăng nhập. Đăng nhập lại.');
      });
    document.addEventListener('visibilitychange', visible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
      if (channel) void db.removeChannel(channel);
    };
  }, [mode, ownerId, refresh]);
  function persistDemo(value: MarketState) {
    if (storageBlocked.current) throw new Error('Không ghi đè bản demo lỗi.');
    const saved = localStorage.getItem(key);
    if (saved && (JSON.parse(saved).revision || 0) !== (stateRef.current?.revision || 0))
      throw new Error('Bản demo vừa đổi ở tab khác. Tải lại trang trước khi lưu.');
    const notices = evaluateMarketNotices(value);
    const next = {
      ...value,
      revision: (stateRef.current?.revision || 0) + 1,
      notices: [...value.notices, ...notices],
    };
    localStorage.setItem(key, JSON.stringify(next));
    update(next);
  }
  const run: MarketRunCommand = async (input) => {
    if (busyRef.current || !stateRef.current) return false;
    busyRef.current = true;
    requestSequence.current++;
    setBusy(true);
    try {
      if (mode === 'demo') {
        const result = applyMarketCommand(stateRef.current, input);
        if (result.operations.length)
          persistDemo({
            ...result.snapshot,
            audit: [
              {
                id: crypto.randomUUID(),
                created_at: new Date().toISOString(),
                operations: result.operations,
              },
              ...(result.snapshot.audit || []),
            ],
          });
        tell(result.message);
      } else {
        const serialized = JSON.stringify(input);
        const requestId = commandRequests.current.get(serialized) || crypto.randomUUID();
        commandRequests.current.set(serialized, requestId);
        const result = await marketCommand(input, requestId, stateRef.current.revision || 0);
        if (!result.ok) throw new Error(result.error);
        commandRequests.current.delete(serialized);
        update(result.value.snapshot);
        tell(result.value.message);
      }
      return true;
    } catch (err) {
      tell(errorText(err), true);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  async function importCsv(format: CsvKind, text: string) {
    if (busyRef.current || !stateRef.current) return false;
    busyRef.current = true;
    requestSequence.current++;
    setBusy(true);
    try {
      if (mode === 'demo') {
        let next = structuredClone(stateRef.current);
        if (format === 'ledger') {
          for (const entry of parseMarketCsv(text, 'ledger'))
            next = applyMarketCommand(next, { kind: 'ledger', entry }).snapshot;
        } else {
          const rows = parseMarketCsv(text, format);
          const rowKey = (row: unknown) => {
            const value = row as Record<string, unknown>;
            return format === 'bars'
              ? `${value.symbol}:${value.date}:${value.price_mode}:${value.source}`
              : format === 'symbols'
                ? String(value.symbol)
                : format === 'calendar'
                  ? `${value.exchange || ''}:${value.date}`
                  : String(value.id);
          };
          const merged = new Map((next[format] as unknown[]).map((row) => [rowKey(row), row]));
          for (const row of rows) merged.set(rowKey(row), row);
          Object.assign(next, { [format]: [...merged.values()] });
        }
        projectPortfolio({ ...next, as_of: marketDay() });
        next.audit = [
          {
            id: crypto.randomUUID(),
            created_at: new Date().toISOString(),
            operations: { kind: 'csv_import', format },
          },
          ...(next.audit || []),
        ];
        persistDemo(next);
        tell('Đã kiểm tra và nhập CSV vào bản demo riêng trên máy.');
      } else {
        const result = await importMarketData(
          format,
          text,
          stateRef.current.revision || 0,
          crypto.randomUUID(),
        );
        if (!result.ok) throw new Error(result.error);
        update(result.value.snapshot);
        tell(result.value.message);
      }
      return true;
    } catch (err) {
      tell(errorText(err), true);
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  async function synchronize() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      const result = await syncMarket();
      if (!result.ok) throw new Error(result.error);
      tell(result.value);
    } catch (err) {
      tell(errorText(err), true);
    } finally {
      busyRef.current = false;
      setBusy(false);
      await refresh();
    }
  }
  function openSymbol(value: string) {
    setSymbol(value);
    setView('symbol');
    setTab('chart');
  }
  return (
    <div className="market-workspace" aria-busy={busy || loading}>
      <header className="market-heading">
        <div>
          <h1>Thị trường</h1>
          <p>Nghiên cứu cuối ngày. Ghi quyết định. Theo dõi mô phỏng.</p>
        </div>
        <div className="market-inline">
          <span className="market-badge">
            {mode === 'demo' ? 'DEMO · dữ liệu tổng hợp' : 'EOD · dữ liệu đã lưu'}
          </span>
          {mode === 'cloud' && (
            <>
              <button disabled={busy || loading} onClick={() => void refresh()}>
                <RefreshCw size={15} />
                Tải lại
              </button>
              <button
                disabled={busy || loading || !state?.configured}
                onClick={() => void synchronize()}
              >
                Đồng bộ nguồn
              </button>
            </>
          )}
        </div>
      </header>
      <nav className="market-nav" aria-label="Màn hình thị trường">
        {Object.entries(views).map(([key, label]) => (
          <button
            key={key}
            aria-current={view === key ? 'page' : undefined}
            onClick={() => setView(key as View)}
          >
            {label}
          </button>
        ))}
      </nav>
      <div className="market-feedback" aria-live="polite">
        {message && (
          <p role="status">
            {message}
            <button aria-label="Ẩn thông báo" onClick={() => setMessage('')}>
              <X size={14} />
            </button>
          </p>
        )}
        {error && (
          <p className="market-error" role="alert">
            {error}{' '}
            {mode === 'cloud' && (
              <button onClick={() => void refresh()} disabled={busy}>
                Thử tải lại
              </button>
            )}
          </p>
        )}
      </div>
      {loading && (
        <p role="status" className="market-panel market-empty">
          Đang tải dữ liệu thị trường…
        </p>
      )}
      {!loading && !state && !error && <p className="market-empty">Chưa có dữ liệu.</p>}
      {state && (
        <>
          <datalist id="market-symbols">
            {state.symbols.map((s) => (
              <option value={s.symbol} key={s.symbol}>
                {s.name}
              </option>
            ))}
          </datalist>
          {mode === 'demo' && (
            <p className="market-warning">
              Dữ liệu DEMO được tạo để thử chức năng, lưu riêng trên thiết bị này. Không phải giá
              thật hay khuyến nghị đầu tư.
            </p>
          )}
          {state.readiness && (
            <p className="market-warning">
              {state.readiness.detail} Đối chiếu đến {state.readiness.through} (UTC+7).
            </p>
          )}
          {!state.configured && (
            <section className="market-panel market-setup">
              <h2>Thiết lập dữ liệu thị trường</h2>
              <p>
                Chưa có cấu hình hoặc bảng dữ liệu thị trường. Áp dụng migration market và cấu hình
                nguồn ở máy chủ. CSV không cần khóa nguồn, nhưng cần cơ sở dữ liệu đã sẵn sàng.
              </p>
              <button onClick={() => setView('portfolio')}>Mở công cụ nhập CSV</button>
            </section>
          )}
          {view === 'overview' && (
            <MarketOverview state={state} run={run} busy={busy} openSymbol={openSymbol} />
          )}
          {view === 'symbol' && (
            <MarketSymbolDetail
              state={state}
              symbol={symbol || state.watchlist[0]?.symbol || state.symbols[0]?.symbol || ''}
              setSymbol={setSymbol}
              tab={tab}
              setTab={setTab}
              range={range}
              setRange={setRange}
              run={run}
              busy={busy}
            />
          )}
          {view === 'portfolio' && (
            <MarketPortfolio
              state={state}
              run={run}
              busy={busy}
              importCsv={importCsv}
              error={error}
            />
          )}
          {view === 'journal' && (
            <MarketJournalView state={state} run={run} busy={busy} openSymbol={openSymbol} />
          )}
          <footer className="market-footer">
            <span>
              {live ||
                (mode === 'demo'
                  ? 'Bản demo riêng trên thiết bị'
                  : 'Đọc từ cơ sở dữ liệu; không gọi nguồn theo từng tab')}
            </span>
            <span>
              {state.source_status || state.runs[0]?.status || 'Chưa có lần đồng bộ'} · phiên bản{' '}
              {state.revision || 0}
            </span>
          </footer>
          {!!state.runs.length && (
            <details className="market-sync-log">
              <summary>Lịch sử đồng bộ</summary>
              <ul className="market-list">
                {state.runs.slice(0, 10).map((r) => (
                  <li key={r.id}>
                    <span>
                      {marketTime(r.started_at)} (UTC+7) · {r.status}
                      <small>
                        {r.error ||
                          (r.finished_at
                            ? `Kết thúc ${marketTime(r.finished_at)} (UTC+7)`
                            : 'Đang xử lý')}
                      </small>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </div>
  );
}

function MarketOverview({
  state,
  run,
  busy,
  openSymbol,
}: {
  state: MarketState;
  run: MarketRunCommand;
  busy: boolean;
  openSymbol: (symbol: string) => void;
}) {
  const [query, setQuery] = useState(''),
    [exchange, setExchange] = useState(''),
    [industry, setIndustry] = useState(''),
    [minVolume, setMinVolume] = useState('');
  const [newSymbol, setNewSymbol] = useState(''),
    [newExchange, setNewExchange] = useState<'HOSE' | 'HNX' | 'UPCOM' | ''>('');
  const candidates = state.symbols.filter(
    (s) =>
      s.type === 'stock' &&
      `${s.symbol} ${s.name}`.toLowerCase().includes(query.toLowerCase()) &&
      (!exchange || s.exchange === exchange) &&
      (!industry || s.industry === industry) &&
      (!minVolume || (latestBar(state, s.symbol)?.volume || 0) >= Number(minVolume)),
  );
  const watched = state.watchlist.map(
    (w) =>
      state.symbols.find((s) => s.symbol === w.symbol) || {
        symbol: w.symbol,
        name: 'Chưa có hồ sơ mã',
        exchange: '',
        industry: '',
      },
  );
  return (
    <div className="market-stack">
      <section className="market-panel">
        <h2>Chỉ số thị trường</h2>
        {!state.symbols.some((s) => s.type === 'index') && (
          <p className="market-empty">
            Chưa có dữ liệu chỉ số. Nguồn miễn phí / CSV chỉ hiển thị các chỉ số thực sự được cung
            cấp.
          </p>
        )}
        <div className="market-index-row">
          {state.symbols
            .filter((s) => s.type === 'index')
            .map((s) => {
              const bar = latestBar(state, s.symbol);
              return (
                <button
                  key={s.symbol}
                  className="market-index"
                  onClick={() => openSymbol(s.symbol)}
                >
                  <strong>{s.symbol}</strong>
                  <span>{bar ? bar.close.toLocaleString('vi-VN') + ' điểm' : 'Chưa có giá'}</span>
                  <small>{bar ? `${bar.date} · ${bar.source}` : s.name}</small>
                  <small>
                    {bar
                      ? marketFreshness(bar, state.readiness)
                      : 'Chưa có dữ liệu · chưa xác nhận lịch phiên'}
                  </small>
                </button>
              );
            })}
        </div>
      </section>
      <MarketAlerts state={state} run={run} busy={busy} />
      <section className="market-panel">
        <div className="market-section-head">
          <div>
            <h2>
              Danh sách theo dõi <span className="market-count">{watched.length}/50</span>
            </h2>
            <p>Giá đóng cửa VND; nguồn và phiên đi cùng từng mã.</p>
          </div>
        </div>
        <form
          className="market-inline market-watch-add"
          onSubmit={(e) => {
            e.preventDefault();
            void run({
              kind: 'watch',
              symbol: newSymbol,
              enabled: true,
              exchange: newExchange || undefined,
            }).then((ok) => {
              if (ok) setNewSymbol('');
            });
          }}
        >
          <label>
            Mã theo dõi
            <input
              value={newSymbol}
              onChange={(e) => {
                const value = e.target.value.toUpperCase();
                setNewSymbol(value);
                setNewExchange(state.symbols.find((s) => s.symbol === value)?.exchange || '');
              }}
              list="market-symbols"
              pattern="[A-Z0-9]{2,12}"
              maxLength={12}
              placeholder="Nhập mã"
              required
            />
          </label>
          <label>
            Sàn
            <select
              value={newExchange}
              onChange={(e) => setNewExchange(e.target.value as 'HOSE' | 'HNX' | 'UPCOM')}
              required
            >
              <option value="">Chọn sàn</option>
              <option>HOSE</option>
              <option>HNX</option>
              <option>UPCOM</option>
            </select>
          </label>
          <button className="market-primary" type="submit" disabled={busy || watched.length >= 50}>
            <Plus size={16} />
            Theo dõi
          </button>
        </form>
        <div className="market-table-wrap">
          <table>
            <caption>Danh sách theo dõi cuối ngày</caption>
            <thead>
              <tr>
                <th>Mã / doanh nghiệp</th>
                <th>Đóng cửa</th>
                <th>Khối lượng</th>
                <th>Phiên / nguồn</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {watched.map((s) => {
                const bar = latestBar(state, s.symbol);
                return (
                  <tr key={s.symbol}>
                    <th>
                      <button className="market-symbol-link" onClick={() => openSymbol(s.symbol)}>
                        {s.symbol}
                      </button>
                      <small>{s.name}</small>
                    </th>
                    <td>{money(bar?.close)}</td>
                    <td>{bar?.volume.toLocaleString('vi-VN') || '—'}</td>
                    <td>
                      <DataLabel bar={bar} symbol={s.symbol} readiness={state.readiness} />
                    </td>
                    <td>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run({ kind: 'watch', symbol: s.symbol, enabled: false })
                        }
                        aria-label={`Bỏ theo dõi ${s.symbol}`}
                      >
                        Bỏ theo dõi
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!watched.length && (
            <p className="market-empty">Chưa theo dõi mã nào. Tìm và thêm tối đa 50 mã.</p>
          )}
        </div>
        {watched[0] && (
          <div className="market-mini-chart">
            <h3>{watched[0].symbol} · nến gần nhất</h3>
            <MarketChart
              readiness={state.readiness}
              compact
              bars={state.bars.filter(
                (b) =>
                  b.symbol === watched[0].symbol &&
                  b.source === latestBar(state, watched[0].symbol)?.source &&
                  b.price_mode === latestBar(state, watched[0].symbol)?.price_mode,
              )}
            />
            <DataLabel
              bar={latestBar(state, watched[0].symbol)}
              symbol={watched[0].symbol}
              readiness={state.readiness}
            />
          </div>
        )}
      </section>
      <section className="market-panel">
        <h2>Bộ lọc cổ phiếu</h2>
        <div className="market-filter-grid">
          <label>
            <span>
              <Search size={14} /> Tìm mã / tên
            </span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Mã hoặc doanh nghiệp"
            />
          </label>
          <label>
            Sàn
            <select value={exchange} onChange={(e) => setExchange(e.target.value)}>
              <option value="">Tất cả sàn</option>
              {['HOSE', 'HNX', 'UPCOM'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Ngành
            <select value={industry} onChange={(e) => setIndustry(e.target.value)}>
              <option value="">Tất cả ngành</option>
              {[...new Set(state.symbols.map((s) => s.industry))]
                .filter(Boolean)
                .sort()
                .map((s) => (
                  <option key={s}>{s}</option>
                ))}
            </select>
          </label>
          <label>
            Khối lượng tối thiểu
            <input
              type="number"
              min={0}
              step={1}
              value={minVolume}
              onChange={(e) => setMinVolume(e.target.value)}
              placeholder="0"
            />
          </label>
        </div>
        <p className="market-caption">
          Lọc trên {state.symbols.filter((s) => s.type === 'stock').length} hồ sơ đã lưu, không đại
          diện toàn thị trường. {candidates.length} kết quả.
        </p>
        <div className="market-table-wrap">
          <table>
            <caption>Kết quả lọc</caption>
            <thead>
              <tr>
                <th>Mã</th>
                <th>Doanh nghiệp / ngành</th>
                <th>Sàn</th>
                <th>Đóng cửa</th>
                <th>Phiên / nguồn</th>
                <th>Theo dõi</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((s) => (
                <tr key={s.symbol}>
                  <th>
                    <button className="market-symbol-link" onClick={() => openSymbol(s.symbol)}>
                      {s.symbol}
                    </button>
                  </th>
                  <td>
                    {s.name}
                    <small>{s.industry}</small>
                  </td>
                  <td>{s.exchange}</td>
                  <td>{money(latestBar(state, s.symbol)?.close)}</td>
                  <td>
                    <DataLabel
                      bar={latestBar(state, s.symbol)}
                      symbol={s.symbol}
                      readiness={state.readiness}
                    />
                  </td>
                  <td>
                    <button
                      disabled={
                        busy ||
                        (!state.watchlist.some((w) => w.symbol === s.symbol) &&
                          state.watchlist.length >= 50)
                      }
                      onClick={() =>
                        void run({
                          kind: 'watch',
                          symbol: s.symbol,
                          enabled: !state.watchlist.some((w) => w.symbol === s.symbol),
                        })
                      }
                    >
                      {state.watchlist.some((w) => w.symbol === s.symbol)
                        ? 'Bỏ theo dõi'
                        : 'Theo dõi'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!candidates.length && (
            <p className="market-empty">Không có mã phù hợp hoặc chưa nhập danh sách mã.</p>
          )}
        </div>
      </section>
      <MarketBacktest
        state={state}
        run={run}
        busy={busy}
        defaultSymbol={state.watchlist[0]?.symbol || ''}
      />
    </div>
  );
}

function DataLabel({
  bar,
  symbol,
  readiness,
}: {
  bar: MarketBar | undefined;
  symbol?: string;
  readiness?: MarketState['readiness'];
}) {
  if (!bar) {
    const expected = readiness?.expected_sessions[symbol || ''];
    return (
      <span className="market-caption">
        {expected
          ? `Thiếu nến phiên hoàn tất ${expected}`
          : 'Chưa có dữ liệu · chưa xác nhận lịch phiên'}
      </span>
    );
  }
  return (
    <span className="market-data-label">
      <span>
        {bar.date} · {marketFreshness(bar, readiness)}
      </span>
      <small>
        {bar.source} ·{' '}
        {bar.price_mode === 'raw'
          ? 'Thô'
          : bar.price_mode === 'adjusted'
            ? 'Điều chỉnh'
            : 'Chưa xác minh'}
      </small>
    </span>
  );
}

const metricDefinitions: Record<string, string> = {
  pe: 'P/E: giá cổ phiếu / lợi nhuận trên mỗi cổ phiếu; không có ý nghĩa khi lợi nhuận âm.',
  pb: 'P/B: giá cổ phiếu / giá trị sổ sách trên mỗi cổ phiếu.',
  eps: 'EPS: lợi nhuận phân bổ cho mỗi cổ phiếu.',
  roe: 'ROE: lợi nhuận sau thuế / vốn chủ sở hữu bình quân.',
  roa: 'ROA: lợi nhuận sau thuế / tổng tài sản bình quân.',
  revenue: 'Doanh thu ghi nhận trong kỳ báo cáo.',
  net_income: 'Lợi nhuận sau thuế trong kỳ báo cáo.',
  debt_to_equity: 'Nợ phải trả / vốn chủ sở hữu.',
};
function MarketSymbolDetail({
  state,
  symbol,
  setSymbol,
  tab,
  setTab,
  range,
  setRange,
  run,
  busy,
}: {
  state: MarketState;
  symbol: string;
  setSymbol: (value: string) => void;
  tab: DetailTab;
  setTab: (value: DetailTab) => void;
  range: string;
  setRange: (value: string) => void;
  run: MarketRunCommand;
  busy: boolean;
}) {
  const [priceMode, setPriceMode] = useState<'raw' | 'adjusted' | 'unverified'>('raw');
  const [source, setSource] = useState('');
  const info: MarketSymbol | undefined = state.symbols.find((s) => s.symbol === symbol);
  const eligible = state.bars.filter(
    (b) => b.symbol === symbol && b.price_mode === priceMode && b.date <= marketDay(),
  );
  const sources = [...new Set(eligible.map((b) => b.source))];
  const selectedSource = sources.includes(source) ? source : sources[0] || '';
  const bars = eligible.filter((b) => b.source === selectedSource);
  const financials = state.financials
    .filter((f) => f.symbol === symbol)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
  const news = state.news
    .filter((n) => n.symbol === symbol)
    .sort((a, b) => b.published_at.localeCompare(a.published_at));
  const existingNote = state.notes?.find((n) => n.symbol === symbol);
  const brokerHref = brokerLink(state.rules.broker_url_template, symbol);
  return (
    <div className="market-stack">
      <section className="market-panel">
        <div className="market-section-head">
          <div>
            <h2>
              {symbol || 'Chọn mã'}
              {info ? ` · ${info.name}` : ''}
            </h2>
            <p>{info ? `${info.exchange} · ${info.industry}` : 'Nhập mã để xem dữ liệu đã lưu.'}</p>
          </div>
          <label>
            Mã nghiên cứu
            <input
              value={symbol}
              list="market-symbols"
              maxLength={12}
              onChange={(e) => setSymbol(e.target.value.toUpperCase())}
              placeholder="Mã cổ phiếu"
            />
          </label>
          {brokerHref && (
            <a href={brokerHref} target="_blank" rel="noopener noreferrer">
              Mở trang công ty chứng khoán <ExternalLink size={14} />
            </a>
          )}
        </div>
        <nav className="market-tabs" aria-label="Nội dung chi tiết">
          {Object.entries({
            chart: 'Biểu đồ',
            financials: 'Tài chính',
            news: 'Tin tức',
            notes: 'Ghi chú',
          }).map(([key, label]) => (
            <button
              key={key}
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => setTab(key as DetailTab)}
            >
              {label}
            </button>
          ))}
        </nav>
        {tab === 'chart' && (
          <>
            <div className="market-inline market-chart-controls">
              <label>
                Loại giá
                <select
                  value={priceMode}
                  onChange={(e) => setPriceMode(e.target.value as typeof priceMode)}
                >
                  <option value="raw">Giá thô</option>
                  <option value="adjusted">Giá điều chỉnh</option>
                  <option value="unverified">Chưa xác minh</option>
                </select>
              </label>
              <label>
                Nguồn
                <select value={selectedSource} onChange={(e) => setSource(e.target.value)}>
                  {sources.length ? (
                    sources.map((s) => <option key={s}>{s}</option>)
                  ) : (
                    <option value="">Chưa có nguồn</option>
                  )}
                </select>
              </label>
              <fieldset className="market-inline">
                <legend>Khung nến</legend>
                {['D', 'W', 'M'].map((value) => (
                  <button
                    key={value}
                    aria-pressed={range === value}
                    onClick={() => setRange(value)}
                  >
                    {{ D: 'Ngày', W: 'Tuần', M: 'Tháng' }[value]}
                  </button>
                ))}
              </fieldset>
            </div>
            <MarketChart bars={bars} range={range} readiness={state.readiness} />
          </>
        )}
        {tab === 'financials' && (
          <>
            <p className="market-caption">
              Số liệu theo kỳ và thời điểm công bố. Chỉ so ngành khi cùng kỳ, cùng nguồn và đã công
              bố.
            </p>
            {!financials.length && (
              <p className="market-empty">
                Chưa có báo cáo tài chính cho mã này. Nhập CSV financials hoặc cấu hình nguồn có
                quyền truy cập.
              </p>
            )}
            {financials.map((f) => (
              <section className="market-financial-period" key={f.id}>
                <h3>{f.period}</h3>
                <p className="market-caption">
                  Công bố {marketTime(f.published_at)} (UTC+7) · {f.source}
                </p>
                <div className="market-table-wrap">
                  <table>
                    <caption>
                      Số liệu kỳ {f.period} và so sánh ngành {info?.industry || 'chưa xác định'}
                    </caption>
                    <thead>
                      <tr>
                        <th>Chỉ tiêu / định nghĩa</th>
                        <th>Giá trị nguồn</th>
                        <th>Trung bình ngành</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(f.metrics).map(([metric, value]) => {
                        const peers = info
                          ? state.financials.filter(
                              (p) =>
                                p.symbol !== symbol &&
                                p.period === f.period &&
                                p.source === f.source &&
                                p.published_at <= f.published_at &&
                                state.symbols.find((s) => s.symbol === p.symbol)?.industry ===
                                  info.industry,
                            )
                          : [];
                        const latestPeers = [
                          ...new Map(
                            [...peers]
                              .sort((a, b) => a.published_at.localeCompare(b.published_at))
                              .map((p) => [p.symbol, p]),
                          ).values(),
                        ];
                        const values = latestPeers
                          .map((p) => p.metrics[metric])
                          .filter((v): v is number => typeof v === 'number');
                        return (
                          <tr key={metric}>
                            <th>
                              {metric}
                              <small>
                                {metricDefinitions[metric.toLowerCase()] ||
                                  'Định nghĩa / đơn vị chưa được nguồn cung cấp. Kiểm tra báo cáo gốc trước khi so sánh.'}
                              </small>
                            </th>
                            <td>{value?.toLocaleString('vi-VN') ?? 'Thiếu dữ liệu'}</td>
                            <td>
                              {values.length
                                ? `${(values.reduce((sum, v) => sum + v, 0) / values.length).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} (${values.length} mã)`
                                : 'Chưa đủ dữ liệu cùng kỳ'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </>
        )}
        {tab === 'news' && (
          <>
            {!news.length && <p className="market-empty">Chưa có tin tức cho mã này.</p>}
            <ul className="market-list market-news">
              {news.map((n) => (
                <li key={n.id}>
                  <div>
                    <a
                      href={/^https?:\/\//i.test(n.url) ? n.url : undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {n.title}
                      <ExternalLink size={14} />
                    </a>
                    <small>
                      {n.source} · {marketTime(n.published_at)} (UTC+7)
                    </small>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
        {tab === 'notes' && (
          <SymbolNote
            key={`${symbol}:${existingNote?.updated_at || ''}`}
            symbol={symbol}
            existing={existingNote}
            run={run}
            busy={busy}
          />
        )}
      </section>
      <MarketBacktest key={symbol} state={state} run={run} busy={busy} defaultSymbol={symbol} />
    </div>
  );
}
function SymbolNote({
  symbol,
  existing,
  run,
  busy,
}: {
  symbol: string;
  existing: MarketNote | undefined;
  run: MarketRunCommand;
  busy: boolean;
}) {
  const [text, setText] = useState(existing?.text || '');
  return (
    <form
      className="market-form"
      onSubmit={(e) => {
        e.preventDefault();
        void run({ kind: 'note', id: existing?.id || crypto.randomUUID(), symbol, text });
      }}
    >
      <label className="market-full">
        Ghi chú riêng · {symbol || 'chưa chọn mã'}
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          maxLength={10000}
          placeholder="Luận điểm, câu hỏi và nguồn cần kiểm tra…"
        />
      </label>
      {existing && (
        <p className="market-caption">Cập nhật {marketTime(existing.updated_at)} (UTC+7)</p>
      )}
      <div className="market-inline market-full">
        <button className="market-primary" disabled={busy || !symbol}>
          Lưu ghi chú
        </button>
        {existing && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run({ kind: 'delete', entity: 'note', id: existing.id })}
          >
            Lưu trữ ghi chú
          </button>
        )}
      </div>
    </form>
  );
}
