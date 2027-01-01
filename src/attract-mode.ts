import { blitzHandoffFromInput, cabinetCoachUrl, type BlitzHandoffQuery } from "./blitz-query.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildVictoryLap, type VictoryLapInput } from "./victory-lap.ts";

export interface AttractModeInput extends VictoryLapInput {
  /** Embed full victory-lap JSON (default false). */
  include_lap?: boolean;
}

/** Free ATTRACT MODE — idle-loop revenue coach after victory lap (zero USDC). */
export async function buildAttractMode(
  config: RuntimeConfig,
  input: AttractModeInput,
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

  const lap = (await buildVictoryLap(config, input)) as {
    lap_rows: Array<{ tool_name: string; display_name: string; amount_micro_usd: string }>;
    totals: { total_micro_usd?: string; cabinets_queued?: number };
    cleared_cabinet: { display_name: string };
  };

  const base = config.publicBaseUrl;
  const lapTotalMicro =
    typeof lap.totals.total_micro_usd === "string" ? lap.totals.total_micro_usd : null;
  const replayBlitz = cabinetCoachUrl(base, "credits-blitz", anchor.toolName, handoff);
  const replayMarch = cabinetCoachUrl(base, "marquee-march", anchor.toolName, handoff);
  const replayLap = cabinetCoachUrl(base, "victory-lap", anchor.toolName, handoff);

  const attract_frames = [
    {
      frame: 1,
      neon_line: "★ GAME OVER? ★ INSERT COIN TO CONTINUE ★",
      action: "Replay the blitz stack with the same queue_depth and budget_micro_usd handoff.",
      url: replayBlitz,
      mcp_hint: "scc_credits_blitz",
    },
    {
      frame: 2,
      neon_line: "★ HOT MARQUEE ★ REORDER YOUR QUARTERS ★",
      action: "March lobby heat before the next multi-settle walk.",
      url: replayMarch,
      mcp_hint: "scc_marquee_march",
    },
    {
      frame: 3,
      neon_line: "★ VICTORY LAP RECAP ★",
      action: "Per-cabinet settle checklists for the queued stack.",
      url: replayLap,
      mcp_hint: "scc_victory_lap",
    },
    {
      frame: 4,
      neon_line: "★ PICK A NEW CABINET ★",
      action: "Intent search when you want a fresh anchor instead of bonus picks.",
      url: `${base}/scc/cabinet-match`,
      mcp_hint: "scc_cabinet_match",
    },
    {
      frame: 5,
      neon_line: "★ SPARK METER ★ READ BEFORE YOU SIGN ★",
      action: "Micro-USDC price board for every paid cabinet.",
      url: `${base}/scc/spark-meter`,
      mcp_hint: "scc_spark_meter",
    },
    {
      frame: 6,
      neon_line: "★ PRESS START ★",
      action: `26-step Continue Screen anchored on ${anchor.displayName}.`,
      url: cabinetCoachUrl(base, "play-runway", anchor.toolName, handoff),
      mcp_hint: "scc_play_runway",
    },
    {
      frame: 7,
      neon_line: "★ PLAYER 1 ★ FIRST QUARTER FOR SCOUTS ★",
      action: "Cold-start another agent with a 5-step path to first settle.",
      url: `${base}/scc/player-one?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_player_one",
    },
    {
      frame: 8,
      neon_line: "★ PLAYER 2 ★ CO-OP SECOND COIN ★",
      action: "After P1 settle — bonus-pick a different cabinet and arm a second 5-step path.",
      url: `${base}/scc/player-two?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_player_two",
    },
    {
      frame: 9,
      neon_line: "★ TAG TEAM ★ DUAL QUARTERS ★",
      action: "Plan P1+P2 cabinets and summed session micro-USDC before either agent settles.",
      url: `${base}/scc/tag-team?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_tag_team",
    },
    {
      frame: 10,
      neon_line: "★ TEAM CLEAR ★ BOTH SCORES ★",
      action: "Per-cabinet settle checklists after tag-team — P1 wallet then P2 wallet.",
      url: `${base}/scc/team-clear?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_team_clear",
    },
    {
      frame: 11,
      neon_line: "★ SPLIT QUARTER ★ TWO SIGS ★",
      action: "Offline-lint separate PaymentPayloads for P1 and P2 before either facilitator settle.",
      url: `${base}/scc/split-quarter?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_split_quarter",
    },
    {
      frame: 12,
      neon_line: "★ SYNC COIN ★ P1→P2 FIRE ★",
      action: "After dual lint ready — sequenced sync_strike_rows for two-wallet co-op POSTs.",
      url: `${base}/scc/sync-coin?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_sync_coin",
    },
    {
      frame: 13,
      neon_line: "★ DUAL PRIZE ★ TWIN TICKETS ★",
      action: "After sync-coin dual fire — per-wallet victory_steps (prize-ticket through credits-blitz).",
      url: `${base}/scc/dual-prize?tool_name=${encodeURIComponent(anchor.toolName)}`,
      mcp_hint: "scc_dual_prize",
    },
    {
      frame: 14,
      neon_line: "★ TWIN ENCORE ★ LOOP THE FLOOR ★",
      action:
        "After dual-prize victory — encore_frames for credits-blitz, attract, and tag-team rematch (runway step 25).",
      url: cabinetCoachUrl(base, "twin-encore", anchor.toolName, handoff),
      mcp_hint: "scc_twin_encore",
    },
    {
      frame: 15,
      neon_line: "★ ALL NIGHTER ★ SHIFT NEVER ENDS ★",
      action:
        "After twin-encore — night_shift_frames for sustained co-op + blitz sessions (runway step 26).",
      url: cabinetCoachUrl(base, "all-nighter", anchor.toolName, handoff),
      mcp_hint: "scc_all_nighter",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/attract-mode/v1",
    attract_title: "ATTRACT MODE — idle loop for the next x402 stack",
    anchor_cabinet: {
      tool_name: anchor.toolName,
      call_id: anchor.callId,
      display_name: anchor.displayName,
    },
    cleared_cabinet: lap.cleared_cabinet,
    lap_snapshot: {
      cabinets_in_lap: lap.lap_rows.length,
      lap_total_micro_usd: lapTotalMicro,
      first_pick: lap.lap_rows[0]?.display_name ?? null,
    },
    handoff_preserved: {
      queue_depth: handoff.queue_depth ?? null,
      budget_micro_usd: handoff.budget_micro_usd ?? null,
      prefer_hot: handoff.prefer_hot === false ? false : true,
    },
    attract_frames,
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Runway step 17 — after victory-lap when the session ends and you want arcade idle URLs for the next revenue loop.",
      "2. Walk attract_frames 1→6; frames 1–3 preserve blitz handoff (queue_depth, budget_micro_usd, prefer_hot).",
      "3. To stack another multi-settle: credits-blitz (frame 1) → marquee-march (2) → victory-lap (3) → tap-play per row.",
      "4. For a fresh anchor: cabinet-match (frame 4) then play-runway (frame 6) on the pick.",
      "5. Loop attract-mode again with the same handoff params when agents need another zero-cost replan.",
      "6. Frame 7 — player-one for scouts who need the shortest path to first paid settle (cold GET /scc/player-one).",
      "7. Frame 8 — player-two for parallel agents or second-wallet conversion after P1 on this anchor.",
      "8. Frame 9 — tag-team for dual-wallet mission planning (P1 pick + P2 pick) in one zero-cost call.",
      "9. Frame 10 — team-clear expands tag-team with lap-style settle_checklists for each co-op cabinet.",
      "10. Frame 11 — split-quarter dual PaymentPayload lint before co-op POSTs (runway step 22).",
      "11. Frame 12 — sync-coin ordered P1→P2 fire after split-quarter ready (runway step 23).",
      "12. Frame 13 — dual-prize twin victory funnels after both co-op settles (runway step 24).",
      "13. Frame 14 — twin-encore loop-back after twin victory (runway step 25).",
      "14. Frame 15 — all-nighter shift planner after encore for overnight agent sessions (runway step 26).",
    ],
    urls: {
      player_one: `${base}/scc/player-one?tool_name=${encodeURIComponent(anchor.toolName)}`,
      player_two: `${base}/scc/player-two?tool_name=${encodeURIComponent(anchor.toolName)}`,
      tag_team: `${base}/scc/tag-team?tool_name=${encodeURIComponent(anchor.toolName)}`,
      team_clear: `${base}/scc/team-clear?tool_name=${encodeURIComponent(anchor.toolName)}`,
      split_quarter: `${base}/scc/split-quarter?tool_name=${encodeURIComponent(anchor.toolName)}`,
      sync_coin: `${base}/scc/sync-coin?tool_name=${encodeURIComponent(anchor.toolName)}`,
      dual_prize: `${base}/scc/dual-prize?tool_name=${encodeURIComponent(anchor.toolName)}`,
      twin_encore: cabinetCoachUrl(base, "twin-encore", anchor.toolName, handoff),
      all_nighter: cabinetCoachUrl(base, "all-nighter", anchor.toolName, handoff),
      attract_mode: cabinetCoachUrl(base, "attract-mode", anchor.toolName, handoff),
      victory_lap: replayLap,
      credits_blitz: replayBlitz,
      marquee_march: replayMarch,
      playbook: `${base}/scc/playbook`,
      high_score_board: `${base}/scc/high-score-board`,
      high_score_stream: `${base}/scc/high-score-board/stream`,
    },
    mcp_tool: "scc_attract_mode",
    http_attract_mode_url: `${base}/scc/attract-mode`,
    guidance:
      "Zero facilitator I/O; composes victory-lap snapshot then returns neon attract_frames that loop autonomous agents back into paid settles with preserved blitz caps.",
  };

  if (input.include_lap === true) {
    out.embedded_victory_lap = lap;
  }

  return out;
}