import {
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  TOOL_BY_SLUG,
  type StarlightToolSpec,
} from "./catalog.ts";

/** Resolve a paid starter cabinet by MCP tool name or SCC call id. */
export function resolvePaidCabinet(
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

export function paidCabinetLookupError(): string {
  return (
    `Unknown paid cabinet — pass tool_name (e.g. scc_agent_card_lint) or call_id (e.g. SCC-01). Paid: ${PAID_STARTER_TOOLS.map((t) => t.toolName).join(", ")}`
  );
}