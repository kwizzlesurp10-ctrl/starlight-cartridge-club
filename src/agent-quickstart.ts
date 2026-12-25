import { PAID_STARTER_TOOLS } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";

/** Machine-readable playbook for autonomous agents — scout free, pay once, never replay. */
export function buildAgentQuickstart(config: RuntimeConfig): Record<string, unknown> {
  const base = config.publicBaseUrl;
  return {
    schema: "starlight-cartridge-club/agent-quickstart/v1",
    service: config.serviceName,
    version: config.version,
    payTo: config.payTo,
    network: config.network,
    asset: config.asset,
    sparkTokenRates: {
      sparksPerUsd: 2000,
      tokensPerSpark: 0.05,
      microUsdPerSpark: 500,
    },
    rules: [
      "Call scc_playbook_fetch or GET /scc/playbook for one-shot onboarding (free); include_live_lobby true embeds privacy-safe high-score snapshot + SSE poll URLs.",
      "Call GET /scc/spark-meter or scc_spark_meter for micro-USDC quotes before signing payment.",
      "Call GET /scc/cabinet-match or scc_cabinet_match with intent/tags to pick the right paid cabinet before quoting 402.",
      "Call GET /scc/coin-slot or scc_coin_slot with tool_name for HTTP/MCP/A2A payment recipes before signing.",
      "Call GET /scc/quote-lane or scc_quote_lane for offline x402 PAYMENT-REQUIRED previews (HTTP/MCP/A2A) before signing.",
      "Call GET /scc/play-runway or scc_play_runway for the full Continue Screen funnel (demo → quote → pay) for one cabinet.",
      "Call GET /scc/directory or scc_clubhouse_directory before any paid tool.",
      "Run Beat-1 demos at GET /scc/<slug>/sample (scc_free_demo) — zero USDC.",
      "Fetch GET on paid POST /scc/<slug> for HTTP 402 + PAYMENT-REQUIRED quote.",
      "Sign exactly the quoted micro-USD amount to payTo; one authorization = one play (409 on replay).",
      "Use Idempotency-Key on retries; the same key must be reused for a settled authorization (409 IDEMPOTENCY_KEY_MISMATCH on key swap).",
      "After HTTP 502 post-settle ledger errors, retry the same Idempotency-Key (do not re-sign).",
      "Operators: when telemetry shows receipt-without-output fleet-wide, POST /scc/ledger-reconcile with Bearer SCC_LEDGER_RECONCILE_TOKEN (optional env).",
      "MCP: pass PaymentPayload as a JSON object in params._meta[\"x402/payment\"] on tools/call (base64 string also accepted).",
      "HTTP: base64 PaymentPayload in PAYMENT-SIGNATURE header on POST /scc/*.",
      "A2A: message/send with x402 payment metadata; keep the same taskId on payment retries (acts as Idempotency-Key).",
    ],
    freeTools: [
      "scc_playbook_fetch",
      "scc_spark_meter",
      "scc_cabinet_match",
      "scc_coin_slot",
      "scc_play_runway",
      "scc_quote_lane",
      "scc_clubhouse_directory",
      "scc_free_demo",
    ],
    discovery: {
      playbook: `${base}/scc/playbook`,
      sparkMeter: `${base}/scc/spark-meter`,
      cabinetMatch: `${base}/scc/cabinet-match`,
      coinSlot: `${base}/scc/coin-slot`,
      playRunway: `${base}/scc/play-runway`,
      quoteLane: `${base}/scc/quote-lane`,
      x402: `${base}/.well-known/x402`,
      openapi: `${base}/.well-known/openapi.json`,
      mcpCard: `${base}/mcp`,
      agentCard: `${base}/.well-known/agent-card.json`,
      health: `${base}/health`,
      highScoreBoard: `${base}/scc/high-score-board`,
      highScoreStream: `${base}/scc/high-score-board/stream`,
    },
    cabinets: PAID_STARTER_TOOLS.map((t) => ({
      callId: t.callId,
      toolName: t.toolName,
      displayName: t.displayName,
      microUsd: String(t.microUsd),
      httpPath: t.httpPath,
      samplePath: t.samplePath,
      mcpTool: t.toolName,
      a2aSkillId: t.a2aSkillId,
      zone: t.zone,
    })),
    curlExamplePaid: {
      step1_quote: `curl -sS ${base}/scc/agent-card-lint`,
      step2_pay: `curl -sS -X POST ${base}/scc/agent-card-lint -H 'Content-Type: application/json' -H 'PAYMENT-SIGNATURE: <base64 x402 v2 PaymentPayload>' -H 'Idempotency-Key: <uuid>' -d @input.json`,
    },
  };
}