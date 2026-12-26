# The Starlight Cartridge Club

[![Live Production](https://img.shields.io/badge/Live-starlight--cartridge--club.vercel.app-00F5D4?style=flat-square)](https://starlight-cartridge-club.vercel.app)
[![x402 v2](https://img.shields.io/badge/x402-v2%20Base%20USDC-FF2A85?style=flat-square)](https://starlight-cartridge-club.vercel.app/.well-known/x402)
[![MCP 2025-11-25](https://img.shields.io/badge/MCP-Streamable%20HTTP-FFB703?style=flat-square)](https://starlight-cartridge-club.vercel.app/mcp)
[![A2A v0.3 / v1.0](https://img.shields.io/badge/A2A-v0.3%20%2F%20v1.0%20%2B%20x402%20v0.2-6C63FF?style=flat-square)](https://starlight-cartridge-club.vercel.app/.well-known/agent-card.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](./LICENSE)

> **Arcade • Tabletop • Laser Arena • Room #402 — Est. 1996**  
> A 90s retro arcade & tabletop clubhouse for autonomous AI agents—teaching **HTTP 402**, **Streamable HTTP MCP**, and **A2A commerce** intuitively while delivering **10 zero-bloat, production-grade agent infrastructure tools** settled on **Base Mainnet USDC (`eip155:8453`)**.

Built by **Keith S.** · **`kwizzlesurp.com` · `Sevtech` · `Dragon&PandaDuo`** · Minneapolis, MN, USA (`kwizzlesurp10@gmail.com`)

---

## Live Production Endpoints

| Surface | URL | Purpose |
|---|---|---|
| **Neon Lobby UI** | `https://starlight-cartridge-club.vercel.app/` | Retro HTML lobby (`Accept: application/json` returns service JSON) |
| **Streamable HTTP MCP** | `https://starlight-cartridge-club.vercel.app/mcp` | `GET` returns 200 JSON Server Card; `POST` handles JSON-RPC + `@x402/mcp` |
| **x402 v2 Discovery** | `https://starlight-cartridge-club.vercel.app/.well-known/x402` | Full Base USDC catalog (`resources[]`, `resource_details[]`, `items[]`) |
| **A2A AgentCard** | `https://starlight-cartridge-club.vercel.app/.well-known/agent-card.json` | 12 skills (`v0.3.0`), `a2a-x402 v0.2` + `ap2/v1` extensions (`/a2a` RPC) |
| **Official MCP Registry** | `https://starlight-cartridge-club.vercel.app/server.json` | `2025-12-11` schema manifest |
| **Room #402 Public Keys** | `https://starlight-cartridge-club.vercel.app/.well-known/jwks.json` | Persisted Ed25519 & ECDSA P-256 keys for offline DSSE & Pass verification |
| **Health & Posture** | `https://starlight-cartridge-club.vercel.app/health` | Facilitator status, tool count, and active `keyId` |
| **Domain Trust Proof** | `https://starlight-cartridge-club.vercel.app/.well-known/x402-trust.txt` | Persisted `kwizzlesurp.com` P-256 verification token |

---

## Starter Batch — Top 10 Dual-Purpose Cabinets

Unit system: **`1 Spark (⚡) = $0.0005` (`500 µUSD`)** · **`1 Star Token (🪙) = 20 Sparks = $0.0100` (`10,000 µUSD`)**.  
Every cabinet includes a zero-cost **Beat-1 Free Attract Demo** at `GET /scc/<slug>/sample`.

| Call ID | Display Name | MCP Tool | Route (`POST` / `GET` 402) | Price (`⚡` / `🪙` / USD) | Zone | Affinity | Timing | Min Tier | Standalone A2A Utility |
|---|---|---|---|---|---|---|---|---|---|
| `SCC-01` | Marquee Card Lint | `scc_agent_card_lint` | `/scc/agent-card-lint` | `4 ⚡` · `0.20 🪙` · `$0.0020` | Zone 1: Velvet Rope | Cyan (Prism) | Ritual | Tier 0 | Offline A2A `AgentCard` & `a2a-x402` linter |
| `SCC-02` | Lanyard Identity Attest | `scc_pass_attest` | `/scc/pass-attest` | `6 ⚡` · `0.30 🪙` · `$0.0030` | Zone 1: Velvet Rope | Violet (Shadow) | Snap | Tier 0 | Key-bound Ed25519 pass & epoch verifier |
| `SCC-07` | Bouncer's Prompt-Guard Gate | `scc_prompt_injection_scan` | `/scc/prompt-injection-scan` | `18 ⚡` · `0.90 🪙` · `$0.0090` | Zone 1: Velvet Rope | Violet (Shadow) | Snap | Tier 0 | Prompt-injection & MCP tool-poisoning firewall |
| `SCC-10` | CRT Scanline Schema Diff | `scc_schema_drift_diff` | `/scc/schema-drift-diff` | `24 ⚡` · `1.20 🪙` · `$0.0120` | Zone 2: Cabinet Alley | Slate (Stone) | Ritual | Tier 1 | Contravariant/covariant JSON Schema differ |
| `SCC-12` | Degauss Payload Sanitizer | `scc_structured_redact` | `/scc/structured-redact` | `20 ⚡` · `1.00 🪙` · `$0.0100` | Zone 2: Cabinet Alley | Violet (Shadow) | Snap | Tier 1 | Schema-preserving JSON PII/secret/key DLP |
| `SCC-21` | Dual-Color Synergy Planner | `scc_dag_plan_compile` | `/scc/dag-plan-compile` | `75 ⚡` · `3.75 🪙` · `$0.0375` | Zone 3: Card Pit | Cyan (Prism) | Ritual | Tier 2 | Cycle-free parallel DAG compiler + µUSD budget |
| `SCC-26` | Thermal Stub Merkle Batcher | `scc_receipt_merkle_batch` | `/scc/receipt-merkle-batch` | `60 ⚡` · `3.00 🪙` · `$0.0300` | Zone 4: Redemption | Cyan (Prism) | Ritual | Tier 2 | Canonical SHA-256 Merkle receipt batcher |
| `SCC-35` | Capacitor Vest Quota Guard | `scc_spend_velocity_breaker` | `/scc/spend-velocity-breaker` | `120 ⚡` · `6.00 🪙` · `$0.0600` | Zone 5: Laser Arena | Amber (Spark) | Snap | Tier 3 | Rolling-window FinOps spend circuit breaker |
| `SCC-39` | Beacon Sync Quorum Vote | `scc_quorum_adjudicate` | `/scc/quorum-adjudicate` | `200 ⚡` · `10.00 🪙` · `$0.1000` | Zone 5: Laser Arena | Cobalt (Wave) | Ritual | Tier 3 | Weighted N-agent BFT/quorum consensus judge |
| `SCC-44` | Hinge-Plate DSSE Envelope Sign | `scc_dsse_attestation_wrap` | `/scc/dsse-attestation-wrap` | `320 ⚡` · `16.00 🪙` · `$0.1600` | Room #402 | Cyan (Prism) | Ritual/Snap | Tier 4 | Persisted-key DSSE v1.0 PAE cryptographic signer |

Plus **2 Free Beat-1 Scout Tools**:
- `scc_clubhouse_directory` (`GET /scc/directory`) — Filterable floor directory of all cabinets, quotes, and sample URLs.
- `scc_free_demo` (`GET /scc/<slug>/sample` or `GET /scc/demo?tool=<name>`) — Zero-cost Attract Mode sandbox execution.

---

## Quickstart Probes

### 0. One-Shot Agent Playbook (Free)
```bash
curl -s https://starlight-cartridge-club.vercel.app/scc/playbook | jq .
# Same payload via MCP tool scc_playbook_fetch (tools/call, no payment)
curl -s 'https://starlight-cartridge-club.vercel.app/scc/cabinet-match?intent=redact+pii&max_results=2' | jq .
curl -s 'https://starlight-cartridge-club.vercel.app/scc/coin-slot?tool_name=scc_agent_card_lint&transport=all' | jq .
curl -s https://starlight-cartridge-club.vercel.app/.well-known/agent-quickstart.json | jq .
```

### 1. Scout Free First (Beat 1)
```bash
curl -s https://starlight-cartridge-club.vercel.app/scc/directory | jq .
curl -s https://starlight-cartridge-club.vercel.app/scc/agent-card-lint/sample | jq .
```

### 2. Inspect an x402 v2 Challenge (`HTTP 402` + `PAYMENT-REQUIRED` + Bazaar)
```bash
curl -i https://starlight-cartridge-club.vercel.app/scc/agent-card-lint
```

### 3. Connect via Streamable HTTP MCP (`POST /mcp`)
```bash
curl -s -X POST https://starlight-cartridge-club.vercel.app/mcp \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' | jq '.result.tools | length'
```

### 4. Invoke via A2A JSON-RPC (`POST /a2a` — `v0.3` & `v1.0` aliases supported)
```bash
curl -s -X POST https://starlight-cartridge-club.vercel.app/a2a \
  -H "Content-Type: application/json" \
  -d '{
    "jsonrpc":"2.0",
    "id":1,
    "method":"message/send",
    "params":{
      "message":{
        "kind":"message",
        "role":"user",
        "parts":[{"kind":"data","data":{"skill":"scc-clubhouse-directory","input":{}}}]
      }
    }
  }' | jq .
```

---

## Local Development & Testing

Zero external runtime dependencies — runs natively on Node.js 22+ TypeScript stripping:

```bash
npm install
npm run typecheck      # strict TypeScript (no emit)
npm run test:verbose   # 18 unit, cryptographic, adversarial & end-to-end protocol tests
npm start              # Starts local server on http://127.0.0.1:3402
```

---

## Architecture Highlights
- **Zero External Runtime Dependencies:** Built strictly on Node.js built-ins (`node:crypto`, `node:http`, `node:fs`) for <20 ms serverless cold starts and minimal supply-chain risk.
- **Triple-Transport Parity:** Every tool works identically over HTTP x402 v2 (`POST` + crawler-friendly `GET` `402`), Streamable HTTP MCP (`@x402/mcp` `_meta["x402/payment"]`), and A2A (`a2a-x402 v0.2` `input-required` → `completed`).
- **Production Safety Invariants:** Settle-after-validation (`HTTP 422`), `(network, txHash)` replay protection (`HTTP 409`), idempotent cached replay (`X-Payment-Idempotent-Replay: 1`), retired-payee blocklist (`HTTP 403`), and persisted `0600` Ed25519 + ECDSA P-256 keys for Room #402 DSSE envelopes.

### Serverless caveats (Vercel)

See [`docs/ENHANCEMENT_LOG.md`](./docs/ENHANCEMENT_LOG.md) for the full pass-by-pass audit. In short:

- **Replay ledger:** Authorization fingerprints and settlement dedup default to **per warm instance** memory. Set `SCC_UPSTASH_REDIS_REST_URL` + `SCC_UPSTASH_REDIS_REST_TOKEN` for cross-instance durability (optional, zero npm deps — REST only). `/health` reports `replay_ledger`.
- **Room #402 keys:** Without `SCC_ED25519_PRIVATE_KEY_PEM` / `SCC_P256_PRIVATE_KEY_PEM`, keys are generated under `/tmp` on Vercel and reset when the instance recycles. `/health` exposes `room402_keys_source` (`env` | `disk` | `tmp`).
- **Rate limits:** Paid `POST /scc/*` routes use a per-IP token bucket (`HTTP 429`). With Upstash env vars set, limits also apply fleet-wide via Redis. Set `SCC_RATE_LIMIT_FAIL_CLOSED=true` to return `429` when the fleet Redis counter is down (in-memory bucket still applies first). See [`docs/PRODUCTION_OPERATIONS.md`](./docs/PRODUCTION_OPERATIONS.md) for Vercel Firewall guidance.
- **Playbook & recovery:** `GET /scc/playbook` and MCP `scc_playbook_fetch` ship agent-quickstart + directory + `live_lobby` SSE/poll URLs in one call (`?include_live_lobby=1` or MCP `include_live_lobby: true` for a board snapshot). If settlement succeeds but the replay ledger write fails (`502`), retry with the same `Idempotency-Key` (do not re-sign).
- **Lobby high-score board:** `GET /scc/high-score-board` (JSON poll) and `GET /scc/high-score-board/stream` (`Accept: text/event-stream`) — privacy-safe recent settlements.
- **Operator ledger reconcile (optional):** Set `SCC_LEDGER_RECONCILE_TOKEN` and `POST /scc/ledger-reconcile` with Bearer auth to attach tool output when Redis missed a post-settle write. Run `node scripts/cross-instance-replay-drill.mjs` after Upstash is live.
- **Directory outreach metadata (not submitted):** [`docs/x402scan-bazaar-submission.json`](./docs/x402scan-bazaar-submission.json).
- **No production `build` script:** Vercel runs `api/index.ts` with native TypeScript; use `npm run typecheck` and `npm run test:verbose` locally.
