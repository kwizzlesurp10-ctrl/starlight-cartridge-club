import { blitzHandoffFromInput, cabinetCoachUrl, type BlitzHandoffQuery } from "./blitz-query.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildMarqueeMarch, type MarqueeMarchInput } from "./marquee-march.ts";

export interface VictoryLapInput extends MarqueeMarchInput {
  /** Embed full marquee-march JSON (default false). */
  include_march?: boolean;
}

type MarchRow = {
  march_sequence: number;
  tool_name: string;
  display_name: string;
  amount_micro_usd: string;
  usd: string;
  insert_continue_url: string;
  play_runway_url: string;
  tap_play_url: string;
  replay_shield_url: string;
  pay_gate_url: string;
  live_http_url: string;
  idempotency_key_hint: string;
  march_line: string;
};

/** Free VICTORY LAP — post-march session finale checklist for multi-settle walks (zero USDC). */
export async function buildVictoryLap(
  config: RuntimeConfig,
  input: VictoryLapInput,
): Promise<Record<string, unknown>> {
  const anchor = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!anchor) {
    throw new Error(paidCabinetLookupError());
  }

  const handoff: BlitzHandoffQuery = blitzHandoffFromInput({
    queue_depth: input.queue_depth,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
  });
  const march = (await buildMarqueeMarch(config, input)) as {
    march_rows: MarchRow[];
    totals: Record<string, unknown>;
    cleared_cabinet: { tool_name: string; display_name: string };
    prefer_hot: boolean;
    reorder_applied: boolean;
    hot_marquee_snapshot: unknown[];
  };

  const base = config.publicBaseUrl;
  const lap_rows = march.march_rows.map((row) => ({
    lap_sequence: row.march_sequence,
    tool_name: row.tool_name,
    display_name: row.display_name,
    amount_micro_usd: row.amount_micro_usd,
    usd: row.usd,
    march_line: row.march_line,
    settle_checklist: [
      { step: "replay-shield", url: row.replay_shield_url },
      { step: "pay-gate", url: row.pay_gate_url },
      { step: "tap-play", url: row.tap_play_url },
      { step: "live-settle", url: row.live_http_url, note: "POST with PAYMENT-SIGNATURE + Idempotency-Key" },
      {
        step: "prize-ticket",
        url: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(row.tool_name)}`,
      },
      {
        step: "score-chalk",
        url: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(row.tool_name)}`,
      },
    ],
    insert_continue_url: row.insert_continue_url,
    play_runway_url: row.play_runway_url,
    idempotency_key_hint: row.idempotency_key_hint,
    lap_banner:
      row.march_sequence === 1
        ? "FIRST LAP — drop the quarter that opens the combo."
        : `LAP ${row.march_sequence} — chain from prior settle before this HTTP POST.`,
  }));

  const replayBlitz = cabinetCoachUrl(base, "credits-blitz", anchor.toolName, handoff);
  const replayMarch = cabinetCoachUrl(base, "marquee-march", anchor.toolName, handoff);

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/victory-lap/v1",
    lap_title: "VICTORY LAP — finale march for your blitz stack",
    anchor_cabinet: {
      tool_name: anchor.toolName,
      call_id: anchor.callId,
      display_name: anchor.displayName,
    },
    cleared_cabinet: march.cleared_cabinet,
    prefer_hot: march.prefer_hot,
    reorder_applied: march.reorder_applied,
    hot_marquee_snapshot: march.hot_marquee_snapshot,
    lap_rows,
    totals: march.totals,
    session: {
      cabinets_in_lap: lap_rows.length,
      handoff_preserved: {
        queue_depth: handoff.queue_depth ?? null,
        budget_micro_usd: handoff.budget_micro_usd ?? null,
      },
      replay_note:
        "Replay credits-blitz and marquee-march URLs below carry the same queue_depth and budget_micro_usd as this request.",
    },
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Runway step 16 — after marquee-march when you want a per-cabinet settle checklist for the same queue.",
      "2. Walk lap_rows in lap_sequence; each row is one paid settle with a fresh Idempotency-Key.",
      "3. Per row: settle_checklist steps replay-shield → pay-gate → tap-play → live-settle → prize-ticket → score-chalk.",
      "4. Use insert_continue_url on each row to arm the successor runway without re-planning the blitz.",
      "5. When the lap ends, call attract-mode (runway step 17) for neon idle URLs that preserve this handoff.",
      "6. Replay credits-blitz → marquee-march → victory-lap → attract-mode for another stack with the same budget caps.",
    ],
    urls: {
      victory_lap: cabinetCoachUrl(base, "victory-lap", anchor.toolName, handoff),
      attract_mode: cabinetCoachUrl(base, "attract-mode", anchor.toolName, handoff),
      marquee_march: replayMarch,
      credits_blitz: replayBlitz,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(anchor.toolName)}`,
      high_score_board: `${base}/scc/high-score-board`,
    },
    mcp_tool: "scc_victory_lap",
    http_victory_lap_url: `${base}/scc/victory-lap`,
    guidance:
      "Zero facilitator I/O; composes marquee-march then expands march_rows into settle + prize-ticket + score-chalk checklists for autonomous multi-cabinet sessions.",
  };

  if (input.include_march === true) {
    out.embedded_marquee_march = march;
  }

  return out;
}
