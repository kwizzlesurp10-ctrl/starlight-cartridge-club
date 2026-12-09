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
4. **Cross-instance replay test:** Pay once on instance A (any paid `POST /scc/*` or MCP/A2A with demo or live payment). Re-submit the **same** payment signature from another region/request → expect `409` + `TAP_CODE_ALREADY_PUNCHED` even if the second request hits a cold instance (after Redis propagation).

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

## payTo wallet (do not change)

Default seller wallet remains `0x0d25A44f74868eCE53B305C97139CF4B62963410` unless explicitly overridden via `X402_PAY_TO` (not recommended for production catalog parity).