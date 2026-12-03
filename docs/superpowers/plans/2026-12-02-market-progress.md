# Market implementation progress

Plan: 2026-12-02-market.md. Base c167b3f. Branch feat/market-module.

- Baseline: 45 tests passed (`npm.cmd test`, elevated because sandbox blocks os.userInfo).
- Existing edits: AGENTS.md, next-env.d.ts preserved.
- Ruling: user has repeatedly authorized autonomous implementation; use supplied PDF and published design review as binding direction, do not ask for another planning approval.
- Ruling: branch created in existing workspace; .git sandbox blocks ordinary writes, elevated git switch succeeded. No worktree required for this working copy; preserve existing edits.
- Source decision: user has no API account and prefers free with explicit limitations. Verify available official/public sources before enabling live sync; CSV must work without credentials.
- Task 1: complete core engine; 25 focused tests green. Fresh review6 findings all fixed with RED/GREEN; scoped re-review SPEC PASS/QUALITY PASS.
- Task 2: database+commands+source normalization implemented; PGlite owner/MFA/CAS/idempotency+correction/fencing tests passed, command/provider tests passed. Operational integration pending.
- Task 3: UI agent implementing; root navigation, route allowlist, lazy import, Home notices and scheduler integrated.
- Task 4: pending.
- Source ruling: user will register/configure keys later. Prepare documented DNSE read-only adapter (unknown adjustment status remains unverified) and normalized HTTPS feed, CSV independent. Auth contract/real API not verified without credentials; never claim live readiness.

## Preview handoff — 2026-12-03

- User requested pushing a Preview. Publish feature branch, not main/Production.
- Four screens and shared command paths implemented. Last full suite: 87 passed, 0 failed (including isolated UI tests via wrapper).
- Source consistency fixes are covered by private-snapshot retry tests, staged-publication/RLS tests and notice tests. No remote migration applied for this preview.
- Vercel Preview enables `/demo/market` with synthetic browser-local state; Production remains disabled for demo. Server actions still require the owner/MFA.
- Synthetic candles now follow the demo date and include future settlement sessions for T+2 testing. This is explicitly not exchange data.
- DNSE account activation is pending. No source keys requested or read; Python installation approval remains a separate step.
