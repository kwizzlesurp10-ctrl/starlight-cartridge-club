# Production operations (Keith / Vercel)

Repo-side code for Pass 3 supports optional Upstash and documents what to configure on **starlight-cartridge-club** in Vercel. This file does not change production for you.

## Upstash Redis (durable replay + fleet rate limits + high-score feed)

1. Create an [Upstash Redis](https://upstash.com) database (REST API enabled).
2. In Vercel → Project → Settings → Environment Variables (Production + Preview as needed), set:
   - `SCC_UPSTASH_REDIS_REST_URL` — REST URL (no trailing slash required)
   - `SCC_UPSTASH_REDIS_REST_TOKEN` — REST token
3. Redeploy. Confirm on `GET /health`:
   - `replay_ledger`: `"memory+upstash"`
   - `upstash_replay_configured`: `true`
   - `rate_limit_backend`: `"memory+upstash"`
4. **Cross-instance replay test:** Run `node scripts/cross-instance-replay-drill.mjs --base https://starlight-cartridge-club.vercel.app` (requires `SCC_DEMO_MODE=true` on the target for the bundled demo payment). Or pay once manually, then re-submit the **same** payment signature → expect `409` + `TAP_CODE_ALREADY_PUNCHED` on a cold instance after Redis propagation.

Keys used (prefix `scc:`): `replay:fp:*`, `replay:tx:*`, `rl:*` (per-IP minute windows), `settlement-feed` (lobby board).

## Room #402 signing keys (production-ready DSSE)

1. Generate or export PEM private keys for Ed25519 and ECDSA P-256 (offline).
2. Set on Vercel:
   - `SCC_ED25519_PRIVATE_KEY_PEM`
   - `SCC_P256_PRIVATE_KEY_PEM`
3. Confirm `GET /health`:
   - `room402_keys_production_ready`: `true`
   - `room402_ed25519_keys_source` and `room402_p256_keys_source`: `"env"`

Without these, keys live under `/tmp` per instance and **reset on recycle** — fine for demos, not for stable `keyId` in receipts.

## Fleet-wide rate limiting (Vercel Firewall)

In-app limits (`POST /scc/*`, ~40/min/IP) are per warm instance unless Upstash is wired (see above).

For defense in depth on Keith's Vercel project:

1. Vercel → Project → Firewall → add a rule targeting `POST` paths matching `/scc/*` (exclude `GET` 402 crawlers and `/scc/directory`, `/scc/high-score-board`, `*/sample`).
2. Align threshold with ~40 requests/minute per client IP (or stricter for abuse).
3. Return `429` with `Retry-After` where possible.

## Observability

Structured JSON lines are written to **stderr** (Vercel function logs):

| `event` | When |
|---------|------|
| `settlement_success` | New settlement recorded (no payer address) |
| `settlement_replay_rejected` | `TAP_CODE_ALREADY_PUNCHED` |
| `facilitator_verify_failed` | Facilitator `/verify` rejection |
| `facilitator_settle_failed` | Facilitator `/settle` failure |
| `facilitator_unreachable` | Network error to facilitator |

Filter in Vercel Logs with `svc":"starlight-cartridge-club"`.

| `ledger_reconcile_success` | Operator attached output via `POST /scc/ledger-reconcile` |

## Ledger reconcile (optional, operator-only)

When telemetry shows `receipt` rows without `output` fleet-wide after a Redis outage (rare after Pass 6+):

1. Set `SCC_LEDGER_RECONCILE_TOKEN` on Vercel (long random secret).
2. Confirm `/health` → `ledger_reconcile_enabled: true`.
3. `POST /scc/ledger-reconcile` with `Authorization: Bearer <token>` and JSON `{ fingerprint, requestDigest, output }` matching the stuck play.

Clients should still prefer Idempotency-Key retries; reconcile is for cases where output never reached durable storage.

## payTo wallet (do not change)

Default seller wallet remains `0x0d25A44f74868eCE53B305C97139CF4B62963410` unless explicitly overridden via `X402_PAY_TO` (not recommended for production catalog parity).

## Manual Vercel production deploy (repo not Git-linked)

After merging enhancement PRs to `main` on GitHub:

1. Pull `main` locally (or use the merged commit SHA).
2. From the project root: `npx vercel --prod` (or Keith's existing deploy flow) targeting **starlight-cartridge-club**.
3. Confirm `GET https://starlight-cartridge-club.vercel.app/health` shows expected fields (`replay_ledger`, `room402_keys_production_ready`, `ledger_reconcile_enabled` if configured).
4. Smoke the lobby: `/` high-score board should prefer SSE (`/scc/high-score-board/stream`) with ~55s reconnect windows (Pass 9+).

## Directory submission (x402scan / Glama) — after deploy

Ship these public URLs (also catalogued in `docs/x402scan-bazaar-submission.json` and `glama.json`):

| Artifact | URL |
|----------|-----|
| x402 discovery | `/.well-known/x402` |
| OpenAPI | `/.well-known/openapi.json` |
| Agent quickstart | `/.well-known/agent-quickstart.json` |
| Free playbook | `/scc/playbook` |
| MCP card | `/mcp` |
| High-score SSE | `/scc/high-score-board/stream` (`Accept: text/event-stream`) |

Submit or refresh listings on [Glama](https://glama.ai) (manifest at `/glama.json`) and x402scan/Bazaar using the prepared metadata file. Note **manual deploy** in reviewer notes until the Vercel project is Git-linked.

## Cross-instance replay drill (production)

When Upstash env vars are live on production:

```bash
npm run drill:replay -- --base https://starlight-cartridge-club.vercel.app
```

Requires `SCC_DEMO_MODE=true` on the target for bundled demo payments. Expect `409 TAP_CODE_ALREADY_PUNCHED` when reusing a spent signature with a fresh Idempotency-Key.

## Post-deploy smoke (read-only)

```bash
npm run deploy:check
# or: BASE_URL=https://your-preview.vercel.app npm run deploy:check
```

Checks `/health`, agent-quickstart, `/scc/spark-meter`, and `/scc/playbook` (expects embedded `spark_meter` after Pass 11+).