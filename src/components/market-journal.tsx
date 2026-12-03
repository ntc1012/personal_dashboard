'use client';
import { useState } from 'react';
import { marketDay, type MarketState } from '@/lib/market/commands';
import type { MarketJournal } from '@/lib/market/types';
import type { MarketRunCommand } from './market-portfolio';

export default function MarketJournalView({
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
  const [editing, setEditing] = useState<MarketJournal | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [query, setQuery] = useState('');
  const [dueOnly, setDueOnly] = useState(false);
  const today = marketDay();
  const entries = state.journal
    .filter(
      (e) =>
        `${e.symbol} ${e.thesis} ${e.risks}`.toLowerCase().includes(query.toLowerCase()) &&
        (!dueOnly ||
          ((!e.review_trigger || e.review_trigger === 'date') &&
            e.review_date &&
            e.review_date <= today)),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div className="market-stack">
      <section className="market-panel">
        <h2>{editing ? 'Sửa nhật ký' : 'Ghi giả thuyết nghiên cứu'}</h2>
        <p>Ghi điều bạn đang kiểm chứng, rủi ro và ngày xem lại trước khi mô phỏng.</p>
        <JournalForm
          key={formKey}
          initial={editing}
          state={state}
          busy={busy}
          save={async (entry) => {
            const ok = await run({ kind: 'journal', entry });
            if (ok) {
              setEditing(null);
              setFormKey((v) => v + 1);
            }
          }}
          cancel={() => {
            setEditing(null);
            setFormKey((v) => v + 1);
          }}
        />
      </section>
      <section className="market-panel">
        <div className="market-section-head">
          <h2>Nhật ký nghiên cứu</h2>
          <div className="market-inline">
            <label>
              Tìm nhật ký
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Mã hoặc nội dung"
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={dueOnly}
                onChange={(e) => setDueOnly(e.target.checked)}
              />
              Đến ngày xem lại
            </label>
          </div>
        </div>
        {!entries.length && (
          <p className="market-empty">Chưa có nhật ký phù hợp. Ghi giả thuyết đầu tiên ở trên.</p>
        )}
        <div className="market-journals">
          {entries.map((entry) => (
            <article className="market-journal-entry" key={entry.id}>
              <div className="market-section-head">
                <div>
                  <button className="market-symbol-link" onClick={() => openSymbol(entry.symbol)}>
                    {entry.symbol}
                  </button>
                  <span className="market-caption"> · {entry.date}</span>
                </div>
                {(entry.review_trigger === undefined || entry.review_trigger === 'date') &&
                  entry.review_date && (
                    <span
                      className={entry.review_date <= today ? 'market-warning' : 'market-caption'}
                    >
                      Xem lại {entry.review_date}
                    </span>
                  )}
              </div>
              <h3>Giả thuyết</h3>
              <p className="market-preserve">{entry.thesis}</p>
              <h3>Rủi ro</h3>
              <p className="market-preserve">{entry.risks || 'Chưa ghi rủi ro.'}</p>
              {entry.review_trigger && entry.review_trigger !== 'date' && (
                <p className="market-caption">
                  Nhắc xem lại:{' '}
                  {entry.review_trigger === 'disclosure'
                    ? 'Khi có công bố mới'
                    : `Giá ${entry.review_trigger === 'price_above' ? 'vượt' : 'xuống'} ${entry.review_price?.toLocaleString('vi-VN') || 'chưa đặt'} đ`}{' '}
                  · kiểm tra sau đồng bộ cuối ngày.
                </p>
              )}
              <h3>Kết quả xem lại</h3>
              <p>
                {entry.outcome
                  ? { good: 'Tốt', bad: 'Chưa đạt', unclear: 'Chưa rõ' }[entry.outcome]
                  : 'Chưa đánh giá'}
              </p>
              {entry.outcome_note && <p className="market-preserve">{entry.outcome_note}</p>}
              <h3>Danh sách kiểm tra</h3>
              {entry.checklist.length ? (
                <ul className="market-checklist">
                  {entry.checklist.map((text, index) => {
                    const checked = /^\[x\] /i.test(text);
                    return (
                      <li key={index}>
                        <label>
                          <input
                            type="checkbox"
                            disabled={busy}
                            checked={checked}
                            onChange={(e) => {
                              const checklist = entry.checklist.map((t, i) =>
                                i === index
                                  ? (e.target.checked ? '[x] ' : '[ ] ') +
                                    t.replace(/^\[[x ]\] /i, '')
                                  : t,
                              );
                              void run({ kind: 'journal', entry: { ...entry, checklist } });
                            }}
                          />
                          {text.replace(/^\[[x ]\] /i, '')}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="market-caption">Chưa có mục kiểm tra.</p>
              )}
              <div className="market-inline">
                <button
                  disabled={busy}
                  onClick={() => {
                    setEditing(entry);
                    setFormKey((v) => v + 1);
                    window.scrollTo({ top: 0, behavior: 'instant' });
                  }}
                >
                  Sửa nhật ký
                </button>
                <button
                  disabled={busy}
                  onClick={() => void run({ kind: 'delete', entity: 'journal', id: entry.id })}
                >
                  Lưu trữ
                </button>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
function JournalForm({
  initial,
  state,
  busy,
  save,
  cancel,
}: {
  initial: MarketJournal | null;
  state: MarketState;
  busy: boolean;
  save: (entry: MarketJournal) => Promise<void>;
  cancel: () => void;
}) {
  const [symbol, setSymbol] = useState(initial?.symbol || state.watchlist[0]?.symbol || '');
  const [date, setDate] = useState(initial?.date || marketDay());
  const [thesis, setThesis] = useState(initial?.thesis || '');
  const [risks, setRisks] = useState(initial?.risks || '');
  const [checklist, setChecklist] = useState(initial?.checklist.join('\n') || '');
  const [review, setReview] = useState(initial?.review_date || '');
  const [trigger, setTrigger] = useState<'date' | 'price_above' | 'price_below' | 'disclosure'>(
    initial?.review_trigger || 'date',
  );
  const [reviewPrice, setReviewPrice] = useState(initial?.review_price || 0);
  const [outcome, setOutcome] = useState<'' | 'good' | 'bad' | 'unclear'>(initial?.outcome || '');
  const [outcomeNote, setOutcomeNote] = useState(initial?.outcome_note || '');
  return (
    <form
      className="market-form"
      onSubmit={(e) => {
        e.preventDefault();
        void save({
          id: initial?.id || crypto.randomUUID(),
          created_at: initial?.created_at || new Date().toISOString(),
          symbol,
          date,
          thesis,
          risks,
          checklist: checklist
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          review_date: trigger === 'date' ? review || null : null,
          review_trigger: trigger,
          review_price: trigger === 'price_above' || trigger === 'price_below' ? reviewPrice : null,
          outcome: outcome || undefined,
          outcome_note: outcomeNote,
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
          required
          list="market-symbols"
        />
      </label>
      <label>
        Ngày ghi
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </label>
      <label className="market-full">
        Giả thuyết
        <textarea
          value={thesis}
          onChange={(e) => setThesis(e.target.value)}
          rows={3}
          required
          maxLength={10000}
        />
      </label>
      <label className="market-full">
        Rủi ro / điều kiện bác bỏ
        <textarea
          value={risks}
          onChange={(e) => setRisks(e.target.value)}
          rows={2}
          maxLength={10000}
        />
      </label>
      <label className="market-full">
        Kiểm tra (mỗi dòng một mục, tối đa 50)
        <textarea value={checklist} onChange={(e) => setChecklist(e.target.value)} rows={3} />
      </label>
      <label>
        Nhắc xem lại khi
        <select value={trigger} onChange={(e) => setTrigger(e.target.value as typeof trigger)}>
          <option value="date">Đến ngày</option>
          <option value="price_above">Giá vượt ngưỡng</option>
          <option value="price_below">Giá xuống ngưỡng</option>
          <option value="disclosure">Có công bố mới</option>
        </select>
      </label>
      {trigger === 'date' && (
        <label>
          Ngày xem lại
          <input type="date" value={review} onChange={(e) => setReview(e.target.value)} />
        </label>
      )}
      {(trigger === 'price_above' || trigger === 'price_below') && (
        <label>
          Ngưỡng giá (VND)
          <input
            type="number"
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            step={1}
            required
            value={reviewPrice || ''}
            onChange={(e) => setReviewPrice(Number(e.target.value))}
          />
        </label>
      )}
      <label>
        Kết quả xem lại
        <select value={outcome} onChange={(e) => setOutcome(e.target.value as typeof outcome)}>
          <option value="">Chưa đánh giá</option>
          <option value="good">Tốt</option>
          <option value="bad">Chưa đạt</option>
          <option value="unclear">Chưa rõ</option>
        </select>
      </label>
      <label className="market-full">
        Nhận xét kết quả
        <textarea
          rows={3}
          value={outcomeNote}
          onChange={(e) => setOutcomeNote(e.target.value)}
          maxLength={10000}
        />
      </label>
      <div className="market-inline market-full">
        {initial && (
          <button type="button" onClick={cancel}>
            Hủy sửa
          </button>
        )}
        <button className="market-primary" type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : 'Lưu nhật ký'}
        </button>
      </div>
    </form>
  );
}
