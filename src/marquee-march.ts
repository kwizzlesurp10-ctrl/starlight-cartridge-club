import { cabinetCoachUrl, blitzHandoffFromInput } from "./blitz-query.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildCreditsBlitz, type CreditsBlitzInput } from "./credits-blitz.ts";
import { getSettlementFeed } from "./settlement-feed.ts";

export interface MarqueeMarchInput {
  tool_name?: string;
  call_id?: string;
  queue_depth?: number;
  budget_micro_usd?: string;
  /** When true (default), reorder blitz queue by lobby hot-marquee rank before marching. */
  prefer_hot?: boolean;
  /** Embed full credits-blitz JSON (default false). */
  include_blitz?: boolean;
}

type BlitzQueueRow = {
  sequence: number;
  tool_name: string;
  call_id: string;
  display_name: string;
  bonus_score: number;
  amount_micro_usd: string;
  usd: string;
  insert_continue_url: string;
  play_runway_url: string;
  tap_play_url: string;
  live_http_url: string;
  settle: { step: string; note: string };
  embedded_play_runway?: unknown;
};

function rebuildInsertChain(
  base: string,
  anchorToolName: string,
  ordered: BlitzQueueRow[],
): BlitzQueueRow[] {
  let chainFrom = anchorToolName;
  return ordered.map((row, index) => {
    const insertUrl =
      `${base}/scc/insert-continue?tool_name=${encodeURIComponent(chainFrom)}` +
      `&next_tool_name=${encodeURIComponent(row.tool_name)}&include_recipes=0`;
    chainFrom = row.tool_name;
    return {
      ...row,
      sequence: index + 1,
      insert_continue_url: insertUrl,
    };
  });
}

/** Free MARQUEE MARCH — hot-lobby reorder + execution march for a credits-blitz queue (zero USDC). */
export async function buildMarqueeMarch(
  config: RuntimeConfig,
  input: MarqueeMarchInput,
): Promise<Record<string, unknown>> {
  const anchor = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!anchor) {
    throw new Error(paidCabinetLookupError());
  }

  const blitzInput: CreditsBlitzInput = {
    tool_name: anchor.toolName,
    queue_depth: input.queue_depth,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
    include_runways: false,
  };
  const blitz = buildCreditsBlitz(config, blitzInput) as {
    queue: BlitzQueueRow[];
    totals: Record<string, unknown>;
    cleared_cabinet: { tool_name: string; display_name: string };
  };

  const feed = await getSettlementFeed(16);
  const hotToolNames = feed.aggregates.hotCabinets.map((h) => h.toolName);
  const hotByTool = new Map(
    feed.aggregates.hotCabinets.map((h, i) => [h.toolName, { rank: i + 1, playCount: h.playCount }]),
  );

  const preferHot = input.prefer_hot !== false;
  const blitzOrder = [...blitz.queue];
  const marchOrder = preferHot
    ? [...blitz.queue].sort((a, b) => {
        const ra = hotByTool.get(a.tool_name)?.rank ?? 999;
        const rb = hotByTool.get(b.tool_name)?.rank ?? 999;
        if (ra !== rb) return ra - rb;
        return a.sequence - b.sequence;
      })
    : [...blitz.queue];

  const base = config.publicBaseUrl;
  const handoff = blitzHandoffFromInput({
    queue_depth: input.queue_depth,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
  });
  const marching = rebuildInsertChain(base, anchor.toolName, marchOrder);

  const reorderApplied =
    preferHot &&
    marching.some((row, i) => blitzOrder[i]?.tool_name !== row.tool_name);

  const march_rows = marching.map((row) => {
    const hot = hotByTool.get(row.tool_name);
    const was = blitzOrder.find((q) => q.tool_name === row.tool_name)?.sequence ?? null;
    return {
      march_sequence: row.sequence,
      blitz_sequence_was: was,
      tool_name: row.tool_name,
      call_id: row.call_id,
      display_name: row.display_name,
      amount_micro_usd: row.amount_micro_usd,
      usd: row.usd,
      hot_marquee_rank: hot?.rank ?? null,
      hot_play_count: hot?.playCount ?? null,
      insert_continue_url: row.insert_continue_url,
      play_runway_url: row.play_runway_url,
      tap_play_url: row.tap_play_url,
      replay_shield_url: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(row.tool_name)}`,
      pay_gate_url: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(row.tool_name)}`,
      live_http_url: row.live_http_url,
      idempotency_key_hint: `fresh-uuid-per-settle-march-${row.sequence}`,
      march_line:
        hot?.rank !== undefined && hot.rank <= 3
          ? `Marquee slot #${hot.rank} — march here first for lobby heat.`
          : "Off-marquee pick — still valid; settle in march order for combo integrity.",
    };
  });

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/marquee-march/v1",
    march_title: "MARQUEE MARCH — hot lobby order for your blitz",
    anchor_cabinet: {
      tool_name: anchor.toolName,
      call_id: anchor.callId,
      display_name: anchor.displayName,
    },
    cleared_cabinet: blitz.cleared_cabinet,
    prefer_hot: preferHot,
    reorder_applied: reorderApplied,
    hot_marquee_snapshot: hotToolNames.slice(0, 5).map((toolName, i) => ({
      rank: i + 1,
      tool_name: toolName,
      play_count: hotByTool.get(toolName)?.playCount ?? null,
    })),
    march_rows,
    totals: blitz.totals,
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Runway step 15 — after credits-blitz when you want lobby-hot execution order for the same queue.",
      "2. Walk march_rows in march_sequence (1→N); each row is one paid settle with a fresh Idempotency-Key.",
      "3. Per row: replay-shield → tap-play → settle → prize-ticket; then advance chain anchor to that tool_name.",
      "4. Use insert_continue_url on each row to embed the successor runway without re-planning blitz.",
      "5. Call victory-lap (runway step 16) for expanded settle checklists on this same handoff.",
      "6. After the lap, attract-mode (runway step 17) then score-chalk → combo-flame → credits-blitz → marquee-march → victory-lap for the next stack.",
    ],
    urls: {
      marquee_march: cabinetCoachUrl(base, "marquee-march", anchor.toolName, handoff),
      credits_blitz: cabinetCoachUrl(base, "credits-blitz", anchor.toolName, handoff),
      victory_lap: cabinetCoachUrl(base, "victory-lap", anchor.toolName, handoff),
      attract_mode: cabinetCoachUrl(base, "attract-mode", anchor.toolName, handoff),
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(anchor.toolName)}`,
      high_score_board: `${base}/scc/high-score-board`,
    },
    mcp_tool: "scc_marquee_march",
    http_marquee_march_url: `${base}/scc/marquee-march`,
    guidance:
      "Zero facilitator I/O; composes credits-blitz then optionally reorders by privacy-safe hotCabinets from the settlement feed before agents walk the paid queue.",
  };

  if (input.include_blitz === true) {
    out.embedded_credits_blitz = buildCreditsBlitz(config, blitzInput);
  }

  return out;
}