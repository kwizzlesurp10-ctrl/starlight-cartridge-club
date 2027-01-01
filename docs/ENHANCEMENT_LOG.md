# Starlight Cartridge Club — Enhancement Log

Ongoing pass-by-pass audit and improvement record. **Each new pass should read this file first** and continue from the latest **Next up** section.

---

## Pass 1 — 2026-12-09

### Audit summary

| Area | Result |
|------|--------|
| **Tests** | `npm test` — 18 tests, all pass (protocol wire, MCP, A2A, keystore, all 10 tools). |
| **Build** | No bundler; Vercel runs `api/index.ts` + Node native TS. No production `build` script (by design). |
| **Typecheck** | Was not in CI; `tsconfig.json` is strict but `typescript` was not installed. **Fixed:** added `devDependencies.typescript` + `npm run typecheck` + CI step. |
| **Lint** | No ESLint in repo; style is consistent, zero-dep policy. |
| **payTo wallet** | Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` matches owner spec; not changed. |
| **x402 v2** | Discovery at `/.well-known/x402`, `PAYMENT-REQUIRED` / `PAYMENT-RESPONSE`, Bazaar extensions, facilitator verify+settle, demo mode gated by `SCC_DEMO_MODE`. |
| **MCP** | Streamable HTTP `GET /mcp` server card, `POST` JSON-RPC, `@x402/mcp` via `_meta["x402/payment"]`, validate-before-settle. |
| **A2A** | Agent card v0.3, 12 skills, `message/send` x402 flow tested. |
| **Vercel** | `vercel.json` rewrites to `api/index` with `__scc_path`, 30s maxDuration, security headers. |
| **README vs code** | Largely accurate. Notable nuance: replay/idempotency maps are **in-process memory** — effective per warm serverless instance, not global across Vercel fleet (documented below). Room #402 keys persist on disk locally; on Vercel use `SCC_*_PRIVATE_KEY_PEM` env or `/tmp` within instance lifetime. |
| **Security** | Settle-after-validation (422), retired payee 403, facilitator path for live payments. **Gap fixed:** explicit `PAYTO_MISMATCH` (402) when authorization `to` ≠ configured payTo. |

### Changes made (Pass 1)

1. **Security:** `PAYTO_MISMATCH` guard in `verifyAndSettlePayment` before facilitator/demo settle.
2. **Discovery:** `/sitemap.xml` with lobby, well-known, and all paid tool + sample URLs; `robots.txt` references sitemap.
3. **Health:** `/health` now includes `pay_to` for agent verification (still `wallet_configured: false` — seller-only).
4. **Landing:** CRT scanline overlay, scrolling marquee ticker, OG/Twitter meta, canonical URL, prominent `/scc/directory` link.
5. **CI:** `npm install` + `npm run typecheck` on Node 22/24 matrix.
6. **Tests:** PayTo mismatch case + sitemap/health assertions.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`

### Next up (prioritized for Pass 2+)

1. **Durable replay ledger** — Back replay + idempotent output cache with Upstash Redis or Vercel KV so `409` / idempotent replay holds across instances (highest security/revenue integrity).
2. **Stable Room #402 keys in production** — Document/enforce `SCC_ED25519_PRIVATE_KEY_PEM` / `SCC_P256_PRIVATE_KEY_PEM` on Vercel; optional health field `room402_keys_source: env|tmp|disk`.
3. **Glama / registry richness** — Expand `glama.json` with categories, tool summaries, and pricing hints for MCP directory crawlers.
4. **OpenAPI or JSON Schema bundle** — Single `/.well-known/openapi.json` describing HTTP x402 routes for x402scan/Bazaar agents.
5. **Landing pass 2** — Phosphor glow keyframes on cabinet table rows, optional Web Audio coin SFX (muted by default), embed live `/health` status chip.
6. **Payment amount pre-check** — Before facilitator call, assert `authorization.value >= requirement.amount` when present in payload (belt-and-suspenders).
7. **Rate limiting** — Light per-IP token bucket on paid `POST /scc/*` (Vercel firewall or middleware) to reduce abuse without blocking crawlers on `GET 402`.
8. **README** — Add short “Serverless caveats” subsection linking to this log.

---

## Pass 2 — 2026-12-09 (America/Chicago)

### Changes made

1. **Durable replay ledger (optional):** `src/replay-store.ts` — in-memory default + Upstash Redis REST when `SCC_UPSTASH_REDIS_REST_URL` / `SCC_UPSTASH_REDIS_REST_TOKEN` are set; `/health` reports `replay_ledger`.
2. **Payment amount pre-check:** `authorization.value` must meet quoted micro-USD before demo settle or facilitator verify (`INSUFFICIENT_PAYMENT_AMOUNT`, all transports via shared `verifyAndSettlePayment`).
3. **OpenAPI bundle:** `GET /.well-known/openapi.json` — HTTP x402 routes, schemas, and `x-x402` pricing hints for agents/scanners; linked from sitemap and lobby.
4. **Glama / registry:** Expanded `glama.json` with per-tool pricing summaries, categories, and discovery URLs.
5. **Landing pass 2:** Phosphor-glow cabinet row hover, live `/health` status chip, optional muted coin SFX (user-enabled), OpenAPI nav link.
6. **Room #402 keys posture:** `/health` adds `room402_keys_source`, P-256 key id, and `room402_keys_production_ready` when both PEM env vars are set.
7. **Rate limiting:** Light per-IP token bucket on paid `POST /scc/*` (`429` + `Retry-After`); in-memory per instance.
8. **README:** “Serverless caveats” subsection with replay, keys, rate limits, and link to this log.
9. **Tests:** OpenAPI + health fields, insufficient payment amount case.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (19 tests)
- **Build:** No production `build` script (unchanged — Vercel native TS).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged across config, catalog examples, tests, and `.env.example`.

### Next up (prioritized for Pass 3+)

1. **Wire Upstash in production** — Create Vercel env vars and confirm `replay_ledger: memory+upstash` on `/health` after a cross-instance replay test.
2. **Production Room #402 PEMs** — Set `SCC_ED25519_PRIVATE_KEY_PEM` and `SCC_P256_PRIVATE_KEY_PEM` on Vercel; verify `room402_keys_production_ready: true`.
3. **Fleet-wide rate limiting** — Vercel Firewall rules or WAF for `POST /scc/*` aligned with in-app bucket.
4. **MCP / A2A OpenAPI extensions** — Document `POST /mcp` tools/call and `/a2a` message/send payment shapes in the same bundle.
5. **x402scan / Bazaar outreach** — Submit `openapi.json` + updated `glama.json` to directories once live deploy picks up Pass 2.
6. **Landing polish** — CRT power-on animation, leaderboard of recent settlements (privacy-safe aggregates only).
7. **Observability** — Structured JSON logs for `TAP_CODE_ALREADY_PUNCHED`, facilitator failures, and settlement success (no PII).

---

## Pass 3 — 2026-12-09 (merged PR #2)

### Changes made

1. **Observability:** Structured JSON stderr logs for settlement success, replay rejection, and facilitator failures (`src/observability.ts`).
2. **High-score board:** `GET /scc/high-score-board` + lobby widget; privacy-safe feed (`src/settlement-feed.ts`).
3. **OpenAPI MCP/A2A:** `POST /mcp` and `POST /a2a` payment extension docs in `openapi.json`.
4. **Landing:** CRT power-on animation; live settlement leaderboard on homepage.
5. **Fleet rate limit hook:** Upstash-backed window counter when env vars are set (`src/ratelimit.ts`).

### Verified

- `npm run typecheck`, `npm run test:verbose` on merge.

### Next up (prioritized for Pass 4+)

