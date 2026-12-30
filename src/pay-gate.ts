import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildQuoteLane } from "./quote-lane.ts";
import { preflightPaymentPayload } from "./x402.ts";

export type PayGateTransport = "http" | "mcp" | "a2a";

export interface PayGateInput {
  tool_name?: string;
  call_id?: string;
  transport?: PayGateTransport;
  payment_payload?: unknown;
  payment_base64?: string;
}

function parsePaymentInput(input: PayGateInput): unknown | undefined {
  if (input.payment_payload !== undefined && input.payment_payload !== null) {
    return input.payment_payload;
  }
  const b64 = typeof input.payment_base64 === "string" ? input.payment_base64.trim() : "";
  if (!b64) return undefined;
  try {
    const json = Buffer.from(b64, "base64").toString("utf8");
    return JSON.parse(json) as unknown;
  } catch {
    throw new Error("payment_base64 must decode to valid JSON PaymentPayload.");
  }
}

/** Free bouncer — lint PaymentPayload against quote-lane before insert coin (no USDC spent). */
export function buildPayGate(config: RuntimeConfig, input: PayGateInput): Record<string, unknown> {
  const transport: PayGateTransport = input.transport ?? "http";
  const spec = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }

  const payment = parsePaymentInput(input);
  const quoteSlice = buildQuoteLane(config, {
    tool_name: spec.toolName,
    transport,
  });

  const base = config.publicBaseUrl;
  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/pay-gate/v1",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    sparks: spec.sparks,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    transport,
    quote_reference: quoteSlice,
    checklist: [
      "Match authorization.to to quote_reference.quotes[transport].payment_required.accepts[0].payTo",
      "Set authorization.value to the quoted amount_micro_usd (exact integer µUSD)",
      "Mint a fresh signature per play — never replay a spent authorization (409 on replay)",
      "Attach Idempotency-Key (HTTP) or stable taskId (A2A) before POST tools/call or message/send",
    ],
    related: {
      quote_lane: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}&transport=${transport}`,
      coin_slot: `${base}/scc/coin-slot?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      tap_play: `${base}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      prize_ticket: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      score_chalk: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      live_http: `${base}${spec.httpPath}`,
    },
    mcp_tool: "scc_pay_gate",
    http_pay_gate_url: `${base}/scc/pay-gate`,
    guidance:
      "After quote-lane and before settle: POST payment_payload here to catch PAYTO_MISMATCH and INSUFFICIENT_PAYMENT_AMOUNT without spending USDC.",
  };

  if (payment === undefined) {
    out.mode = "checklist";
    out.ready = null;
    out.hint = "POST JSON with payment_payload (or GET with payment_base64) for offline lint.";
    return out;
  }

  const preflight = preflightPaymentPayload({
    config,
    tool: spec,
    payment,
    transport,
  });
  out.mode = "preflight";
  out.ready = preflight.ready;
  out.checks = preflight.checks;
  out.fingerprint_prefix = preflight.fingerprint_prefix;
  out.expected = {
    amount_micro_usd: preflight.expected_amount_micro_usd,
    pay_to: preflight.expected_pay_to,
  };
  if (!preflight.ready) {
    out.agent_note =
      "Fix failing checks before POSTing to the paid path — the live server returns the same error codes at settle time.";
  }
  return out;
}