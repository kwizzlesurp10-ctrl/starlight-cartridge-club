import {
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  TOOL_BY_SLUG,
  type StarlightToolSpec,
} from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";

export type CoinSlotTransport = "http" | "mcp" | "a2a" | "all";

export interface CoinSlotInput {
  tool_name?: string;
  call_id?: string;
  transport?: CoinSlotTransport;
}

function resolvePaidCabinet(
  toolName?: string,
  callId?: string,
): StarlightToolSpec | null {
  const call = typeof callId === "string" ? callId.trim() : "";
  if (call) {
    const normalized = call.toUpperCase();
    const byCall = PAID_STARTER_TOOLS.find((t) => t.callId.toUpperCase() === normalized);
    if (byCall) return byCall;
  }
  const name = typeof toolName === "string" ? toolName.trim() : "";
  if (!name) return null;
  const byTool = TOOL_BY_NAME.get(name) ?? TOOL_BY_SLUG.get(name);
  if (byTool?.paid) return byTool;
  const byCallLoose = PAID_STARTER_TOOLS.find(
    (t) => t.callId.toLowerCase() === name.toLowerCase(),
  );
  return byCallLoose ?? null;
}

function buildHttpRecipe(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  const bodyJson = JSON.stringify(spec.inputExample, null, 2);
  return {
    transport: "http",
    steps: [
      `Beat-1: GET ${spec.samplePath} (scc_free_demo, zero USDC)`,
      `Quote: GET ${spec.httpPath} with Accept: application/json → 402 PAYMENT-REQUIRED`,
      "Build x402 v2 PaymentPayload for exactly quoted amount_micro_usd to payTo",
      `Pay: POST ${spec.httpPath} with PAYMENT-SIGNATURE (base64 payload), Idempotency-Key, Content-Type: application/json`,
      "On 502 after settle: retry same Idempotency-Key — do not re-sign",
    ],
    headers: {
      "Content-Type": "application/json",
      "PAYMENT-SIGNATURE": "<base64 PaymentPayload>",
      "Idempotency-Key": "<uuid-v4>",
      Accept: "application/json",
    },
    amount_micro_usd: String(spec.microUsd),
    pay_to: config.payTo,
    sample_request_body: spec.inputExample,
    curl: {
      quote: `curl -sS -D - "${config.publicBaseUrl}${spec.httpPath}" -H 'Accept: application/json'`,
      pay: `curl -sS -X POST "${config.publicBaseUrl}${spec.httpPath}" \\\n  -H 'Content-Type: application/json' \\\n  -H 'PAYMENT-SIGNATURE: <base64 PaymentPayload>' \\\n  -H 'Idempotency-Key: <uuid>' \\\n  -d '${bodyJson.replace(/'/g, "'\\''")}'`,
    },
  };
}

function buildMcpRecipe(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  return {
    transport: "mcp",
    endpoint: `${config.publicBaseUrl}/mcp`,
    steps: [
      "Initialize session: POST /mcp JSON-RPC (optional on stateless server)",
      `tools/call ${spec.toolName} with arguments from input_example`,
      'Attach PaymentPayload JSON object in params._meta["x402/payment"] (base64 string also accepted)',
      "Use a stable Idempotency-Key equivalent via consistent payment + arguments on retries",
    ],
    jsonrpc_example: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: spec.toolName,
        arguments: spec.inputExample,
        _meta: {
          "x402/payment": { _comment: "PaymentPayload object after quoting via tools/call 402" },
        },
      },
    },
    amount_micro_usd: String(spec.microUsd),
    pay_to: config.payTo,
  };
}

function buildA2aRecipe(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
): Record<string, unknown> {
  return {
    transport: "a2a",
    endpoint: `${config.publicBaseUrl}/a2a`,
    skill_id: spec.a2aSkillId,
    steps: [
      `message/send with skill ${spec.a2aSkillId} and input payload`,
      "First call without payment → payment-required extension with quote",
      "Retry message/send with x402 payment metadata on the same taskId (acts as Idempotency-Key)",
    ],
    message_example: {
      skill: spec.a2aSkillId,
      input: spec.inputExample,
    },
    amount_micro_usd: String(spec.microUsd),
    pay_to: config.payTo,
  };
}

/** Machine-readable x402 payment recipe for one paid cabinet — reduces failed authorizations. */
export function buildCoinSlot(
  config: RuntimeConfig,
  input: CoinSlotInput,
): Record<string, unknown> {
  const transport: CoinSlotTransport = input.transport ?? "all";
  const spec = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(
      `Unknown paid cabinet — pass tool_name (e.g. scc_agent_card_lint) or call_id (e.g. SCC-01). Paid: ${PAID_STARTER_TOOLS.map((t) => t.toolName).join(", ")}`,
    );
  }

  const recipes: Record<string, unknown> = {};
  if (transport === "http" || transport === "all") {
    recipes.http = buildHttpRecipe(config, spec);
  }
  if (transport === "mcp" || transport === "all") {
    recipes.mcp = buildMcpRecipe(config, spec);
  }
  if (transport === "a2a" || transport === "all") {
    recipes.a2a = buildA2aRecipe(config, spec);
  }

  return {
    schema: "starlight-cartridge-club/coin-slot/v1",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    sparks: spec.sparks,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    discovery: {
      x402: `${config.publicBaseUrl}/.well-known/x402`,
      openapi: `${config.publicBaseUrl}/.well-known/openapi.json`,
      spark_meter: `${config.publicBaseUrl}/scc/spark-meter`,
      cabinet_match: `${config.publicBaseUrl}/scc/cabinet-match`,
      free_demo_sample: `${config.publicBaseUrl}${spec.samplePath}`,
    },
    input_example: spec.inputExample,
    recipes,
    mcp_tool: "scc_coin_slot",
    http_coin_slot_url: `${config.publicBaseUrl}/scc/coin-slot`,
    guidance:
      "Always quote before signing. authorization.value must be >= amount_micro_usd. Scout with cabinet-match and spark-meter first.",
  };
}