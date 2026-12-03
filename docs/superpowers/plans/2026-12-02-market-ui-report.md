# Market UI implementation report

## Owned files

- `src/components/market-dashboard.tsx`: orchestration, four-screen navigation, URL state, overview, screener, symbol detail, server actions and demo storage.
- `src/components/market-chart.tsx`: actual OHLC/volume SVG, indicator panels and accessible price table.
- `src/components/market-portfolio.tsx`: cash/trade/replacement form, holdings/ledger, CSV, rules, source/audit panel and export.
- `src/components/market-journal.tsx`: journal creation/edit/archive, checklist and review filters.
- `src/components/market-tools.tsx`: Cần xem, alert management, SMA backtest and saved snapshot replay.
- `src/app/market.css`: responsive Operate surface using existing tokens and installed typefaces.
- `tests/market-ui.test.ts`, `tests/ui/market-ui.test.tsx`: server-condition-compatible wrapper and six focused render/calculation cases.

Root owns lazy dashboard integration, navigation, CSS import, routes, Home attention surface, shared commands, engine, provider and database.

## Delivered behavior

### Overview

Indices display only when actual index metadata/data exists, using points. Missing indices have an explicit explanation. Watchlist supports search/add/remove, a 50-item maximum and exchange selection for unknown symbols. Each quote includes date, source and price mode; freshness uses the server's per-symbol expected completed session. Missing completed candles and unknown calendar coverage have distinct labels. Demo recomputes the same readiness helper. First watched symbol has a genuine compact OHLC/volume chart. Screener filters stored stock metadata by name/symbol, exchange, industry and minimum latest volume; it explicitly states its stored-universe coverage.

Cần xem shows unread notices and acknowledges them via shared command. Alert management supports price crossings, relative volume and new disclosures, plus enable/archive controls. Evaluations happen after sync; there is no per-tab source polling.

### Symbol detail

URL parameters `view`, `symbol`, `tab`, `range` restore the selected screen, symbol, detail tab and day/week/month candle frame. Charts separate price mode and source, retain most recent daily corrections, then aggregate actual open/high/low/close and volume for weeks/months. SVG geometry includes wick/body/volume, MA20, Bollinger20, RSI14 and MACD12/26/9. Controls are functional. Prices are VND for stocks and points for indices. Full OHLC table provides a text alternative, and every SVG has an accessible title. Source, quote date, version, fetch time and stale state accompany the main chart.

Financials show period, publication time, source, supplied metric value and definitions for common metrics. Peer averages use the same industry, period, source and publication cutoff; the latest eligible report per peer avoids counting restatements twice. Unknown definitions/units are explicitly unresolved. News uses original safe HTTP(S) links with source/date. Notes save/edit/archive independently per symbol.

### Portfolio

Portfolio projection uses the shared calculation engine, with user-selectable valuation date. Cash available, pending sale proceeds, receivables, NAV and realized result remain separate; holdings include available/pending quantities and missing valuations. No default deposit is invented. Rule assumptions and the unverified warning remain visible.

The existing protected Modal contains deposit/withdrawal, buy/sell and replacement forms. Trades use the newest-as-of raw daily close; user cannot type an arbitrary execution price. Fee/tax estimates use shared BigInt basis-point arithmetic. A reason is required for trades. The server/domain validation gate remains authoritative. Replacement entries refer to the original ID; undo uses the append-only command. The effective ledger and complete immutable history are both visible/exportable. Modal action errors are shown inside the modal.

CSV import covers all seven supported formats, with file/paste input, explicit limits and header-only downloadable templates. CSV export covers the complete ledger, including superseding/void history. JSON export includes watchlist, private ledger, journal, alerts, notes, rules, saved backtests and audit data. It does not include credentials. The source panel explains server-only configuration, DNSE access requirements, unverified price limitations and CSV fallback. Editable simulation rules always become unverified and retain snapshot isolation for old backtests. An audit panel shows loaded operation history.

### Journal and backtests

