import type { StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildCoinSlot, type CoinSlotTransport } from "./coin-slot.ts";

export type TapPlayTransport = "http" | "mcp" | "a2a" | "all";

export interface TapPlayInput {
  tool_name?: string;
  call_id?: string;
  transport?: TapPlayTransport;
  include_recipes?: boolean;
}

function buildHttpTap(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  const url = `${config.publicBaseUrl}${spec.httpPath}`;
  const bodyJson = JSON.stringify(spec.inputExample, null, 2);
  return {
    transport: "http",
    method: "POST",
    url,
    headers_template: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "PAYMENT-SIGNATURE": "<base64-encoded x402 v2 PaymentPayload — lint at pay-gate first>",
      "Idempotency-Key": "<uuid-v4 — reuse on 502 post-settle ledger blips>",
    },
    body: spec.inputExample,
    pre_tap: [
      `GET ${config.publicBaseUrl}/scc/quote-lane?tool_name=${spec.toolName}`,
      "Sign PaymentPayload for quoted amount_micro_usd → payTo",
      `POST ${config.publicBaseUrl}/scc/pay-gate with payment_payload (ready: true)`,
    ],
    success: {
      http_status: 200,
      response_headers: ["PAYMENT-RESPONSE when settled on-chain"],
      body: "Paid tool JSON output (same shape as scc_free_demo sample_output without demo_mode envelope)",
    },
    curl_template: `curl -sS -X POST "${url}" \\\n  -H 'Content-Type: application/json' \\\n  -H 'Accept: application/json' \\\n  -H 'PAYMENT-SIGNATURE: <base64 PaymentPayload>' \\\n  -H 'Idempotency-Key: <uuid>' \\\n  -d '${bodyJson.replace(/'/g, "'\\''")}'`,
  };
}

function buildMcpTap(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  return {
    transport: "mcp",
    endpoint: `${config.publicBaseUrl}/mcp`,
    method: "tools/call",
    jsonrpc_template: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: spec.toolName,
        arguments: spec.inputExample,
        _meta: {
          "x402/payment": "<PaymentPayload object or base64 string — quote via tools/call 402 first>",
        },
      },
    },
    pre_tap: [
      `tools/call ${spec.toolName} without payment → read 402 payment requirement`,
      `POST ${config.publicBaseUrl}/scc/pay-gate with transport=mcp and payment_payload`,
    ],
    success: {
      jsonrpc_result: "structuredContent with paid tool output",
      settlement_meta: 'result._meta["x402/payment-response"] when settled',
    },
  };
}

function buildA2aTap(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  return {
    transport: "a2a",
    endpoint: `${config.publicBaseUrl}/a2a`,
    skill_id: spec.a2aSkillId,
    message_template: {
      jsonrpc: "2.0",
      id: 1,
      method: "message/send",
      params: {
        message: {
          role: "user",
          parts: [{ type: "text", text: JSON.stringify(spec.inputExample) }],
        },
        metadata: {
          skillId: spec.a2aSkillId,
          taskId: "<stable-uuid — Idempotency-Key for retries>",
        },
      },
    },
    pre_tap: [
      `message/send ${spec.a2aSkillId} without payment → payment-required extension`,
      "Retry same taskId with x402 payment on the message",
    ],
    success: {
      task_state: "completed",
      artifacts: "Paid skill output; x402.idempotent-replay on ledger cache hit",
    },
  };
}

const RETRY_MATRIX: Array<Record<string, unknown>> = [
  {
    status: 402,
    code: "PAYMENT_REQUIRED",
    action: "Quote via quote-lane; sign fresh authorization; do not reuse spent signatures.",
  },
  {
    status: 409,
    code: "TAP_CODE_ALREADY_PUNCHED | SETTLEMENT_IN_PROGRESS | IDEMPOTENCY_KEY_*",
    action: "Wait or retry with same Idempotency-Key / taskId; never re-sign a consumed authorization.",
  },
  {
    status: 502,
    code: "REPLAY_STORE_UNAVAILABLE | POST_SETTLE_LEDGER",
    action: "Settlement may be on-chain — retry identical Idempotency-Key without new signature.",
  },
  {
    status: 429,
    code: "RATE_LIMITED",
    action: "Honor Retry-After; quote-lane and pay-gate are free — only paid POST /scc/* counts.",
  },
];

/** Free fire-button blueprint — copy-paste settle requests after pay-gate lint (no USDC until tap). */
export function buildTapPlay(
  config: RuntimeConfig,
  input: TapPlayInput,
): Record<string, unknown> {
  const transport: TapPlayTransport = input.transport ?? "all";
  const includeRecipes = input.include_recipes !== false;
  const spec = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }

  const taps: Record<string, unknown> = {};
  if (transport === "http" || transport === "all") {
    taps.http = buildHttpTap(config, spec);
  }
  if (transport === "mcp" || transport === "all") {
    taps.mcp = buildMcpTap(config, spec);
  }
  if (transport === "a2a" || transport === "all") {
    taps.a2a = buildA2aTap(config, spec);
  }

  const base = config.publicBaseUrl;
  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/tap-play/v1",
    fire_button: "TAP — execute exactly one paid play after pay-gate reports ready: true.",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    sparks: spec.sparks,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    input_example: spec.inputExample,
    tap_requests: taps,
    retry_matrix: RETRY_MATRIX,
    funnel: {
      quote_lane: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}`,
      pay_gate: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(spec.toolName)}`,
      replay_shield: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(spec.toolName)}`,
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
      free_demo: `${base}${spec.samplePath}`,
    },
    mcp_tool: "scc_tap_play",
    http_tap_play_url: `${base}/scc/tap-play`,
    guidance:
      "Lint at pay-gate before tap. One signature → one settle. After 502, retry same Idempotency-Key only.",
  };

  if (includeRecipes) {
    const recipeTransport: CoinSlotTransport =
      transport === "all" ? "all" : transport;
    out.coin_slot_recipes = buildCoinSlot(config, {
      tool_name: spec.toolName,
      transport: recipeTransport,
    });
  }

  return out;
}