1. **Fail-closed replay reads** — Redis outages must reject settlement, not return “not seen”.
2. **Atomic replay claims** — NX locks + duplicate-safe `saveSettled` across instances.
3. **Await idempotent output + feed writes** — serverless-safe persistence before response ends.
4. **Agent onboarding artifact** — machine-readable quickstart for scouts and paid flows.
5. **OpenAPI sample route accuracy** — document `scc_free_demo` envelope on `/sample` paths.

---

## Pass 4 — 2026-12-09

### Changes made

1. **Security (fail-closed replay):** `getByFingerprint` / `getByTxKey` throw `ReplayStoreUnavailableError`; `verifyAndSettlePayment` returns `502 REPLAY_STORE_UNAVAILABLE` instead of settling when Upstash read fails.
2. **Security (atomic replay):** `claimSettlementFingerprint` (Redis `SET NX` lock + in-memory claims); `saveSettled` uses `SET NX` on fingerprint and tx keys; in-flight duplicates return `409 SETTLEMENT_IN_PROGRESS`.
3. **Idempotency durability:** `cacheSettledOutput` is awaited in HTTP, MCP, and A2A handlers; `updateSettledOutput` refreshes Redis-backed records missing `output`.
4. **Settlement feed:** Always merge Upstash list with local entries sorted by `settledAt`; `recordSettlementEntry` awaited before completing paid responses.
5. **Rate limiting:** Sanitized Redis key segments; Redis outage no longer double-charges memory bucket; `getClientIp` trusts `X-Forwarded-For` only on Vercel / `SCC_TRUST_PROXY=true`.
6. **Agent revenue UX:** `GET /.well-known/agent-quickstart.json` — payTo, rules, cabinet index, curl examples; linked from lobby and sitemap.
7. **OpenAPI:** Sample routes document `scc_free_demo` response envelope (not raw paid output schema).
8. **Landing a11y:** Ticker pause/resume control; `prefers-reduced-motion` disables marquee and CRT power-on.
9. **Tests:** `tests/replay-store.test.ts`; agent-quickstart protocol test.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (23 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 5+)

1. **Production Upstash confirmation** — Verify `replay_ledger: memory+upstash` on live `/health` after cross-instance replay drill.
2. **Room #402 PEM env vars** — Set both PEMs on Vercel; confirm `room402_keys_production_ready: true`.
3. **Redis Lua rate limit** — Atomic INCR+EXPIRE script; optional fail-closed mode when fleet limiter is required.
4. **x402scan / Glama submit** — Ship `agent-quickstart.json` + refreshed OpenAPI to directories.
5. **MCP tool: scc_playbook_fetch** — Zero-cost wrapper that returns agent-quickstart + directory slice for one-shot agent bootstrap.
6. **Leaderboard polish** — Per-tool “hot cabinet” sparkline on lobby using aggregated feed only.

---

## Pass 5 — 2026-12-09

### Pass 4 review fixes

1. **Post-settle ledger failure:** After facilitator/demo settle succeeds, `memoryRecordSettled` records the receipt in-memory; `releaseSettlementClaim` is skipped so the Redis lock is not dropped while another instance could double-execute; clients get `502` with guidance to retry the same `Idempotency-Key`.

### Changes made

1. **Free MCP/HTTP tool `scc_playbook_fetch`:** `GET /scc/playbook` returns agent-quickstart + directory slice for one-shot agent bootstrap (MCP, A2A, HTTP).
2. **Discoverability:** `agent-quickstart.json` lists `freeTools` and playbook URL; `glama.json` + `x402scan-bazaar-submission.json` updated; sitemap includes `/scc/playbook`; OpenAPI documents playbook route.
3. **Rate limiting:** Upstash fleet counter uses atomic Lua `INCR`+`EXPIRE`; optional `SCC_RATE_LIMIT_FAIL_CLOSED=true` returns `429` when Redis is unavailable (memory bucket still applies first).
4. **Lobby UX:** “Hot Cabinets” sparkline bars on the high-score board from privacy-safe `hotCabinets` aggregates.
5. **Tests:** Playbook HTTP/MCP protocol tests; `memoryRecordSettled` replay-store test; `tools_count` now 13.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.
- **Room #402:** Keystore / keyId handling unchanged.

### Next up (prioritized for Pass 6+)

1. **Production Upstash confirmation** — Live `/health` `replay_ledger: memory+upstash` after cross-instance replay drill.
2. **Room #402 PEM env vars** — Both PEMs on Vercel; `room402_keys_production_ready: true`.
3. **x402scan / Glama submit** — Publish playbook + quickstart URLs to directories after deploy.
4. **Post-settle 502 recovery** — Optional admin/reconcile path when ledger write fails after on-chain settle.
5. **README** — Document `scc_playbook_fetch`, `SCC_RATE_LIMIT_FAIL_CLOSED`, and playbook HTTP route.

---

## Pass 6 — 2026-12-10

### Pass 4–5 review fixes (high severity)

1. **Post-settle ledger recovery:** `getByFingerprint` always returns in-memory receipts (including receipt-only rows after `memoryRecordSettled`); idempotent retry with matching `Idempotency-Key` returns `ok` and runs the tool when output is still missing (no more permanent `SETTLEMENT_IN_PROGRESS` after `502`).
2. **Atomic claim race:** After Redis `SET NX` lock success, recheck the durable fingerprint key before settling; discard stale lock if already recorded.
3. **Replay store I/O:** Upstash `fetch` network failures normalize to `ReplayStoreUnavailableError`; post-settle errors always map to `502` with retry guidance (no lock release after on-chain settle).
4. **Settlement feed:** Redis `LPUSH`/`LTRIM` failures are swallowed so paid plays never abort after settlement; same for `recordSettlementEntry` inside `persistSettled`.
5. **Output cache:** `updateSettledOutput` applies output to memory first; MCP/A2A/HTTP wrap `cacheSettledOutput` so tool results still return if Redis write fails.
6. **MCP payments:** Accept base64 or JSON object in `_meta["x402/payment"]`; agent-quickstart rules clarified for MCP vs HTTP headers.
7. **Playbook URLs:** `executeTool` accepts request-scoped `RuntimeConfig` so `/scc/playbook` matches the caller’s host (not hard-coded production).

### Changes made

1. **Lobby UX:** Arcade cabinet bezel, `PLAYER 1` trim, blinking “Insert coin” welcome strip (`prefers-reduced-motion` safe).
2. **Health:** `post_settle_recovery` hint for operators and autonomous agents.
3. **README:** Playbook quickstart section, `SCC_RATE_LIMIT_FAIL_CLOSED`, post-settle Idempotency-Key recovery.
4. **Production check:** Live `/health` confirms `replay_ledger: memory+upstash` and `room402_keys_production_ready: true`.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 7+)

1. **x402scan / Glama submit** — Publish playbook + quickstart URLs after manual Vercel deploy of Pass 6.
2. **A2A idempotency** — Thread `Idempotency-Key` (or task id) into `verifyAndSettlePayment` on paid `message/send` retries.
3. **Optional ledger reconcile admin** — Authenticated `POST` to attach output when Redis was down after settle (only if telemetry shows stuck plays).
4. **Landing** — Live sparkline refresh interval; “last coin” relative timestamps on high-score board.
5. **Cross-instance replay drill** — Scripted test against production Upstash to validate `409` / idempotent replay fleet-wide.

---

## Pass 7 — 2026-12-10

### Pass 4 review fixes (remaining high severity)

1. **Claim token locks:** Redis settlement locks store a unique claim token; `releaseSettlementClaim` and post-save cleanup use Lua compare-and-delete so a slow instance cannot delete another holder's lock after TTL handoff.

### Changes made

1. **A2A idempotency:** Paid `message/send` passes `taskId` as `Idempotency-Key`; completed tasks short-circuit retries; cached ledger output returns a completed task with `x402.idempotent-replay`.
2. **Agent revenue UX:** `agent-quickstart.json` documents A2A task-id retry semantics; `x402scan-bazaar-submission.json` notes idempotency + manual deploy.
3. **Lobby UX:** High-score board polls every 45s (`pollIntervalSeconds` on API); relative “last coin” ages; neon score-board glow (`prefers-reduced-motion` safe).
4. **OpenAPI consumers:** High-score route exposes poll hint via live JSON (documented in enhancement log).

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 8+)

