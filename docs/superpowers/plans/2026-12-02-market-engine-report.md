# Market engine verification — 2026-12-02

Task 1 implements only pure TypeScript market contracts/calculation files and the engine regression test. No live source is enabled here. No commits made.

## Observed runs

All node/tsx test commands ran with `require_escalated` because the workspace sandbox cannot provide the OS user information needed by tsx.

| Run | Command | Observed result |
| --- | --- | --- |
| Initial RED | `node --import tsx --conditions=react-server --test tests/market-engine.test.ts` | Failed: missing ledger module, before implementation. |
| Initial implementation | Same focused command | 7/9 passed. Missing future settlement fixture and test mutation made mode test encounter invalid OHLC. |
| Boundary RED | Same focused command | 7/12 passed. New stock rights, lot/band, settlement-specific calendar tests failed. |
| Boundary fixes | Same focused command | 11/12 passed. Unknown-future assertion needed extension after adding calendar sessions. |
| Extended RED | Same focused command | 12/15 passed. Cash quantity validation, calendar CSV, slippage tests failed. |
| Extended fixes | Same focused command | 14/15 passed. Overflow fixture needed two valid cash entries after quantity-one validation. |
| Focused GREEN | Same focused command | 15/15 passed. |
| First integration typecheck | `npm.cmd run typecheck` | Failed in concurrent root work: missing commands.ts, implicit any in commands test, unknown DB test result. No engine type errors. |
| Final review RED | Focused command | 15/17 passed. Stale price warning and deposit fee accounting tests failed. |
| Final review GREEN | Focused command | 17/17 passed. |
| Full suite | `npm.cmd test` | 65/65 passed, 0 failed. Includes market commands, RLS/MFA/atomic DB, all engine tests and existing app tests. |
| Second integration typecheck | `npm.cmd run typecheck` | Root integration errors: MarketAlert volume/disclosure missing in domain union, plus unknown DB result. Expanded alert union in types.ts. |

## Covered behavior

- BigInt VND accounting with safe-integer boundaries, explicit fees/taxes, settled versus pending cash/shares, average cost and realized gain.
- Explicit trading and settlement calendars, closures, unknown-future fail-closed; no weekday inference.
- Append-only replacement/void projection, duplicate ID protection, dividend rights NAV before payment, stock rights and split cost preservation.
- Raw price valuation only, explicit missing NAV and stale/unverified warnings.
- SMA, EMA, Wilder RSI, MACD signal/histogram, population-standard-deviation Bollinger bands with warm-up nulls.
- Frozen backtest input copies, deterministic IDs/results, prior-close SMA signals at next open, fees/tax/slippage, suspension/no-volume checks, raw corporate actions versus adjusted proxy without double application.
- Validated CSV for bars/ledger/actions/symbols/calendar/financials/news; quotes/newlines, duplicates, dates, OHLC, money boundaries, formula input rejection and formula-safe export.

## Explicit limits

- Exchange defaults are labelled unverified simulation assumptions. Tick, bands and participation limits apply only when supplied. Calendar sources/coverage must be supplied explicitly.
- Adjusted backtests are a labelled total-return proxy, not raw trade prices. Financial data are frozen and publication-filtered, but the implemented SMA strategy does not use fundamental metrics.
- Integer share corporate actions truncate fractional shares; no cash-in-lieu model. Ratio input supports eight decimal places internally. Intraday liquidity/order-book fills are not modeled.
- Final app build and deployment belong to root integration work.

## Final review handoff

- Added final reviewer regressions: focused suite RED 17/19, then GREEN 19/19.
- Mixed raw/adjusted source sets now select requested execution mode; adjusted signal series are copied into frozen `input.signal_bars`. Raw execution/P&L retains corporate actions. Absent adjusted signal coverage produces a warning.
- Manual buy/sell requires explicit open trading session, matching raw EOD bar and entry.price equal to raw close. `PortfolioInput.execution='open'` is reserved for backtests, where rule slippage determines the execution price.
- Domain symbol contract aligned with DB/UI: `^[A-Z0-9]{2,12}$`. MarketAlert includes volume/disclosure.
- Latest full suite after review: 67 passed, 1 failed. Failure is new concurrent root work `tests/market-provider.test.ts`: provider module not yet created. Earlier full suite was 65/65 before that test appeared.
- Latest typecheck: only concurrent integration errors `tests/market-db.test.ts(41,18)` unknown DB result and provider test missing provider module. No owned-engine errors.
- Final focused proof: 19 tests, 19 passed, zero failed. All source and tests formatted with repository Prettier.

## Fresh review remediation — six findings

Read `2026-12-02-market-engine-review.md`. Six focused regressions were added before changes. Observed RED command `node --import tsx --conditions=react-server --test tests/market-engine.test.ts`: 25 tests, 19 passed, 6 failed. Each failure reproduced the corresponding review example (artificial trade, overstated corporate NAV, silent coverage gap, unscaled rights, wrong realized loss, silently rounded fractional CSV price).

Implemented corrections, then ran the same focused command: **25 tests, 25 passed, 0 failed**. Repository Prettier formatted changed domain files and test file. No full-suite run requested during concurrent integration. No commits.

| Review finding | Correction and regression proof |
| --- | --- |
| 1 Mixed signal basis | `review 1 partial adjusted history uses a consistent whole-run signal basis`: partial adjusted coverage chooses all-raw signals for the entire run and explicitly warns. Flat raw history creates no buy. Complete adjusted histories remain supported and frozen. |
| 2 Cum-right price + post-action assets | `review 2 pre-action quotes cannot value post-action cash, stock or split assets`: any corporate ex-date after the selected raw quote makes holding market value, unrealized result and NAV null. Warning names corporate action alignment and requests a post-action quote. All three action types verified. No inferred price adjustment. |
| 3 Missing backtest sessions/endpoints | `review 3 backtests reject internal open-session gaps, missing endpoints and calendar coverage`: rejects missing open bars at start, internal day and end; separately rejects missing calendar dates. Exact dates appear in errors. Known calendar closures allow missing bars. Closed requested endpoints explicitly state actual first/final valuation session. Bars on a known closed session are rejected. |
| 4 Split unpaid distribution | `review 4 split transforms unpaid stock rights and payment preserves NAV and cost`: split ratio transforms unpaid stock rights alongside current and trade-pending shares. 100 originals + 10 rights become 200 + 20; NAV 110,000 at price 500, cost 100,000, payment releases 220 with unchanged NAV/cost. Action model treats splits as applying to all outstanding rights; instrument-specific exclusions need an extended contract. |
| 5 Stock-right cost basis | `review 5 stock rights receive average cost before original shares sell`: cost apportioned at ex-date to issued rights, then transferred to settled holding on pay date. 110,000 cost / 110 economic shares; sale of original 100 at 1,000 realizes zero, leaving 10,000 cost and zero unrealized result on 10 rights. Payment preserves 110,000 NAV and remaining basis. |
| 6 Fractional CSV rounding | `review 6 CSV rejects fractional integer fields lexically before Number rounding`: mandatory price/share/volume/fee/tax/withholding and optional reference/band fields require decimal digit integers; BigInt checks safe range before Number conversion. Ratios alone permit decimals, at most eight decimal places. Both 1.00000000000000001 and 9007199254740990.1 are rejected in every ledger numeric field; nine-place ratio rejected. |

Scope remained the owned calculation files and engine test; public interfaces stayed stable. Prior report claims about per-date raw/adjusted fallback and pre-action stale-price valuation are superseded by these fixes.
