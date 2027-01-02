import type { StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { getIdempotencyBindBackend } from "./replay-store.ts";

export interface ReplayShieldInput {
  tool_name?: string;
  call_id?: string;
  transport?: "http" | "mcp" | "a2a" | "all";
}

const PAYMENT_RETRY_MATRIX: Array<Record<string, unknown>> = [
  {
    status: 402,
    codes: ["PAYMENT_REQUIRED", "PAYTO_MISMATCH", "INSUFFICIENT_PAYMENT_AMOUNT"],
    action:
      "Re-quote via quote-lane; mint a fresh authorization; never replay a spent PAYMENT-SIGNATURE.",
  },
  {
    status: 409,
    codes: [
      "TAP_CODE_ALREADY_PUNCHED",
      "SETTLEMENT_IN_PROGRESS",
      "IDEMPOTENCY_KEY_REQUIRED",
      "IDEMPOTENCY_KEY_MISMATCH",
    ],
    action:
      "One signature = one play. Use the original Idempotency-Key (HTTP/MCP) or taskId (A2A); do not re-sign.",
  },
  {
    status: 502,
    codes: ["REPLAY_STORE_UNAVAILABLE", "POST_SETTLE_LEDGER"],
    action:
      "Settlement may already be on-chain — retry the identical request with the same Idempotency-Key only.",
  },
  {
    status: 429,
    codes: ["RATE_LIMITED"],
    action: "Honor Retry-After. Free scouts (quote-lane, pay-gate, replay-shield) do not consume the paid bucket.",
  },
  {
    status: 403,
    codes: ["RETIRED_PAYEE"],
    action: "Abort — payTo retired. Confirm GET /health pay_to matches your signer configuration.",
  },
];

function transportHeaders(transport: ReplayShieldInput["transport"]): Record<string, unknown> {
  const http = {
    transport: "http",
    idempotency_header: "Idempotency-Key",
    payment_header: "PAYMENT-SIGNATURE (base64 PaymentPayload)",
    retry_rule: "Same body + same Idempotency-Key after 502; new UUID only for a fresh authorization.",
  };
  const mcp = {
    transport: "mcp",
    idempotency:
      'Set params._meta["idempotencyKey"] on every paid tools/call (JSON-RPC id is not used for replay binding)',
    idempotency_meta: 'params._meta["idempotencyKey"] (string UUID)',
    payment_meta: 'params._meta["x402/payment"] object or base64 string',
    retry_rule: "tools/call retry with identical arguments + payment after post-settle 502.",
  };
  const a2a = {
    transport: "a2a",
    idempotency: "message/send taskId acts as Idempotency-Key across warm/cold task stores",
    payment_meta: "message/send payment extension on retry must reuse the same taskId",
    retry_rule: "Never mint a new taskId when recovering a settled authorization.",
  };
  if (transport === "http") return { http };
  if (transport === "mcp") return { mcp };
  if (transport === "a2a") return { a2a };
  return { http, mcp, a2a };
}

/** Free replay / idempotency coach — armor before tap-play settle (zero USDC). */
export function buildReplayShield(
  config: RuntimeConfig,
  input: ReplayShieldInput,
): Record<string, unknown> {
  const spec: StarlightToolSpec | null = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }
  const transport = input.transport ?? "all";
  const base = config.publicBaseUrl;

  return {
    schema: "starlight-cartridge-club/replay-shield/v1",
    shield_title: "REPLAY SHIELD — keep your quarters",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    replay_ledger_note:
      "Production uses durable Upstash replay ledger when SCC_UPSTASH_* env vars are set (see GET /health replay_ledger).",
    idempotency_bind: getIdempotencyBindBackend(),
    idempotency_rules: [
      "Always send Idempotency-Key (HTTP POST) or params._meta[\"idempotencyKey\"] (MCP tools/call) before the first settle attempt — binding is atomic across instances when Upstash is live.",
      "After on-chain settle, only replay with the same key; 409 IDEMPOTENCY_KEY_MISMATCH means you swapped keys mid-flight.",
      "Missing Idempotency-Key on a settled fingerprint returns 409 IDEMPOTENCY_KEY_REQUIRED — not a new paid run.",
      "A2A: keep taskId stable on payment retries even if the in-memory task store is cold.",
    ],
    payment_retry_matrix: PAYMENT_RETRY_MATRIX,
    transport_headers: transportHeaders(transport),
    pre_tap_checklist: [
      `GET ${base}/scc/quote-lane?tool_name=${spec.toolName}`,
      `POST ${base}/scc/pay-gate with payment_payload (ready: true)`,
      `GET ${base}/scc/replay-shield?tool_name=${spec.toolName} (this screen)`,
      `GET ${base}/scc/tap-play?tool_name=${spec.toolName}`,
      `POST ${base}${spec.httpPath} once with PAYMENT-SIGNATURE + Idempotency-Key`,
    ],
    funnel: {
      quote_lane: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}`,
      pay_gate: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(spec.toolName)}`,
      tap_play: `${base}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      prize_ticket: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      score_chalk: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      health: `${base}/health`,
      ledger_reconcile: config.ledgerReconcileToken
        ? `${base}/scc/ledger-reconcile`
        : undefined,
    },
    mcp_tool: "scc_replay_shield",
    http_replay_shield_url: `${base}/scc/replay-shield`,
    guidance:
      "Read before step 7 settle. Pair with tap-play retry matrix; after settle use prize-ticket for receipt decode.",
  };
}