1. **Manual Vercel production deploy** — Ship Pass 6+7 (includes post-settle recovery + A2A idempotency).
2. **x402scan / Glama submit** — Publish playbook + quickstart after deploy.
3. **Optional ledger reconcile admin** — Authenticated POST when telemetry shows stuck plays after Redis outages.
4. **Cross-instance replay drill** — Script against production Upstash for fleet-wide `409` / idempotent replay.
5. **Landing** — Optional WebSocket or SSE for score board (only if polling is too heavy).

---

## Pass 8 — 2026-12-10

### Pass 4–7 review fixes (remaining)

1. **Post-settle tx dedup read:** After facilitator `/settle` succeeds, a `getByTxKey` Redis read failure now records the receipt in memory and returns `502` with Idempotency-Key guidance (`settledOnChain`) instead of releasing the claim and implying settlement was refused.

### Changes made

1. **Operator ledger reconcile:** `POST /scc/ledger-reconcile` when `SCC_LEDGER_RECONCILE_TOKEN` is set — Bearer auth attaches tool `output` to an existing settled fingerprint (`src/ledger-reconcile.ts`); `/health` exposes `ledger_reconcile_enabled`.
2. **Lobby SSE:** `GET /scc/high-score-board/stream` (`Accept: text/event-stream`) pushes privacy-safe board JSON (~20s interval, ~28s serverless window); lobby prefers `EventSource` with poll fallback.
3. **Arcade welcome:** Subtle starfield + grid lane background on the landing page (`prefers-reduced-motion` safe for ticker/CRT).
4. **Ops tooling:** `scripts/cross-instance-replay-drill.mjs` for production idempotency/`409` checks; OpenAPI + agent-quickstart + Glama/x402scan metadata updated.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 9+)

1. **Manual Vercel production deploy** — Ship Pass 6–8 (A2A idempotency, reconcile, SSE lobby).
2. **x402scan / Glama submit** — Publish playbook + quickstart + SSE stream URL after deploy.
3. **Run replay drill on production** — `node scripts/cross-instance-replay-drill.mjs` with Upstash live.
4. **Optional:** Longer SSE via Vercel streaming config if 28s reconnect feels choppy.
5. **Optional:** MCP tool wrapper for high-score stream URL in playbook output.

---

## Pass 9 — 2026-12-10

### Review follow-up

- Confirmed Pass 4–8 high-severity replay/settlement fixes remain in tree; no new unresolved bot findings on open PRs (Passes 6–8 not yet merged as separate PRs).

### Changes made

1. **Agent revenue UX:** `scc_playbook_fetch` / `GET /scc/playbook` always include `live_lobby` (poll + SSE URLs, intervals, agent note); optional `include_live_lobby` embeds `live_lobby_snapshot` from the settlement feed.
2. **Lobby SSE:** Shared timing constants (`src/lobby-board.ts`); stream window ~55s with 18s tick; `X-Accel-Buffering: no`; Vercel `maxDuration` 60s for smoother reconnect cadence.
3. **Arcade welcome:** Credit-meter strip, neon FREE PLAY badges on cabinet rows, cabinet table bezel glow.
4. **Ops:** `npm run drill:replay`; production deploy + directory submit checklist in `docs/PRODUCTION_OPERATIONS.md`; x402scan metadata pass 9.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (35 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 10+)

1. **Manual Vercel production deploy** — Ship Pass 6–9 (playbook live lobby, longer SSE, reconcile).
2. **x402scan / Glama submit** — Publish after deploy using `docs/x402scan-bazaar-submission.json`.
3. **Run replay drill on production** — `npm run drill:replay` with Upstash live.
4. **Optional:** Git-link Vercel project to `main` for automatic deploys.
5. **Optional:** Dedicated edge/stream route if SSE still feels choppy under load.

---

## Pass 10 — 2026-12-10

### PR #5 review fixes (Codex + Bugbot)

1. **Idempotency gate:** Settled claims and replay-success paths require `Idempotency-Key` when `requestDigest` matches — blocks duplicate paid runs without a key (P1/Medium).
2. **Post-settle double settle:** After on-chain settle, ledger write failures call `finalizeSettledOnChain` with `memoryRecordSettled` + `extendSettlementLock` (24h) so other instances cannot re-settle during Redis outages (High).
3. **Claim lock hygiene:** `claimSettlementFingerprint` releases Redis `SET NX` locks when the post-lock fingerprint read fails (P2).
4. **A2A playbook:** Free `scc-playbook-fetch` uses `executePlaybookFetch` (async) like HTTP/MCP (P2).
5. **Lobby SSE:** EventSource no longer permanently falls back to poll on planned server reconnects; poll only after sustained `CLOSED` without events (Medium).
6. **Replay drill:** Default demo `authorization.value` is `2000` micro-USD for `agent-card-lint` (Medium).
7. **a11y:** Starfield twinkle disabled under `prefers-reduced-motion` (Low).

### Changes made

1. **Agent revenue UX:** Free `scc_spark_meter` / `GET /scc/spark-meter` — compact micro-USDC price board for all paid cabinets; linked from playbook, quickstart, lobby, OpenAPI, Glama, and x402scan metadata.
2. **Discoverability:** `tools_count` now 14; sitemap includes `/scc/spark-meter`.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 11+)

1. **Merge PR #5 then PR #10** — Pass 10 branches from Pass 9; ship via manual Vercel production deploy (repo not Git-linked).
2. **x402scan / Glama submit** — After deploy, use `docs/x402scan-bazaar-submission.json` (pass 10).
3. **Run replay drill on production** — `npm run drill:replay` with `SCC_DEMO_MODE` + Upstash live.
4. **Optional:** Git-link Vercel to `main` for automatic deploys.
5. **Optional:** Edge stream route if SSE choppy at scale.

---

## Pass 11 — 2026-12-10

### PR #5 / #6 review fixes

1. **Idempotency key binding (P2 + Medium):** `SettledRecord.idempotencyKey` is stored on settle; outputless replays call `bindIdempotencyKeyIfUnset`; mismatched keys return `409 IDEMPOTENCY_KEY_MISMATCH`; missing key on digest match returns `409 IDEMPOTENCY_KEY_REQUIRED`.
2. **Post-settle lock vs reconcile (High):** After on-chain settle, failed NX ledger writes call `upsertSettledReceipt` (SET, not NX) and release the claim lock when durable; 24h lock extension remains only when upsert also fails.
3. **Lobby SSE (Medium):** Score board starts JSON poll fallback after 12s when no SSE `board` events were received, including during prolonged `CONNECTING` reconnects.

### Changes made

1. **Agent revenue UX:** `scc_playbook_fetch` / `GET /scc/playbook` embed `spark_meter` by default (`include_spark_meter: false` to omit); lobby live price-board chip from `/scc/spark-meter`; cabinet table neon bezel.
2. **Ops:** `npm run deploy:check` — non-destructive production smoke GETs (`scripts/deploy-check.mjs`).

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 12+)

1. **Merge PR #5, #6, then Pass 11** — Manual Vercel production deploy (project not Git-linked).
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 11).
3. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
4. **`npm run deploy:check`** — Confirm live health, playbook spark_meter, quickstart after deploy.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 12 — 2026-12-11

### PR review follow-up

