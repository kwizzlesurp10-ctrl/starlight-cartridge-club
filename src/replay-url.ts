import type { StarlightToolSpec } from "./catalog.ts";

export type CabinetAnchorHint = {
  tool_name?: string;
  call_id?: string;
};

/** Canonical replay params for a resolved cabinet anchor (tool_name always; call_id only when hint matched). */
export function appendCabinetAnchorReplay(
  params: URLSearchParams,
  spec: StarlightToolSpec,
  hint: CabinetAnchorHint,
  keys: { tool: string; call: string },
): void {
  const toolHint = typeof hint.tool_name === "string" ? hint.tool_name.trim() : "";
  const callHint = typeof hint.call_id === "string" ? hint.call_id.trim() : "";
  if (!toolHint && !callHint) return;
  params.set(keys.tool, spec.toolName);
  if (callHint && spec.callId.toUpperCase() === callHint.toUpperCase()) {
    params.set(keys.call, spec.callId);
  }
}