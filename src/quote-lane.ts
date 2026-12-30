import type { StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildPaymentRequired, encodeBase64Json } from "./x402.ts";

export type QuoteLaneTransport = "http" | "mcp" | "a2a" | "all";

export interface QuoteLaneInput {
  tool_name?: string;
  call_id?: string;
  transport?: QuoteLaneTransport;
}

type PayTransport = "http" | "mcp" | "a2a";

function transportQuote(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
  transport: PayTransport,
): Record<string, unknown> {
  const paymentRequired = buildPaymentRequired({ config, tool: spec, transport });
  return {
    transport,
    payment_required: paymentRequired,
    payment_required_header_base64: encodeBase64Json(paymentRequired),
    amount_micro_usd: String(spec.microUsd),
    pay_to: config.payTo,
    resource_url: paymentRequired.resource?.url,
  };
}

/** Free offline x402 v2 quote — same PAYMENT-REQUIRED bodies as live 402 without inserting a coin. */
export function buildQuoteLane(
  config: RuntimeConfig,
  input: QuoteLaneInput,
): Record<string, unknown> {
  const transport: QuoteLaneTransport = input.transport ?? "all";
  const spec = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }

  const quotes: Record<string, unknown> = {};
  const transports: PayTransport[] =
    transport === "all" ? ["http", "mcp", "a2a"] : [transport];

  for (const t of transports) {
    quotes[t] = transportQuote(config, spec, t);
  }

  return {
    schema: "starlight-cartridge-club/quote-lane/v1",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    sparks: spec.sparks,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    asset: config.asset,
    quotes,
    verification: {
      http_live_quote: `GET ${config.publicBaseUrl}${spec.httpPath} with Accept: application/json → 402 + PAYMENT-REQUIRED header should match quotes.http`,
      note:
        "Use this lane to build PaymentPayload off-line. authorization.value must equal accepts[0].amount.",
    },
    related: {
      coin_slot: `${config.publicBaseUrl}/scc/coin-slot?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${config.publicBaseUrl}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      quote_lane: `${config.publicBaseUrl}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}`,
      pay_gate: `${config.publicBaseUrl}/scc/pay-gate?tool_name=${encodeURIComponent(spec.toolName)}`,
      tap_play: `${config.publicBaseUrl}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      prize_ticket: `${config.publicBaseUrl}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${config.publicBaseUrl}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${config.publicBaseUrl}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      score_chalk: `${config.publicBaseUrl}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      combo_flame: `${config.publicBaseUrl}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${config.publicBaseUrl}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${config.publicBaseUrl}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${config.publicBaseUrl}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${config.publicBaseUrl}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      sample: `${config.publicBaseUrl}${spec.samplePath}`,
    },
    input_example: spec.inputExample,
    mcp_tool: "scc_quote_lane",
    http_quote_lane_url: `${config.publicBaseUrl}/scc/quote-lane`,
    guidance:
      "Scout with cabinet-match, then fetch quote-lane before coin-slot signing. Saves one HTTP 402 round trip per agent bootstrap.",
  };
}