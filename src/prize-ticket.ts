import type { StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";

export type PrizeTicketTransport = "http" | "mcp" | "a2a" | "all";

export interface PrizeTicketInput {
  tool_name?: string;
  call_id?: string;
  transport?: PrizeTicketTransport;
  payment_response?: unknown;
  payment_response_base64?: string;
}

interface ReceiptCheck {
  ok: boolean;
  code: string;
  message: string;
}

function parsePaymentResponse(input: PrizeTicketInput): unknown | undefined {
  if (input.payment_response !== undefined && input.payment_response !== null) {
    return input.payment_response;
  }
  const b64 =
    typeof input.payment_response_base64 === "string"
      ? input.payment_response_base64.trim()
      : "";
  if (!b64) return undefined;
  try {
    const json = Buffer.from(b64, "base64").toString("utf8");
    return JSON.parse(json) as unknown;
  } catch {
    throw new Error("payment_response_base64 must decode to valid JSON SettlementReceipt.");
  }
}

function lintSettlementReceipt(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
  raw: unknown,
): { valid: boolean; checks: ReceiptCheck[] } {
  const checks: ReceiptCheck[] = [];
  const push = (ok: boolean, code: string, message: string) => {
    checks.push({ ok, code, message });
  };

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    push(false, "NOT_OBJECT", "SettlementReceipt must be a JSON object.");
    return { valid: false, checks };
  }
  const r = raw as Record<string, unknown>;

  push(r.success === true, "SUCCESS_FLAG", "success must be true after settlement.");

  const payTo = typeof r.payTo === "string" ? r.payTo : "";
  push(
    payTo.toLowerCase() === config.payTo.toLowerCase(),
    "PAY_TO_MATCH",
    `payTo must match configured payTo (${config.payTo}).`,
  );

  const amount = typeof r.amount === "string" ? r.amount : String(r.amount ?? "");
  push(
    amount === String(spec.microUsd),
    "AMOUNT_MATCH",
    `amount must equal cabinet amount_micro_usd (${spec.microUsd}).`,
  );

  const network = typeof r.network === "string" ? r.network : "";
  push(
    network === config.network,
    "NETWORK_MATCH",
    `network must match service network (${config.network}).`,
  );

  const tx = typeof r.transaction === "string" ? r.transaction.trim() : "";
  push(tx.length > 0, "TRANSACTION_PRESENT", "transaction (tx hash) must be a non-empty string.");

  const settledAt = typeof r.settledAt === "string" ? r.settledAt : "";
  push(
    settledAt.length > 0 && !Number.isNaN(Date.parse(settledAt)),
    "SETTLED_AT_ISO",
    "settledAt must be an ISO-8601 timestamp string.",
  );

  const valid = checks.every((c) => c.ok);
  return { valid, checks };
}

function buildVictoryArtifacts(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
  transport: PrizeTicketTransport,
): Record<string, unknown> {
  const artifacts: Record<string, unknown> = {};
  if (transport === "http" || transport === "all") {
    artifacts.http = {
      success_status: 200,
      receipt_header: "PAYMENT-RESPONSE",
      receipt_encoding: "base64 JSON SettlementReceipt",
      idempotent_replay_header: "X-Payment-Idempotent-Replay: 1 when output served from ledger cache",
      body: "Paid tool JSON output (not wrapped in demo_mode)",
      example_decode:
        "Buffer.from(response.headers.get('PAYMENT-RESPONSE'), 'base64').toString('utf8') → JSON.parse",
    };
  }
  if (transport === "mcp" || transport === "all") {
    artifacts.mcp = {
      path: `${config.publicBaseUrl}/mcp`,
      receipt_meta_key: 'result._meta["x402/payment-response"]',
      idempotent_hint: "Same tools/call id + payment after settle may return cached output",
      structured_content: "Paid tool fields on result.structuredContent",
    };
  }
  if (transport === "a2a" || transport === "all") {
    artifacts.a2a = {
      path: `${config.publicBaseUrl}/a2a`,
      skill_id: spec.a2aSkillId,
      receipt_extension: "x402 payment-response on completed task",
      idempotent_hint: 'metadata "x402.idempotent-replay" on ledger cache hit',
      task_id: "Reuse the same taskId on payment retries (acts as Idempotency-Key)",
    };
  }
  return artifacts;
}

