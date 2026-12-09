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

*Maintainer: enhancement agents / Keith S.*