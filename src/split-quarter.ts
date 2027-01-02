import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildQuoteLane } from "./quote-lane.ts";
import type { PayGateTransport } from "./pay-gate.ts";
import { buildTeamClearReplayUrl } from "./team-clear.ts";
import {
  buildTagTeam,
  buildTagTeamReplayUrl,
  type TagTeamInput,
} from "./tag-team.ts";
import { preflightPaymentPayload } from "./x402.ts";

export interface SplitQuarterInput extends TagTeamInput {
  transport?: PayGateTransport;
  p1_payment_payload?: unknown;
  p2_payment_payload?: unknown;
  p1_payment_base64?: string;
  p2_payment_base64?: string;
}

function parseSlotPayment(
  payload: unknown | undefined,
  base64: string | undefined,
): unknown | undefined {
  if (payload !== undefined && payload !== null) return payload;
  const b64 = typeof base64 === "string" ? base64.trim() : "";
  if (!b64) return undefined;
  try {
    const json = Buffer.from(b64, "base64").toString("utf8");
    return JSON.parse(json) as unknown;
  } catch {
    throw new Error("payment_base64 must decode to valid JSON PaymentPayload.");
  }
}

function sumMicroUsd(a: string, b: string): string {
  try {
    return String(BigInt(a) + BigInt(b));
  } catch {
    return a;
  }
}

function buildAuthorizationSlot(
  config: RuntimeConfig,
  role: "PLAYER 1" | "PLAYER 2",
  slot: 1 | 2,
  spec: StarlightToolSpec,
  transport: PayGateTransport,
  payment: unknown | undefined,
): Record<string, unknown> {
  const quote_reference = buildQuoteLane(config, {
    tool_name: spec.toolName,
    transport,
  });
  const base = config.publicBaseUrl;
  const enc = encodeURIComponent(spec.toolName);
  const row: Record<string, unknown> = {
    slot,
    role,
    tool_name: spec.toolName,
    call_id: spec.callId,
    display_name: spec.displayName,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    http_path: spec.httpPath,
    pay_to_expected: config.payTo,
    quote_reference,
    idempotency_rule:
      slot === 1
        ? "Mint Idempotency-Key A before P1 POST — never share with P2."
        : "Mint Idempotency-Key B after P1 settle is durable — independent from P1 signature.",
    per_slot_pay_gate: `${base}/scc/pay-gate?tool_name=${enc}&transport=${transport}`,
    replay_shield: `${base}/scc/replay-shield?tool_name=${enc}`,
    tap_play: `${base}/scc/tap-play?tool_name=${enc}`,
  };
  if (payment === undefined) {
    row.mode = "checklist";
    row.ready = null;
    return row;
  }
  const preflight = preflightPaymentPayload({
    config,
    tool: spec,
    payment,
    transport,
    amountPolicy: "exact",
  });
  row.mode = "preflight";
  row.ready = preflight.ready;
  row.checks = preflight.checks;
  row.expected_amount_micro_usd = preflight.expected_amount_micro_usd;
  row.expected_pay_to = preflight.expected_pay_to;
  return row;
}

/** Stable replay URL — same handoff params as tag-team on /scc/split-quarter. */
export function buildSplitQuarterReplayUrl(
  base: string,
  input: SplitQuarterInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const tagReplay = buildTagTeamReplayUrl(base, input, p1, p2);
  return tagReplay.replace("/scc/tag-team?", "/scc/split-quarter?");
}

