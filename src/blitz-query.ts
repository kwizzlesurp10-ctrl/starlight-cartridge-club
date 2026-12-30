/** Preserve credits-blitz / marquee-march handoff params in discovery URLs. */

export interface BlitzHandoffQuery {
  queue_depth?: number;
  budget_micro_usd?: string | null;
  /** When false, append prefer_hot=0 (default hot reorder is true). */
  prefer_hot?: boolean;
}

export function appendBlitzHandoffParams(
  urlWithToolName: string,
  handoff: BlitzHandoffQuery,
): string {
  const parts: string[] = [urlWithToolName];
  if (handoff.queue_depth !== undefined && Number.isFinite(handoff.queue_depth)) {
    parts.push(`queue_depth=${encodeURIComponent(String(handoff.queue_depth))}`);
  }
  if (handoff.budget_micro_usd) {
    parts.push(`budget_micro_usd=${encodeURIComponent(handoff.budget_micro_usd)}`);
  }
  if (handoff.prefer_hot === false) {
    parts.push("prefer_hot=0");
  }
  if (parts.length === 1) return urlWithToolName;
  const joiner = urlWithToolName.includes("?") ? "&" : "?";
  return `${urlWithToolName}${joiner}${parts.slice(1).join("&")}`;
}

export function blitzHandoffFromInput(input: {
  queue_depth?: number;
  budget_micro_usd?: string;
  prefer_hot?: boolean;
}): BlitzHandoffQuery {
  return {
    queue_depth: input.queue_depth,
    budget_micro_usd: input.budget_micro_usd ?? null,
    prefer_hot: input.prefer_hot === false ? false : undefined,
  };
}

export function cabinetCoachUrl(
  base: string,
  routeSlug: string,
  toolName: string,
  handoff?: BlitzHandoffQuery,
): string {
  const baseUrl = `${base}/scc/${routeSlug}?tool_name=${encodeURIComponent(toolName)}`;
  return handoff ? appendBlitzHandoffParams(baseUrl, handoff) : baseUrl;
}