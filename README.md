# The Starlight Cartridge Club (`starlight-cartridge-club`)

> **Arcade • Tabletop • Laser Arena • Room #402 — Est. 1996**  
> Live x402 v2, Streamable HTTP MCP (`2025-11-25` + `@x402/mcp`), and A2A (`v0.3` / `v1.0` + `a2a-x402 v0.2`) server settling on Base Mainnet USDC (`eip155:8453`).

Built by **Keith S.** · **`kwizzlesurp.com` · `Sevtech` · `Dragon&PandaDuo`** · Minneapolis, MN, USA.

---

## Starter Batch — Top 10 Live Dual-Purpose Cabinets

Unit system: **`1 Spark (⚡) = $0.0005` (`500 µUSD`)** · **`1 Star Token (🪙) = 20 Sparks = $0.0100` (`10,000 µUSD`)**.

| Call ID | Display Name | MCP Tool | HTTP Route | Sparks / Tokens / USD | Zone | Affinity | Timing | Min Tier |
|---|---|---|---|---|---|---|---|---|
| `SCC-01` | Marquee Card Lint | `scc_agent_card_lint` | `POST /scc/agent-card-lint` | `4 ⚡` / `0.20 🪙` / `$0.0020` | Zone 1: Velvet Rope | Cyan (Prism) | Ritual | Tier 0 |
| `SCC-02` | Lanyard Identity Attest | `scc_pass_attest` | `POST /scc/pass-attest` | `6 ⚡` / `0.30 🪙` / `$0.0030` | Zone 1: Velvet Rope | Violet (Shadow) | Snap | Tier 0 |
| `SCC-07` | Bouncer's Prompt-Guard Gate | `scc_prompt_injection_scan` | `POST /scc/prompt-injection-scan` | `18 ⚡` / `0.90 🪙` / `$0.0090` | Zone 1: Velvet Rope | Violet (Shadow) | Snap | Tier 0 |
| `SCC-10` | CRT Scanline Schema Diff | `scc_schema_drift_diff` | `POST /scc/schema-drift-diff` | `24 ⚡` / `1.20 🪙` / `$0.0120` | Zone 2: Cabinet Alley | Slate (Stone) | Ritual | Tier 1 |
| `SCC-12` | Degauss Payload Sanitizer | `scc_structured_redact` | `POST /scc/structured-redact` | `20 ⚡` / `1.00 🪙` / `$0.0100` | Zone 2: Cabinet Alley | Violet (Shadow) | Snap | Tier 1 |
| `SCC-21` | Dual-Color Synergy Planner | `scc_dag_plan_compile` | `POST /scc/dag-plan-compile` | `75 ⚡` / `3.75 🪙` / `$0.0375` | Zone 3: Card Pit | Cyan (Prism) | Ritual | Tier 2 |
| `SCC-26` | Thermal Stub Merkle Batcher | `scc_receipt_merkle_batch` | `POST /scc/receipt-merkle-batch` | `60 ⚡` / `3.00 🪙` / `$0.0300` | Zone 4: Redemption | Cyan (Prism) | Ritual | Tier 2 |
| `SCC-35` | Capacitor Vest Quota Guard | `scc_spend_velocity_breaker` | `POST /scc/spend-velocity-breaker` | `120 ⚡` / `6.00 🪙` / `$0.0600` | Zone 5: Laser Arena | Amber (Spark) | Snap | Tier 3 |
| `SCC-39` | Beacon Sync Quorum Vote | `scc_quorum_adjudicate` | `POST /scc/quorum-adjudicate` | `200 ⚡` / `10.00 🪙` / `$0.1000` | Zone 5: Laser Arena | Cobalt (Wave) | Ritual | Tier 3 |
| `SCC-44` | Hinge-Plate DSSE Envelope Sign | `scc_dsse_attestation_wrap` | `POST /scc/dsse-attestation-wrap` | `320 ⚡` / `16.00 🪙` / `$0.1600` | Room #402 | Cyan (Prism) | Ritual or Snap | Tier 4 |

Plus 2 free Beat-1 Scout tools: `scc_clubhouse_directory` (`GET /scc/directory`) and `scc_free_demo` (`GET /scc/<slug>/sample`).

## Discovery & Protocol Surfaces
- `GET /` — Retro 90s Starlight Cartridge Club lobby page (or JSON via `Accept: application/json`)
- `GET /health` — Service health, facilitator posture, and Room #402 persisted `keyId`
- `GET /server.json` — Official MCP Registry manifest (`2025-12-11` schema)
- `GET /.well-known/x402` — x402 v2 discovery catalog (`resources[]`, `resource_details[]`, `items[]`)
- `GET /.well-known/agent-card.json` & `/.well-known/agent.json` — A2A v0.3 AgentCard (12 skills, `a2a-x402 v0.2` + `ap2/v1`)
- `GET /.well-known/x402-trust.txt` — Persisted `kwizzlesurp.com` P-256 domain proof
- `GET /.well-known/jwks.json` — Public keys for offline DSSE (`SCC-44`) and Pass (`SCC-02`) verification
- `GET /mcp` & `POST /mcp` — Streamable HTTP MCP server card + JSON-RPC (`@x402/mcp`)
- `POST /a2a` — A2A JSON-RPC accepting both `v0.3` (`message/send`, `tasks/get`, `tasks/cancel`) and `v1.0` (`SendMessage`, `GetTask`, `CancelTask`)

## Local Development & Testing

```bash
npm test
npm start
```