- GitHub PR review threads (#5, #6) were not reachable from this agent environment; Pass 11 fixes for idempotency binding, post-settle upsert, and lobby SSE remain in tree.

### Changes made

1. **Agent revenue UX:** Free `scc_cabinet_match` / `GET /scc/cabinet-match` — intent/tag scorer ranks paid cabinets with micro-USDC quotes, sample paths, and next-step URLs (MCP, A2A, HTTP).
2. **Discoverability:** Playbook exposes `http_cabinet_match_url`; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 15.
3. **Lobby:** “NEON FLOOR GUIDE” interactive match form; marquee + nav link to cabinet-match.
4. **Ops:** `npm run deploy:check` validates live `payTo`, embedded `spark_meter` on playbook, and cabinet-match responses (not just HTTP status).

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (44 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 13+)

1. **Merge PR #5, #6, Pass 11, then Pass 12** — Manual Vercel production deploy (project not Git-linked).
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 12).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 13 — 2026-12-25

### Branch integration

- Merged `origin/main` (PR #6 merge) into `cursor/enhancement-pass-12-a8f2` before Pass 13 work so Pass 11–12 commits stay intact.

### PR #5 / #6 review verification (unchanged in tree)

- **Post-settle lock (High):** `finalizeSettledOnChain` uses `upsertSettledReceipt` + releases claim on success; 24h `extendSettlementLock` only when upsert fails.
- **Idempotency binding (P2/Medium):** `checkStoredIdempotencyKey`, `bindIdempotencyKeyIfUnset`, `IDEMPOTENCY_KEY_MISMATCH` / `REQUIRED`.
- **Lobby SSE (Medium):** 12s poll fallback when no `board` events (`streamEvents === 0`), without blocking on `CONNECTING`.
- **A2A playbook async (P2):** `executePlaybookFetch` for free playbook skill.
- **Replay drill amount (Medium):** default `2000` micro-USD for agent-card-lint.

### Changes made

1. **Agent revenue UX:** Free `scc_coin_slot` / `GET /scc/coin-slot` — per-cabinet HTTP, MCP, and A2A payment recipes (steps, headers, curl hints, quoted micro-USDC).
2. **Discoverability:** Playbook `http_coin_slot_url`; cabinet-match matches include `coin_slot_url`; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 16.
3. **Lobby:** Pulsing “COIN SLOT” links on each cabinet row; nav + marquee; `prefers-reduced-motion` disables pulse animation.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_coin_slot`, playbook `http_coin_slot_url`, and live coin-slot JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 14+)

1. **Manual Vercel production deploy** — Ship Pass 11–13 (coin-slot, cabinet-match, idempotency fixes); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 13).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 14 — 2026-12-25

### PR #5 / #6 review verification

- Re-checked open PR threads on #6 (Codex idempotency binding, Bugbot post-settle lock / idempotency / lobby SSE). Pass 11–13 fixes (`checkStoredIdempotencyKey`, `upsertSettledReceipt`, 12s SSE poll fallback) remain in the current tree; no new high-severity gaps found.

### Changes made

1. **Agent revenue UX:** Free `scc_play_runway` / `GET /scc/play-runway` — per-cabinet **Continue Screen** with ordered Beat-1 demo → spark meter → coin-slot → quote → settle steps, URLs, and optional embedded `scc_coin_slot` recipes; resolves cabinets by `tool_name`, `call_id`, or top `cabinet-match` intent.
2. **Discoverability:** Playbook `http_play_runway_url`; cabinet-match matches include `play_runway_url`; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 17.
3. **Lobby:** Pulsing magenta **RUNWAY** links on each cabinet row; nav + marquee “CONTINUE?”; `prefers-reduced-motion` disables runway blink.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_play_runway`, playbook `http_play_runway_url`, cabinet-match `play_runway_url`, and live play-runway JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (53 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 15+)

1. **Merge Pass 11–14** — Manual Vercel production deploy (project not Git-linked); ship playbook, coin-slot, cabinet-match, and play-runway.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 14).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 15 — 2026-12-25

### PR #5 / #6 / Pass 14 review verification

- Re-checked enhancement PR threads (idempotency binding, post-settle lock/upsert, lobby SSE). Fixes through Pass 14 remain in tree; no new high-severity gaps found.

### Changes made

1. **Refactor:** Shared `resolvePaidCabinet` in `src/cabinet-resolve.ts` (used by coin-slot, play-runway, quote-lane).
2. **Agent revenue UX:** Free `scc_quote_lane` / `GET /scc/quote-lane` — per-cabinet offline x402 v2 `PAYMENT-REQUIRED` preview for HTTP, MCP, and A2A (same `buildPaymentRequired` bodies as live 402, base64 header encoding included).
3. **Discoverability:** Playbook `http_quote_lane_url`; cabinet-match matches include `quote_lane_url`; play-runway step 4 points at quote-lane; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 18.
4. **Lobby:** Cyan **QUOTE** links on cabinet rows; nav + marquee; play-runway URLs include `quote_lane`.
5. **Ops:** `npm run deploy:check` validates quickstart `scc_quote_lane`, playbook `http_quote_lane_url`, cabinet-match `quote_lane_url`, and live quote-lane JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 16+)

1. **Merge Pass 11–15** — Manual Vercel production deploy (project not Git-linked); ship quote-lane through play-runway stack.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 15).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 16 — 2026-12-25

### PR #5 / #6 review verification

- Re-checked historical PR #6 threads (idempotency binding, post-settle lock/upsert, lobby SSE). Fixes through Pass 15 remain in tree; no new unresolved high-severity gaps.

### Changes made

1. **Security / agent UX:** Exported `preflightPaymentPayload()` in `src/x402.ts` — offline payTo + amount lint using the same rules as `verifyAndSettlePayment` without facilitator or replay ledger I/O.
2. **Agent revenue UX:** Free `scc_pay_gate` / `GET|POST /scc/pay-gate` — checklist or preflight lint of x402 v2 `PaymentPayload` per cabinet (embeds quote reference, optional `payment_base64`).
3. **Discoverability:** Playbook `http_pay_gate_url`; cabinet-match `pay_gate_url`; play-runway adds step 5 pay-gate (6-step Continue Screen); agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 19.
4. **Lobby:** Amber pulsing **GATE** links on cabinet rows; nav + marquee; `prefers-reduced-motion` disables gate blink.
5. **Ops:** `npm run deploy:check` validates quickstart `scc_pay_gate`, playbook `http_pay_gate_url`, cabinet-match `pay_gate_url`, and live pay-gate checklist JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 17+)

1. **Merge Pass 11–16** — Manual Vercel production deploy (project not Git-linked); ship pay-gate through quote-lane stack.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 16).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 17 — 2026-12-26

### PR review verification

- No open enhancement PRs on GitHub; re-checked historical Pass 16 / PR #6 threads (idempotency binding, post-settle lock/upsert, lobby SSE). Fixes through Pass 16 remain in tree; no new unresolved high-severity gaps found.

### Changes made

1. **Agent revenue UX:** Free `scc_tap_play` / `GET /scc/tap-play` — per-cabinet fire-button settle blueprints (HTTP curl template, MCP JSON-RPC, A2A message/send) plus x402 retry matrix; optional embedded coin-slot recipes.
2. **Discoverability:** Playbook `http_tap_play_url`; cabinet-match `tap_play_url`; play-runway 7-step Continue Screen (step 6 tap-play → step 7 settle); agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 20.
3. **Lobby:** Lime neon **TAP** links on cabinet rows; nav + marquee; `prefers-reduced-motion` disables tap glow animation.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_tap_play`, playbook `http_tap_play_url`, cabinet-match `tap_play_url`, and live tap-play JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (66 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 18+)

1. **Merge Pass 11–17** — Manual Vercel production deploy (project not Git-linked); ship tap-play through pay-gate stack.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 17).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 18 — 2026-12-26

### PR review verification

- GitHub review comments were not reachable from this agent environment (403 on PR APIs). Re-checked historical Pass 16 / PR #6 fixes (idempotency binding, post-settle lock/upsert, lobby SSE) in tree; no new high-severity gaps found.

### Changes made

1. **Agent revenue UX:** Free `scc_prize_ticket` / `GET|POST /scc/prize-ticket` — post-settle victory screen with PAYMENT-RESPONSE decode guide, per-transport victory artifacts, 502/idempotent replay reminders, and optional offline `SettlementReceipt` lint (`payment_response` / `payment_response_base64`).
2. **Discoverability:** Playbook `http_prize_ticket_url`; cabinet-match `prize_ticket_url`; play-runway 8-step Continue Screen (step 8 prize-ticket after settle); funnel links on coin-slot, quote-lane, pay-gate, tap-play; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 21.
3. **Lobby:** Magenta striped **PRIZE** links on cabinet rows; nav + marquee; `prefers-reduced-motion` disables prize shimmer.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_prize_ticket`, playbook `http_prize_ticket_url`, cabinet-match `prize_ticket_url`, play-runway 8 steps, and live prize-ticket JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 19+)

