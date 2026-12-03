# Vietnam market data and simulation evidence — 2026-12-02

## Decision

Ship user-owned CSV ingestion as the working, no-credential EOD path. No documented, explicitly authorized, no-key OHLC API covering FPT, VNINDEX and HNX was verified in this investigation. This is an evidence limitation, not proof that none exists. Do not advertise automatic free live coverage or silently substitute sample data.

Official DNSE OpenAPI is a concrete future adapter contract, but requires the user's API key and secret. Legacy DNSE chart endpoints and VNDIRECT finfo endpoints are not established licensed public API contracts by their appearance in third-party packages. Do not bypass authentication, impersonate browser sessions, or rotate sources to evade restrictions.

## Official DNSE contract

[OHLC endpoint documentation](https://developers.dnse.com.vn/docs/dnse/get-ohlc-history/) documents `GET https://openapi.dnse.com.vn/price/ohlc`:

- Query: `symbol`, `type=STOCK|INDEX|DERIVATIVE`, `resolution=1D`, `from` and `to` (Unix seconds). Other resolutions: `1,3,5,15,30,1H,1W`.
- JSON response: parallel `t` (int64), `o/h/l/c` (number), `v` (int64) arrays, plus `nextTime` (Unix seconds).
- Required API key, signature and date headers. The endpoint specification names the date header `X-Aux-Date`.
- Corporate-action adjustment status, history depth, completeness guarantees and redistribution permissions were not established. Keep adjustment `unknown`; do not equate chart history with executable unadjusted prices.

[Authentication guide](https://developers.dnse.com.vn/docs/guide/intro/authentication/) documents HMAC-SHA256 with an API secret, base64 encoding and percent encoding only `+`, `/`, `=`. The signing string contains lowercase method/path, UTC RFC1123 date and a fresh UUID4 hexadecimal nonce, separated by LF; no final LF. It uses `Date`, while the generated endpoint specification uses `X-Aux-Date`. Resolve this discrepancy against the [official SDK](https://github.com/dnse-tech/openapi-sdk) and an authorized contract test before claiming production compatibility. Never expose the secret in browser code, logs or URLs.

[Trading flow](https://developers.dnse.com.vn/docs/guide/intro/trading-flow/) explicitly describes STOCK market-data prices as thousands of VND. Multiplying stock OHLC by 1,000 is consistent with that guide and official websocket OHLC examples, but the REST OHLC field descriptions do not repeat the scale. Confirm the REST contract before enabling automatic normalization. Index values remain points. [Official market-data enums](https://developers.dnse.com.vn/docs/guide/market-data/connect/) identify `VNINDEX` and `HNX`; do not assume `HNXINDEX` is the API identifier. Volume units still require endpoint-level confirmation.

[Rate-limit documentation](https://developers.dnse.com.vn/docs/guide/ratelimits/) lists OHLC quotas and 429/403 failures. No public documentation reviewed established free API pricing or a data redistribution license. SDK source availability is not a market-data license.

## Network probe evidence

Uncredentialed, ordinary GET probes were attempted from this environment on 2026-12-02:

- `https://api.dnse.com.vn/chart-api/v2/ohlcs/stock?symbol=FPT&resolution=1D&from=1793408400&to=1796086800`
- Same legacy path with `/index`, symbols `VNINDEX` and `HNXINDEX`.
- `https://api-finfo.vndirect.com.vn/v4/stock_prices?sort=date&size=2&q=code:FPT`
- Official DNSE `/price/ohlc` with ordinary OHLC query parameters, without credentials.

PowerShell `Invoke-WebRequest` returned “Unable to connect to the remote server” for all five requests. The browsing fetcher also could not retrieve the legacy data URLs. There was no observed HTTP status, JSON payload, availability proof or authentication-bypass attempt. Environment network failure must not be reported as provider rejection or provider outage.

## Simulation defaults and verification status

Use per-field sources, verification dates and effective-date provenance. A single `verified=true` on all market rules would overstate this evidence.

| Field | Value / status | Primary evidence |
|---|---|---|
| Equity settlement | T+2 documented by current VSDC service description | [VSDC clearing and settlement](https://vsdc.vn/vi/sd/XAz40d2Q-9j569TvBgLQaQ) |
| Current settlement regulation | 54/QĐ-HĐTV, issued 16/11/2026, listed active; attachment body unavailable to fetcher | [VSDC current regulations](https://vsdc.vn/vi/lel/6), [document page](https://vsdc.vn/vi/led/3253), [official PDF](https://vsdc.vn/vi/lef/3253/5967/54QD-HDTV.pdf) |
| Personal securities transfer tax | 0.1% of transfer value per transfer; equity sale proceeds, not profit, in the ordinary simulation | [Government explanation of Decree 253/2026, Article 54](https://xaydungchinhsach.chinhphu.vn/thue-thu-nhap-ca-nhan-doi-voi-thu-nhap-tu-chuyen-nhuong-chung-khoan-119260703164200344.htm) |
| Ceiling/floor rounding | Ceiling down, floor up to applicable tick; special cases exist | [VNX 22/QĐ-HĐTV, 16/03/2026, Article 32](https://stream.vnx.vn/VNX/Article/20260318144258312VNX.Quy-che-niem-yet_QD22.pdf#page=27) |
| HOSE ordinary band / stock ticks | ±7%; <10,000 VND:10; 10,000–49,950:50; >=50,000:100 | [Official HOSE April 2025 guide](https://staticfile.hsx.vn/Uploads/News/437a3bc734a845fc853283b0c627a593/20250429_20250429%20-%20HOSE%20-%20Quy%20dinh%20giao%20dich%20dang%20website%20HOSE.pdf#page=6). Historically documented; current 2026 appendix constants not independently retrieved. |
| HNX ordinary band / stock tick / regular lot | ±10%; 100 VND; 100 shares | [Official VNX April 2025 appendix](https://stream.vnx.vn/VNX/Legal/2025042514234245522-QD-HDTV.pdf#page=81). Historically documented; current 2026 constants not independently retrieved. |
| HOSE regular lot | 100 shares | [Official April 2025 VNX rule appendix](https://stream.vnx.vn/VNX/Legal/2025042514234245522-QD-HDTV.pdf). Current 2026 confirmation pending. |
| Brokerage commission / slippage | Explicit configurable simulation assumptions | No universal official broker fee established. Do not label these verified market rules. |

The March 2026 [current VNX rule](https://stream.vnx.vn/VNX/Article/20260318144258312VNX.Quy-che-niem-yet_QD22.pdf) exists and is cited by 2026 exchange notices. Do not accidentally use the similarly numbered April 2025 decision as a current-version citation. Exclude exceptional IPO/reopening/ex-rights sessions unless security-specific reference/ceiling/floor data is supplied.

## Settlement calendar evidence

T+2 must use settlement business days, including official closures and amendments. Never use calendar days or weekdays alone.

- [VSDC 2026 Lunar New Year notice](https://vsdc.vn/en/ad/191685): closed February 16–20; trades February 12 and 13 settle February 23 and 24.
- [VSDC April notice](https://vsdc.vn/vi/ad/194660): T+2 trades April 23 and 24 settle April 28 and 29.
- [VSDC November notice](https://vsdc.vn/vi/ad/202680): based on amended annual schedule 3043/TB-VSDC of July 21, 2026; November 20 and 23 T+2 trades settle November 25 and 26. November 24 closure must be included.

These are verified examples, not a complete holiday calendar. A simulator using only these dates needs an incomplete-calendar warning and must not claim full exchange settlement accuracy. The August 2022 before-13:00 allocation notice is historical timing evidence; the current November 2026 regulation attachment needs review before stamping that cutoff current.

## CSV/feed acceptance boundary

Require explicit source name, symbol, exchange, date, OHLCV, price unit, adjustment status and import time. Normalize VND and index points separately. Validate date ordering, duplicate candles, finite nonnegative numbers, OHLC consistency and volume. Reject mixed scales/adjustment modes. Keep provenance and show stale/imported status. Never forward-fill missing sessions into invented market candles. A user-configured HTTPS feed is an input transport, not evidence of free or licensed provider coverage.