Journal creation/edit/archive includes symbol/date, hypothesis, risks, checklist, review date, full text search and due-only filter. Individual checkboxes persist through the same journal command. Archives remain available in server audit history.

SMA backtest controls include symbol, explicit start/end dates, initial capital, fast/slow periods and raw+events versus adjusted mode. Results show NAV/return/drawdown/trades, warnings, table of daily equity/trades, rules/engine identity and downloadable frozen JSON. Saved replay invokes shared `{kind:'replay',id}`; cloud does not accept client-computed result payloads. Shared commands compare the replay against frozen results without replacing the saved snapshot.

## Persistence and refresh

Cloud reads only database state through `loadMarket`. Writes use typed server actions, expected revision and request UUIDs. Failed identical retries reuse the request UUID; a ledger editor keeps its entry UUID/time stable across retries. Request sequence invalidation prevents an older load from replacing a successful write. Source sync is an explicit action. Realtime listens to owner-filtered `market_accounts` and shared `market_sync_runs`, reloads through the server owner/MFA gate, and refreshes on return to a visible tab. Auth/reconnect errors are explicit; the user can reload manually.

Demo uses `jarvis:market:demo:v1:<ownerId>` only, the shared command engine and local snapshot persistence, with separate audit/notices. Corrupt storage fails without overwriting it. Storage events receive other-tab changes and revision checks reject a stale write. CSV ledger imports execute against a clone before one persist; shared data imports are projected before persistence. No demo dataset is substituted into cloud error/empty states.

## Verification observed

- Read Task3/spec/design/product/craft floor and local Next `use-client.md` before edits.
- `npm.cmd run typecheck`: passed after implementation and final UI changes.
- `node --import tsx --test tests/ui/market-ui.test.tsx`: six passed. Verifies weekly OHLC and volume, latest corrections/month aggregation, real wick geometry, table/source accessibility, index units/missing-data chart, empty portfolio contracts and journal fields.
- `node --import tsx --conditions=react-server --test tests/market-ui.test.ts`: wrapper passed and asserts the child reports all six checks.
- `npm.cmd test`: 79 top-level tests passed, including the isolated six UI checks through the wrapper. Node test commands required approved execution outside the sandbox because tsx's Windows `os.userInfo()` fails inside the sandbox with ENOMEM.
- Formatted all owned TSX/CSS/test files with the installed Prettier.

## Root verification and external readiness still required

Root performs final production build, integration/HTTP smoke, browser screenshots at wide/narrow widths, actual focus/keyboard navigation, both themes and interactive form checks. Static render tests establish markup and calculation contracts; they do not establish browser geometry or end-to-end authenticated data writes. No deployment, source subscription, live market data or migration application is claimed by this report.

External source entitlements, configured server secrets, complete exchange calendar/raw data and verified rules determine cloud readiness. Missing data is explicit throughout; no elapsed-day freshness heuristic remains. JSON is a download-only private backup; the scoped importer accepts validated CSV formats rather than arbitrary JSON restoration. Archives are retained in audit/history; a separate restore/archive-browser screen was not requested.

## Final UI follow-up

Replaced elapsed-day freshness with expected completed-session labels from `state.readiness`. Unknown calendar coverage never implies freshness; absent/older candles identify the expected missing session. All human-readable timestamps now format explicitly in Asia/Ho_Chi_Minh with UTC+7 labels. The seven focused UI cases include missing-session versus unknown-calendar behavior and timezone formatting. Journal controls now capture date/price/disclosure reminder triggers plus good/bad/unclear outcome and outcome notes. The rules form accepts an optional HTTPS broker URL template; symbol detail only shows an outbound broker link when the shared safety helper approves configured input. No default broker is supplied.

`tmp/market-visual.html` is a standalone SSR artifact generated from the real chart/portfolio/journal components with the real demo snapshot and embedded existing CSS/fonts. It contains no production debug route. Its controls are intentionally inert; it is available only for static visual inspection and makes no browser-interaction claim.