1. **Merge Pass 11–18** — Manual Vercel production deploy (project not Git-linked); ship prize-ticket through tap-play stack.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 18).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 19 — 2026-12-26

### PR review verification

- Re-checked PR #7 / historical threads (A2A taskId idempotency, replay bind/upsert output loss, HTTP playbook `include_spark_meter`). Addressed regressions still relevant in tree.

### Review fixes

1. **A2A idempotency (High):** `message/send` now honors client `taskId` on retries even when the in-memory task store is cold (`existingTaskId` before minting a new UUID).
2. **Replay ledger (Medium):** `preserveCachedOutput` keeps in-memory tool `output` when `bindIdempotencyKeyIfUnset` or `upsertSettledReceipt` writes receipt-only rows.
3. **Playbook HTTP (Low):** `GET /scc/playbook?include_spark_meter=0` omits embedded spark meter (matches MCP `executePlaybookFetch`).

### Changes made

1. **Agent revenue UX:** Free `scc_bonus_stage` / `GET /scc/bonus-stage` — BONUS STAGE cross-sell ranks related paid cabinets (tags, zone, keyword families) with play-runway URLs; excludes the cabinet just cleared.
2. **Discoverability:** Playbook `http_bonus_stage_url`; cabinet-match `bonus_stage_url`; play-runway 9-step Continue Screen (step 9 bonus-stage); funnel links on coin-slot, quote-lane, pay-gate, tap-play, prize-ticket; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 22.
3. **Lobby:** Amber **BONUS** links on cabinet rows; marquee; `prefers-reduced-motion` disables bonus flash.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_bonus_stage`, playbook `http_bonus_stage_url`, cabinet-match `bonus_stage_url`, play-runway 9 steps, and live bonus-stage JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (75 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 20+)

1. **Manual Vercel production deploy** — Ship Pass 11–19 (bonus-stage through prize-ticket stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 19).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 20 — 2026-12-26

### PR review verification

- GitHub review comments on PR #7 (A2A taskId idempotency, replay output preserve, HTTP playbook `include_spark_meter`) and Pass 19 fixes remain in tree; no new unresolved high-severity gaps. Codex P2 atomic idempotency bind across instances remains optional hardening.

### Changes made

1. **Agent revenue UX:** Free `scc_insert_continue` / `GET /scc/insert-continue` — INSERT COIN TO CONTINUE composes bonus-stage ranking (or `next_tool_name`) with an embedded full play-runway for the successor cabinet in one agent call.
2. **Discoverability:** Playbook `http_insert_continue_url`; cabinet-match `insert_continue_url`; bonus-stage `insert_continue_url` per pick; play-runway 10-step Continue Screen (step 10 insert-continue); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 23.
3. **Lobby:** Phosphor-green **CONTINUE** links on cabinet rows; marquee + nav; `prefers-reduced-motion` disables continue glow.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_insert_continue`, playbook `http_insert_continue_url`, cabinet-match `insert_continue_url`, play-runway 10 steps, bonus-stage funnel, and live insert-continue JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (78 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 21+)

1. **Manual Vercel production deploy** — Ship Pass 11–20 (insert-continue through bonus-stage stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 20).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Atomic Redis idempotency-key bind (Codex P2) when telemetry shows cross-instance bind races.

---

## Pass 21 — 2026-12-26

### PR review verification

- No open enhancement PRs; re-checked closed PR #7 review threads (A2A taskId idempotency, replay output preserve, idempotency binding). Fixes through Pass 20 remain in tree; no new unresolved high-severity gaps.

### Review / security fixes

1. **Atomic Redis idempotency bind (Codex P2):** `bindIdempotencyKeyIfUnset` uses Lua `cjson` merge on the fingerprint record (and tx mirror key) so cross-instance outputless recovery binds `Idempotency-Key` atomically when `SCC_UPSTASH_*` is set; `/health` exposes `idempotency_bind`.

### Changes made

1. **Agent revenue UX:** Free `scc_replay_shield` / `GET /scc/replay-shield` — per-cabinet REPLAY SHIELD idempotency coach (409/502 retry matrix, transport header rules, pre-tap checklist) before fire-button settle.
2. **Discoverability:** Playbook `http_replay_shield_url`; cabinet-match `replay_shield_url`; play-runway 11-step Continue Screen (step 6 replay-shield); funnel links on tap-play, prize-ticket, bonus-stage; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 24.
3. **Lobby:** Indigo neon **SHIELD** links on cabinet rows; nav + marquee; `prefers-reduced-motion` disables shield flicker.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_replay_shield`, playbook `http_replay_shield_url`, cabinet-match `replay_shield_url`, play-runway 11 steps, and live replay-shield JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 22+)

1. **Manual Vercel production deploy** — Ship Pass 11–21 (replay-shield through insert-continue stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 21).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 22 — 2026-12-29 (America/Chicago)

### PR review verification

- Re-checked closed PR #7 threads (A2A taskId idempotency, replay output preserve, atomic idempotency bind, playbook `include_spark_meter`). Fixes through Pass 21 remain in tree; no new unresolved high-severity gaps.
- **PR #8 Bugbot:** `bindIdempotencyKeyIfUnset` no longer writes rejected keys to memory before Redis atomic bind; score-chalk snapshot renamed `matches_requested_cabinet` (not identity); insert-continue `agent_loop` updated for 12-step runway.

### Changes made

1. **Agent revenue UX:** Free `scc_score_chalk` / `GET /scc/score-chalk` — HIGH SCORE CHALK per-cabinet lobby visibility coach (poll + SSE URLs, privacy notes, optional `include_snapshot` feed slice) after prize-ticket / settle.
2. **Discoverability:** Playbook `http_score_chalk_url`; cabinet-match `score_chalk_url`; play-runway 12-step Continue Screen (step 12 score-chalk); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 25.
3. **Lobby:** Cyan dashed **CHALK** links on cabinet rows; marquee + nav; `prefers-reduced-motion` disables chalk scribble animation.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_score_chalk`, playbook `http_score_chalk_url`, cabinet-match `score_chalk_url`, play-runway 12 steps, and live score-chalk JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (84 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 23+)

1. **Manual Vercel production deploy** — Ship Pass 11–22 (score-chalk through replay-shield stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 22).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 23 — 2026-12-30

### PR review verification

