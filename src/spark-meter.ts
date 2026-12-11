import { PAID_STARTER_TOOLS } from "./catalog.ts";
import {
  MICRO_USD_PER_SPARK,
  SPARKS_PER_TOKEN,
  MICRO_USD_PER_TOKEN,
  type RuntimeConfig,
} from "./config.ts";

/** Compact paid-cabinet price board for agent budgeting before x402 authorization. */
export function buildSparkMeter(config: RuntimeConfig): Record<string, unknown> {
  const paid = PAID_STARTER_TOOLS.map((t) => ({
    call_id: t.callId,
    tool_name: t.toolName,
    route_slug: t.routeSlug,
    display_name: t.displayName,
    sparks: t.sparks,
    tokens: t.tokensFormatted,
    amount_micro_usd: String(t.microUsd),
    usd: t.usdFormatted,
    zone: t.zone,
    affinity: t.affinity,
    http_path: `${config.publicBaseUrl}${t.httpPath}`,
    sample_path: `${config.publicBaseUrl}${t.samplePath}`,
  }));

  const sparkTotals = paid.map((p) => p.sparks);
  return {
    schema: "starlight-cartridge-club/spark-meter/v1",
    pay_to: config.payTo,
    network: config.network,
    unit_system: {
      spark_micro_usd: MICRO_USD_PER_SPARK,
      token_sparks: SPARKS_PER_TOKEN,
      token_micro_usd: MICRO_USD_PER_TOKEN,
    },
    guidance:
      "Quote authorization.value >= amount_micro_usd for the cabinet you are about to play. Scout with scc_free_demo or GET sample paths before paying.",
    cabinets: paid,
    totals: {
      paid_cabinets: paid.length,
      min_sparks: Math.min(...sparkTotals),
      max_sparks: Math.max(...sparkTotals),
      min_micro_usd: String(Math.min(...paid.map((p) => Number(p.amount_micro_usd)))),
      max_micro_usd: String(Math.max(...paid.map((p) => Number(p.amount_micro_usd)))),
    },
  };
}