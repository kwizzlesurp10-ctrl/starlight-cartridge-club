import type { StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";

export type SettleTransport = "http" | "mcp" | "a2a";

/** Transport-aware live-settle blueprint for fire_steps / checklists (zero facilitator I/O). */
export function buildLiveSettleStep(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
  transport: SettleTransport,
): Record<string, unknown> {
  const base = config.publicBaseUrl;
  const common: Record<string, unknown> = {
    step: "live-settle",
    transport,
    note: "Fresh Idempotency-Key / taskId + payment — never reuse the other slot's key.",
  };

  if (transport === "mcp") {
    return {
      ...common,
      endpoint: `${base}/mcp`,
      mcp_method: "tools/call",
      mcp_tool: spec.toolName,
      jsonrpc_template: {
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: {
          name: spec.toolName,
          arguments: spec.inputExample,
          _meta: {
            "x402/payment": "<PaymentPayload object or base64 — quote via 402 tools/call first>",
          },
        },
      },
      success_meta: 'result._meta["x402/payment-response"] when settled',
    };
  }

  if (transport === "a2a") {
    return {
      ...common,
      endpoint: `${base}/a2a`,
      a2a_method: "message/send",
      a2a_skill_id: spec.a2aSkillId,
      message_template: {
        jsonrpc: "2.0",
        id: 1,
        method: "message/send",
        params: {
          taskId: "<stable-uuid — Idempotency-Key for retries>",
          message: {
            taskId: "<same stable-uuid — handleA2aRpc reads message.taskId or params.taskId>",
            role: "user",
            parts: [
              {
                type: "text",
                text: JSON.stringify({ input: spec.inputExample }),
              },
            ],
            metadata: {
              skillId: spec.a2aSkillId,
              "x402.payment.payload":
                "<PaymentPayload object — attach after payment-required on first message/send>",
            },
          },
        },
      },
      pre_settle: [
        `message/send ${spec.a2aSkillId} without x402.payment.payload → payment-required in task metadata`,
        "Retry the same taskId with metadata[\"x402.payment.payload\"] set",
      ],
      success: "task completed with paid skill output; x402.idempotent-replay on ledger cache hit",
    };
  }

  return {
    ...common,
    url: `${base}${spec.httpPath}`,
    http_method: "POST",
    headers_template: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "PAYMENT-SIGNATURE": "<base64-encoded x402 v2 PaymentPayload>",
      "Idempotency-Key": "<uuid-v4>",
    },
    body: spec.inputExample,
  };
}