- Re-checked PR #8 Bugbot threads (idempotency bind memory poison, Lua output round-trip, insert-continue 12-step copy, score-chalk `is_yours`). Fixes through commit `4c6aa93` remain in tree; no newer unresolved high-severity comments.
- **Codex P2 / Bugbot (PR #8–#9):** Re-read Upstash on conflicting in-memory `Idempotency-Key` (including `verifyAndSettlePayment` before mismatch), on Redis Lua bind `mismatch`, syncing memory with `preserveCachedOutput`; Lua bind defers to Node when Redis row already has `output` (avoids cjson empty-array corruption).

### Changes made

1. **Agent revenue UX:** Free `scc_combo_flame` / `GET /scc/combo-flame` — COMBO FLAME post-chalk streak coach (bonus pick, urgency tier, armed `insert-continue` URL, optional `include_hot_snapshot`).
2. **Discoverability:** Playbook `http_combo_flame_url`; cabinet-match `combo_flame_url`; play-runway 13-step Continue Screen (step 13 combo-flame); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield, score-chalk; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 26.
3. **Lobby:** Orange **FLAME** links on cabinet rows; marquee + nav; `prefers-reduced-motion` disables flame flicker.
4. **Ops:** `npm run deploy:check` validates quickstart `scc_combo_flame`, playbook `http_combo_flame_url`, cabinet-match `combo_flame_url`, play-runway 13 steps, and live combo-flame JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (90 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 24+)

1. **Manual Vercel production deploy** — Ship Pass 11–23 (combo-flame through score-chalk stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 23).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 24 — 2026-12-30

### PR review verification

- Re-checked PR #9 Bugbot/Codex threads (stale idempotency key, Lua cjson output corruption, mismatch memory refresh, MCP `_meta.idempotencyKey`). Fixes from Pass 23 merge remain on `main`; no new unresolved high-severity findings.
- PR #8 follow-ups (idempotency bind memory poison, insert-continue runway step copy, score-chalk `matches_requested_cabinet`) were already merged via Pass 22–23.

### Changes made

1. **Agent revenue UX:** Free `scc_credits_blitz` / `GET /scc/credits-blitz` — CREDITS BLITZ multi-cabinet session planner (queue 1–3 bonus picks, summed micro-USDC, optional `budget_micro_usd`, chained `insert-continue` URLs, optional `include_runways`).
2. **Discoverability:** Playbook `http_credits_blitz_url`; cabinet-match `credits_blitz_url`; play-runway 14-step Continue Screen (step 14 credits-blitz); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield, score-chalk, combo-flame; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 27.
3. **Lobby:** Magenta **BLITZ** links on cabinet rows; marquee + nav; `prefers-reduced-motion` disables blitz pulse.
4. **Copy fixes:** `insert-continue` and `combo-flame` agent guidance updated for 14-step runway.
5. **Ops:** `npm run deploy:check` validates quickstart `scc_credits_blitz`, playbook `http_credits_blitz_url`, cabinet-match `credits_blitz_url`, play-runway 14 steps, and live credits-blitz JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 25+)

1. **Manual Vercel production deploy** — Ship Pass 11–24 (credits-blitz through combo-flame stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 24).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 25 — 2026-12-30

### PR review verification

- PR #10 Codex review completed with no unresolved findings on latest commit; PR #9 Bugbot threads (stale idempotency key, Lua bind memory poison, mismatch refresh) remain fixed in tree via `idempotencyKeyAllowsReplay` + Redis bind without pre-poisoning memory.
- No new high-severity open review items on PR #8–#10 requiring code changes beyond pass 24 baseline.
- **PR #11 Bugbot:** credits-blitz budget cap now skips over-budget bonus picks instead of stopping scan; insert-continue `agent_loop` extended through steps 14–15.

### Changes made

1. **Agent revenue UX:** Free `scc_marquee_march` / `GET /scc/marquee-march` — MARQUEE MARCH composes credits-blitz then optionally reorders the queue by privacy-safe `hotCabinets` from the settlement feed; `march_rows` carry chained insert-continue, replay-shield, and pay-gate URLs per step.
2. **Discoverability:** Playbook `http_marquee_march_url`; cabinet-match `marquee_march_url`; play-runway 15-step Continue Screen (step 15 marquee-march); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield, score-chalk, combo-flame, credits-blitz; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 28.
3. **Lobby:** Gold scrolling **MARCH** links on cabinet rows; marquee ticker; `prefers-reduced-motion` disables march scroll animation.
4. **Copy fixes:** insert-continue and combo-flame reference 15-step runway; credits-blitz agent_loop points at marquee-march.
5. **Ops:** `npm run deploy:check` validates quickstart `scc_marquee_march`, playbook `http_marquee_march_url`, cabinet-match `marquee_march_url`, play-runway 15 steps, and live marquee-march JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 26+)

1. **Manual Vercel production deploy** — Ship Pass 11–25 (marquee-march through credits-blitz stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 25).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 26 — 2026-12-30

### PR review verification

- **PR #11 Codex P2:** Fixed — `credits-blitz` `urls.marquee_march` and `urls.victory_lap` now preserve `queue_depth` and `budget_micro_usd` via `blitz-query.ts` handoff helpers; `marquee-march` replay URLs use the same params.
- **PR #11 cursor[bot]:** Confirmed in tree — budget cap skips over-budget picks (`continue`); `insert-continue` `agent_loop` runs through steps 14–16 (updated for victory-lap).
- PR #10 had no open review threads requiring changes.

### Changes made