/** Free SPLIT QUARTER — dual-wallet authorization lint before co-op settles (zero USDC). */
export async function buildSplitQuarter(
  config: RuntimeConfig,
  input: SplitQuarterInput,
): Promise<Record<string, unknown>> {
  const tagPlan = (await buildTagTeam(config, input)) as Record<string, unknown>;
  const p1Cabinet = tagPlan.player_one_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };
  const p2Cabinet = tagPlan.player_two_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };

  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("Split quarter could not resolve P1/P2 cabinet specs.");
  }

  const transport: PayGateTransport = input.transport ?? "http";
  const p1Payment = parseSlotPayment(input.p1_payment_payload, input.p1_payment_base64);
  const p2Payment = parseSlotPayment(input.p2_payment_payload, input.p2_payment_base64);

  const authorization_slots = [
    buildAuthorizationSlot(config, "PLAYER 1", 1, p1Spec, transport, p1Payment),
    buildAuthorizationSlot(config, "PLAYER 2", 2, p2Spec, transport, p2Payment),
  ];

  const sessionTotal = sumMicroUsd(p1Cabinet.amount_micro_usd, p2Cabinet.amount_micro_usd);
  const base = config.publicBaseUrl;
  const split_quarter_replay = buildSplitQuarterReplayUrl(base, input, p1Spec, p2Spec);

  const anyPreflight =
    p1Payment !== undefined || p2Payment !== undefined;
  const allReady =
    anyPreflight &&
    authorization_slots.every((s) => s.ready === true);

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/split-quarter/v1",
    split_title: "SPLIT QUARTER — lint both x402 authorizations before dual settle",
    neon_banner: "★ TWO WALLETS ★ TWO SIGNATURES ★ SAME PAYTO ★",
    session: tagPlan.session,
    player_one_cabinet: p1Cabinet,
    player_two_cabinet: p2Cabinet,
    session_total_micro_usd: sessionTotal,
    transport,
    pay_to: config.payTo,
    network: config.network,
    dual_settle_rules: [
      "P1 POST must complete (or idempotent replay with output) before signing P2.",
      "Never reuse PAYMENT-SIGNATURE or Idempotency-Key across slots.",
      "Both authorizations must use authorization.to === pay_to (Keith seller wallet).",
      "Each authorization.value must equal its cabinet amount_micro_usd exactly.",
      "409 TAP_CODE_ALREADY_PUNCHED means mint a fresh auth — do not blind retry without Idempotency-Key.",
    ],
    authorization_slots,
    mode: anyPreflight ? "preflight" : "checklist",
    ready: anyPreflight ? allReady : null,
    agent_loop: [
      "1. After team-clear planning (runway step 21), call GET /scc/split-quarter with the same P1/P2 params.",
      "2. POST p1_payment_payload + p2_payment_payload (or *_payment_base64) to offline-lint both slots.",
      "3. Fix PAYTO_MISMATCH / INSUFFICIENT_PAYMENT_AMOUNT before either facilitator call.",
      "4. Settle slot 1 POST, then slot 2 POST — team-clear clear_rows for step-by-step URLs.",
      "5. urls.split_quarter preserves replay params (mirrors tag-team handoff).",
      "6. When ready:true on both slots, call sync-coin (runway step 23) for ordered P1→P2 fire_steps.",
      "7. After dual fire, dual-prize (runway step 24) maps per-wallet victory_steps through credits-blitz.",
    ],
    urls: {
      ...(tagPlan.urls as Record<string, unknown>),
      split_quarter: split_quarter_replay,
      team_clear: buildTeamClearReplayUrl(base, input, p1Spec, p2Spec),
      sync_coin: buildSplitQuarterReplayUrl(base, input, p1Spec, p2Spec).replace(
        "/scc/split-quarter?",
        "/scc/sync-coin?",
      ),
      dual_prize: buildSplitQuarterReplayUrl(base, input, p1Spec, p2Spec).replace(
        "/scc/split-quarter?",
        "/scc/dual-prize?",
      ),
      pay_gate_p1: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(p1Spec.toolName)}&transport=${transport}`,
      pay_gate_p2: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(p2Spec.toolName)}&transport=${transport}`,
    },
    mcp_tool: "scc_split_quarter",
    http_split_quarter_url: split_quarter_replay,
    guidance:
      "Settlement-correctness coach — preflightPaymentPayload per wallet without facilitator or replay ledger I/O.",
  };

  if (!anyPreflight) {
    out.hint =
      "POST JSON with p1_payment_payload and/or p2_payment_payload (or base64 query fields) for offline dual lint.";
  }

  return out;
}