const POST_SETTLE_PLAYBOOK: Array<Record<string, unknown>> = [
  {
    phase: "decode_receipt",
    action: "Parse PAYMENT-RESPONSE (HTTP base64 header) or MCP/A2A settlement meta into SettlementReceipt.",
  },
  {
    phase: "validate_output",
    action: "Confirm response body matches tool outputSchema; store receipt + tx hash in your agent ledger.",
  },
  {
    phase: "idempotent_retry",
    action:
      "On 502 after settle, retry identical Idempotency-Key (HTTP) or taskId (A2A) — never mint a new signature for the same authorization.",
  },
  {
    phase: "missing_output",
    action:
      "If receipt exists but tool output is empty fleet-wide, operators may POST /scc/ledger-reconcile when SCC_LEDGER_RECONCILE_TOKEN is configured (see /health ledger_reconcile_enabled).",
  },
  {
    phase: "high_score",
    action:
      "Privacy-safe settlement may appear on GET /scc/high-score-board or SSE /scc/high-score-board/stream — not a payment proof.",
  },
];

/** Free victory screen — decode PAYMENT-RESPONSE, validate receipts, and post-settle retry playbook. */
export function buildPrizeTicket(
  config: RuntimeConfig,
  input: PrizeTicketInput,
): Record<string, unknown> {
  const transport: PrizeTicketTransport = input.transport ?? "all";
  const spec = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }

  const base = config.publicBaseUrl;
  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/prize-ticket/v1",
    prize_ticket:
      "YOU WIN — after a successful paid play, this is your laminated receipt decoder and 502 recovery script.",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    sparks: spec.sparks,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    transport,
    settlement_receipt_schema: {
      success: true,
      network: config.network,
      transaction: "<on-chain tx hash>",
      payer: "<payer address when known>",
      amount: String(spec.microUsd),
      payTo: config.payTo,
      settledAt: "<ISO-8601>",
      facilitator: "<demo-local|cdp|…>",
    },
    victory_artifacts: buildVictoryArtifacts(config, spec, transport),
    post_settle_playbook: POST_SETTLE_PLAYBOOK,
    retry_reminders: [
      "409 TAP_CODE_ALREADY_PUNCHED → authorization already consumed; do not re-sign.",
      "409 IDEMPOTENCY_KEY_MISMATCH → same settled digest requires the original Idempotency-Key.",
      "502 REPLAY_STORE_UNAVAILABLE or post-settle ledger → retry same key; settlement may already be on-chain.",
    ],
    funnel: {
      replay_shield: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(spec.toolName)}`,
      tap_play: `${base}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      score_chalk: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      high_score_board: `${base}/scc/high-score-board`,
      high_score_stream: `${base}/scc/high-score-board/stream`,
      health: `${base}/health`,
    },
    mcp_tool: "scc_prize_ticket",
    http_prize_ticket_url: `${base}/scc/prize-ticket`,
    guidance:
      "Call after HTTP 200 with PAYMENT-RESPONSE or when debugging 502 post-settle. POST payment_response to offline-lint the receipt before trusting output.",
  };

  const paymentResponse = parsePaymentResponse(input);
  if (paymentResponse === undefined) {
    out.mode = "playbook";
    out.valid = null;
    out.hint =
      "POST JSON with payment_response (or payment_response_base64) to offline-lint a SettlementReceipt.";
    return out;
  }

  const lint = lintSettlementReceipt(config, spec, paymentResponse);
  out.mode = "lint";
  out.valid = lint.valid;
  out.checks = lint.checks;
  out.parsed_receipt = paymentResponse;
  return out;
}