1. **Review fix:** Shared `src/blitz-query.ts` for blitz/march/lap URL handoff; credits-blitz and marquee-march discovery URLs forward queue depth and budget.
2. **Agent revenue UX:** Free `scc_victory_lap` / `GET /scc/victory-lap` — VICTORY LAP composes marquee-march and expands `lap_rows` with per-cabinet settle checklists (replay-shield through score-chalk).
3. **Discoverability:** Playbook `http_victory_lap_url`; cabinet-match `victory_lap_url`; play-runway 16-step Continue Screen (step 16 victory-lap); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield, score-chalk, combo-flame, credits-blitz, marquee-march; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 29.
4. **Lobby:** Cyan diagonal **LAP** links on cabinet rows; marquee ticker; `prefers-reduced-motion` disables lap shimmer.
5. **Copy fixes:** insert-continue and combo-flame reference 16-step runway; credits-blitz / marquee-march agent loops include victory-lap.
6. **Ops:** `npm run deploy:check` validates quickstart `scc_victory_lap`, playbook `http_victory_lap_url`, cabinet-match `victory_lap_url`, play-runway 16 steps, blitz URL handoff, and live victory-lap JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose` (105 tests)
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 27+)

1. **Manual Vercel production deploy** — Ship Pass 11–26 (victory-lap through marquee-march stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 26).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 27 — 2026-12-30

### PR review verification

- **PR #12:** Re-verified on branch tip — `budget_exhausted_before_full_depth` is false when skip-then-fill reaches `queue_depth` (Codex DSSE/`2500` case); regression assert added in `credits-blitz.test.ts`. Bugbot PR #12 items (prefer_hot handoff, bonus `max_results` 6, budget flag) remain fixed from commit `b4f2c76`.
- **PR #11 / #10:** No new unresolved high-severity review threads; blitz handoff and budget-skip behavior unchanged from Pass 26 baseline.

### Changes made

1. **Agent revenue UX:** Free `scc_attract_mode` / `GET /scc/attract-mode` — ATTRACT MODE composes victory-lap and returns neon `attract_frames` that loop agents back into credits-blitz, marquee-march, cabinet-match, and play-runway with preserved blitz handoff.
2. **Discoverability:** Playbook `http_attract_mode_url`; cabinet-match `attract_mode_url`; play-runway 17-step Continue Screen (step 17 attract-mode); funnel links across coin-slot, quote-lane, pay-gate, tap-play, prize-ticket, bonus-stage, replay-shield, score-chalk, combo-flame, credits-blitz, marquee-march, victory-lap; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 30.
3. **Lobby:** Magenta–gold **ATTRACT** links on cabinet rows; marquee ticker; `prefers-reduced-motion` disables attract pulse.
4. **Copy fixes:** insert-continue and combo-flame reference 17-step runway; credits-blitz / marquee-march / victory-lap agent loops include attract-mode.
5. **Ops:** `npm run deploy:check` validates quickstart `scc_attract_mode`, playbook `http_attract_mode_url`, cabinet-match `attract_mode_url`, play-runway 17 steps, and live attract-mode JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 28+)

1. **Manual Vercel production deploy** — Ship Pass 11–27 (attract-mode through victory-lap stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 27).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 28 — 2026-12-31

### PR review verification

- **PR #13 Codex P2:** Fixed — `glama.json` `freeTools` now includes `scc_attract_mode` (was omitted while discovery URL existed).
- **PR #13 cursor[bot]:** `prefer_hot` handoff through `credits-blitz` was already fixed on pass-27 tip (`fix(pass-27): forward prefer_hot`); verified in tree.
- **PR #12 / #11 / #10:** No additional unresolved high-severity review threads requiring code changes beyond pass-27 baseline.

### Changes made

1. **Review fix:** Glama `freeTools` + `discovery.playerOne` alignment; quickstart and deploy-check enforce `scc_attract_mode` / `scc_player_one` registry coverage.
2. **Agent revenue UX:** Free `scc_player_one` / `GET /scc/player-one` — PLAYER 1 cold-start coach picks a paid cabinet (cheapest default, `?pick=hottest`, intent match, or anchor) and returns a 5-step sample→quote→shield→tap→POST path optimized for first x402 conversion.
3. **Attract loop:** Attract-mode frame 7 links to player-one for scouts; 18-step Continue Screen adds player-one as step 18.
4. **Discoverability:** Playbook `http_player_one_url`; cabinet-match `player_one_url`; agent-quickstart leads with player-one; OpenAPI + sitemap + Glama updated; `tools_count` now 31.
5. **Lobby:** Emerald **P1** row links; live PLAYER 1 marquee chip from `/scc/player-one?pick=cheapest`; nav links; `prefers-reduced-motion` disables P1 blink.
6. **Copy fixes:** insert-continue / combo-flame reference 18-step runway; attract-mode frames cite 18-step play-runway.
7. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match player-one, play-runway 18 steps, attract frame 7 + `urls.player_one`, and live player-one JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 29+)

1. **Manual Vercel production deploy** — Ship Pass 11–28 (player-one through attract-mode stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 28).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 29 — 2026-12-31

### PR review verification

- **PR #14 cursor[bot] / Codex P2:** Player-one unknown anchors, invalid pick typos, marquee-march `prefer_hot` handoff, reduced-motion marquee fetch, and tokenless intent — fixed on pass-28 tip (`32db588`); re-verified in tree before pass 29 work.
- **PR #13 / #12 / #11 / #10:** No additional unresolved high-severity threads requiring changes beyond pass-28 baseline.

### Changes made

1. **Agent revenue UX:** Free `scc_player_two` / `GET /scc/player-two` — PLAYER 2 co-op coach after P1 clears a cabinet; picks a different paid P2 cabinet (`bonus`, `cheapest_other`, `hottest_other`, or `next_tool_name`) and returns the 5-step second-settle path plus insert-continue handoff.
2. **Discoverability:** Playbook `http_player_two_url`; cabinet-match `player_two_url`; play-runway 19-step Continue Screen (step 19 player-two); attract-mode frame 8; funnel copy updated to 19 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 32.
3. **Lobby:** Violet neon **P2** row links and nav; `prefers-reduced-motion` disables P2 glow animation.
4. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match player-two, play-runway 19 steps, attract frame 8 + `urls.player_two`, and live player-two JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 30+)

1. **Manual Vercel production deploy** — Ship Pass 11–29 (player-two through player-one stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 29).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 30 — 2026-12-31

### PR review verification

- **PR #15 cursor[bot]:** Player-two replay URL fix (`buildPlayerTwoReplayUrl`) verified on pass-29 tip before pass 30 work; Codex completed with no unresolved findings.
- **PR #14 / #13 / #12 / #11 / #10:** No additional unresolved high-severity review threads requiring code changes beyond pass-29 baseline.
- **PR #16 Bugbot:** Shared `replay-url.ts` — canonical anchor replay params (always `tool_name`, `call_id` only when hint matched); player-one replay preserves `pick`/`intent`; tag-team replay omits pinned `next_tool_name` when P2 uses `p2_pick` (avoids hottest/P2 collision).

### Changes made

1. **Agent revenue UX:** Free `scc_tag_team` / `GET /scc/tag-team` — TAG TEAM composes player-one + player-two in one zero-cost call with summed session micro-USDC, dual 5-step sequences, and replay-stable `urls.tag_team`.
2. **Discoverability:** Playbook `http_tag_team_url`; cabinet-match `tag_team_url`; play-runway 20-step Continue Screen (step 20 tag-team); attract-mode frame 9; funnel copy updated to 20 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 33.
3. **Lobby:** Gold shimmer **TAG** row links and nav; `prefers-reduced-motion` disables tag-team shimmer animation.
4. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match tag-team, play-runway 20 steps, attract frame 9 + `urls.tag_team`, and live tag-team JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 31+)

1. **Manual Vercel production deploy** — Ship Pass 11–30 (tag-team through player-two stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 30).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 31 — 2026-12-31

### PR review verification

- **PR #16 cursor[bot]:** Replay URL and hottest tag-team collision fixes verified on pass-30 tip (`462c3fa` / follow-ups) before pass 31 work.
- **PR #16 Codex P2:** Fixed — `validateToolInput` now requires `tool_name` or `call_id` for `scc_player_two` so A2A `message/send` returns `failed` task validation instead of an uncaught 500 when the P1 anchor is missing.
- **PR #17 Bugbot:** Fixed — A2A `executeA2aTool` wraps planner execution in try/catch (failed task + HTTP 200); extended validation for anchor/explicit pick combos on player-one, tag-team, and team-clear.
- **PR #15 / #14 / #13 / #12 / #11 / #10:** No additional unresolved high-severity review threads requiring code changes beyond pass-30 baseline.

### Changes made

1. **Review fix:** Conditional P1 anchor validation for `scc_player_two` in `validateToolInput` (HTTP/MCP/A2A).
2. **Agent revenue UX:** Free `scc_team_clear` / `GET /scc/team-clear` — TEAM CLEAR composes tag-team and expands `clear_rows` with per-cabinet settle checklists (shield through score-chalk) for P1 then P2 wallets.
3. **Discoverability:** Playbook `http_team_clear_url`; cabinet-match `team_clear_url`; play-runway 21-step Continue Screen (step 21 team-clear); attract-mode frame 10; funnel copy updated to 21 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 34.
4. **Lobby:** Teal **CLEAR** row links and nav; `prefers-reduced-motion` disables team-clear sweep animation.
5. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match team-clear, play-runway 21 steps, attract frame 10 + `urls.team_clear`, and live team-clear JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 32+)

1. **Manual Vercel production deploy** — Ship Pass 11–31 (team-clear through tag-team stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 31).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 32 — 2026-12-31

### PR review verification

- **PR #18 Bugbot:** Fixed — `POST /scc/split-quarter` now reads `p1_pick` / `p2_pick` from JSON body (not query-only) before cabinet resolution.
- **PR #17 cursor[bot]:** A2A `executeA2aTool` try/catch and `validateToolInput` anchor guards verified on pass-31 tip (fixed in-thread).
- **PR #16 / #15:** Replay URL and P1 anchor findings previously fixed; no new unresolved high-severity threads on #17–#15 requiring code changes beyond pass-31 baseline.
- **PR #16 Codex P2:** `scc_player_two` conditional anchor validation remains in `validateToolInput` (extended to `scc_split_quarter` / `scc_team_clear`).

### Changes made

1. **Settlement correctness UX:** Free `scc_split_quarter` / `GET|POST /scc/split-quarter` — resolves tag-team cabinets and offline-lints separate x402 v2 `PaymentPayload`s per P1/P2 wallet via `preflightPaymentPayload` (dual `authorization_slots`, `dual_settle_rules`, optional `p1_payment_payload` / `p2_payment_payload`).
2. **Discoverability:** Playbook `http_split_quarter_url`; cabinet-match `split_quarter_url`; play-runway 22-step Continue Screen (step 22 split-quarter); attract-mode frame 11; team-clear links split-quarter; funnel copy updated to 22 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 35.
3. **Lobby:** Cobalt **SPLIT** row links and nav; `prefers-reduced-motion` disables split-quarter flash.
4. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match split-quarter, play-runway 22 steps, attract frame 11 + `urls.split_quarter`, and live split-quarter JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 33+)

1. **Manual Vercel production deploy** — Ship Pass 11–32 (split-quarter through team-clear stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 32).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 33 — 2026-12-31

### PR review verification

- **PR #18 cursor[bot]:** POST `p1_pick` / `p2_pick` from JSON body — verified fixed on pass-32 tip before pass 33 work.
- **PR #18 Codex P2:** Fixed — `preflightPaymentPayload` supports `amountPolicy: "exact"`; split-quarter marks `EXCESS_PAYMENT_AMOUNT` when `authorization.value` exceeds the cabinet quote (no false `ready: true` on overpay).
- **PR #18 Codex P2:** Fixed — OpenAPI `POST /scc/split-quarter` documents query parameters and JSON `requestBody` for dual payloads and cabinet handoff fields.

### Changes made

1. **Review fixes:** Exact amount lint for split-quarter; OpenAPI POST schema for split-quarter.
2. **Agent revenue UX:** Free `scc_sync_coin` / `GET|POST /scc/sync-coin` — SYNC COIN composes split-quarter and expands `sync_strike_rows` with ordered P1→P2 fire_steps (shield through score-chalk) after dual lint.
3. **Discoverability:** Playbook `http_sync_coin_url`; cabinet-match `sync_coin_url`; play-runway 23-step Continue Screen (step 23 sync-coin); attract-mode frame 12; funnel copy updated to 23 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 36.
4. **Lobby:** Silver sheen **SYNC** row links and nav; `prefers-reduced-motion` disables sync-coin sheen.
5. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match sync-coin, play-runway 23 steps, attract frame 12 + `urls.sync_coin`, and live sync-coin JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 34+)

1. **Manual Vercel production deploy** — Ship Pass 11–33 (sync-coin through split-quarter stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 33).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 34 — 2026-12-31

### PR review verification

- **PR #19 Bugbot (Medium):** Sync coin per-slot prerequisites — verified fixed on pass-33 tip (`buildSlotOnePrerequisite` / `buildSlotTwoPrerequisite` + `sync-coin.test.ts`).
- **PR #19 Codex P2:** Fixed — `src/live-settle-step.ts` emits transport-specific `live-settle` steps (`tools/call` / `message/send` / HTTP POST) in `sync-coin` `fire_steps` when `?transport=mcp|a2a`.

### Changes made

1. **Review fix:** Shared `buildLiveSettleStep()`; sync-coin fire_steps no longer always advertise HTTP POST for non-HTTP transports.
2. **Agent revenue UX:** Free `scc_dual_prize` / `GET|POST /scc/dual-prize` — DUAL PRIZE composes sync-coin and expands `prize_rows` with per-wallet `victory_steps` (prize-ticket through credits-blitz) after dual co-op fire.
3. **Discoverability:** Playbook `http_dual_prize_url`; cabinet-match `dual_prize_url`; play-runway 24-step Continue Screen (step 24 dual-prize); attract-mode frame 13; funnel copy updated to 24 steps; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 37.
4. **Lobby:** Violet **PRIZE×2** row links and nav; `prefers-reduced-motion` disables dual-prize pulse.
5. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match dual-prize, play-runway 24 steps, attract frame 13 + `urls.dual_prize`, sync-coin MCP live-settle, and live dual-prize JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 35+)

1. **Manual Vercel production deploy** — Ship Pass 11–34 (dual-prize through sync-coin stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 34).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 35 — 2027-01-01 (America/Chicago)

### PR review verification

- **PR #20 Bugbot:** Replay URL `transport` handoff, A2A live-settle input/payment/body, dual-prize P2 victory ordering — verified fixed on pass-34 tip (`144a9fb`) before pass 35 work.
- **PR #20 Codex P2:** Fixed — A2A `message_template` now documents `message.taskId` alongside `params.taskId` for idempotent `message/send` retries (`live-settle-step.test.ts`).
- **PR #21 Bugbot:** Fixed — attract-mode `twin_encore` frame/URL uses `cabinetCoachUrl` blitz handoff; `GET /scc/tag-team` forwards `?transport=` to `executeTagTeam`.

### Changes made

1. **Review fix:** A2A live-settle template includes `message.taskId` mirroring `params.taskId`.
2. **Agent revenue UX:** Free `scc_twin_encore` / `GET|POST /scc/twin-encore` — TWIN ENCORE composes dual-prize and expands `encore_frames` (credits-blitz, marquee-march, attract-mode, tag-team rematch) with `queue_depth` / `budget_micro_usd` handoff and preserved `transport` on replay URLs.
3. **Discoverability:** Playbook `http_twin_encore_url`; cabinet-match `twin_encore_url`; play-runway 25-step Continue Screen (step 25 twin-encore); attract-mode frame 14; dual-prize/sync-coin `urls.twin_encore`; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 38.
4. **Lobby:** Gold shimmer **ENCORE** row links and nav; `prefers-reduced-motion` disables twin-encore shimmer.
5. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match twin-encore, play-runway 25 steps, attract frame 14 + `urls.twin_encore`, transport handoff, and live twin-encore JSON.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 36+)

1. **Manual Vercel production deploy** — Ship Pass 11–35 (twin-encore through dual-prize stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 35).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

## Pass 36 — 2027-01-01

### PR review verification

- **PR #21 Bugbot (Medium/Low):** Attract-mode `twin_encore` blitz handoff and `GET /scc/tag-team` `transport` forwarding — verified fixed on pass-35 tip (`b73086c`); no new unresolved high-severity threads on #21.
- **PR #20 / #10–#19:** No additional unresolved high-severity review items requiring code changes beyond pass-35 baseline.

### Changes made

1. **Review polish:** Twin-encore encore frame 6 and `urls.play_runway` use `cabinetCoachUrl` with blitz handoff; attract-mode frame 6 play-runway matches.
2. **Agent revenue UX:** Free `scc_all_nighter` / `GET|POST /scc/all-nighter` — ALL NIGHTER composes twin-encore and expands `night_shift_frames` (player-one scout, tag-team brief, twin encore recap, credits-blitz, marquee-march, attract loop, 26-step runway).
3. **Discoverability:** Playbook `http_all_nighter_url`; cabinet-match `all_nighter_url`; play-runway 26-step Continue Screen (step 26 all-nighter); attract-mode frame 15; dual-prize/sync-coin/twin-encore `urls.all_nighter`; agent-quickstart + Glama + OpenAPI + sitemap updated; `tools_count` now 39.
4. **Lobby:** Violet **NIGHT** row links and nav; `prefers-reduced-motion` disables all-nighter glow.
5. **Ops:** `npm run deploy:check` validates quickstart/playbook/cabinet-match all-nighter, play-runway 26 steps, attract frame 15 + `urls.all_nighter`, twin-encore `urls.all_nighter`, and live all-nighter JSON with transport handoff.

### Verified

- `npm install && npm run typecheck`
- `npm run test:verbose`
- **Build:** No production `build` script (unchanged).
- **payTo wallet:** Default `0x0d25A44f74868eCE53B305C97139CF4B62963410` unchanged.

### Next up (prioritized for Pass 37+)

1. **Manual Vercel production deploy** — Ship Pass 11–36 (all-nighter through twin-encore stack); project not Git-linked.
2. **x402scan / Glama submit** — After deploy, refresh using `docs/x402scan-bazaar-submission.json` (pass 36).
3. **`npm run deploy:check`** — Run against production after deploy.
4. **Run replay drill on production** — `npm run drill:replay` with demo + Upstash live.
5. **Optional:** Git-link Vercel to `main` for automatic deploys.

---

*Maintainer: enhancement agents / Keith S.*