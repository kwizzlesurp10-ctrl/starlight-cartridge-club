import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import {
  appendBlitzHandoffParams,
  blitzHandoffFromInput,
  cabinetCoachUrl,
  type BlitzHandoffQuery,
} from "./blitz-query.ts";
import type { RuntimeConfig } from "./config.ts";
import {
  buildDualPrize,
  buildDualPrizeReplayUrl,
  type DualPrizeInput,
} from "./dual-prize.ts";
import { buildTagTeamReplayUrl } from "./tag-team.ts";

export interface TwinEncoreInput extends DualPrizeInput {
  /** Embed full dual-prize JSON (default false). */
  include_dual_prize?: boolean;
  /** Passed to credits-blitz / marquee-march / attract-mode handoff after twin victory. */
  queue_depth?: number;
  budget_micro_usd?: string;
  prefer_hot?: boolean;
}

/** Stable replay URL — same co-op handoff as dual-prize on /scc/twin-encore. */
export function buildTwinEncoreReplayUrl(
  base: string,
  input: TwinEncoreInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const dualReplay = buildDualPrizeReplayUrl(base, input, p1, p2);
  let url = dualReplay.replace("/scc/dual-prize?", "/scc/twin-encore?");
  const handoff = blitzHandoffFromInput({
    queue_depth: input.queue_depth,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
  });
  url = appendBlitzHandoffParams(url, handoff);
  return url;
}

/** Free TWIN ENCORE — dual-prize victory then neon loop-back coaches (zero USDC). */
export async function buildTwinEncore(
  config: RuntimeConfig,
  input: TwinEncoreInput,
): Promise<Record<string, unknown>> {
  const dualPlan = (await buildDualPrize(config, input)) as Record<string, unknown>;
  const p2Cabinet = dualPlan.player_two_cabinet as { tool_name: string; display_name: string };
  const p1Cabinet = dualPlan.player_one_cabinet as { tool_name: string };
  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("Twin encore could not resolve P1/P2 cabinet specs.");
  }

  const base = config.publicBaseUrl;
  const handoff: BlitzHandoffQuery = blitzHandoffFromInput({
    queue_depth: input.queue_depth ?? 2,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
  });
  const encore_replay = buildTwinEncoreReplayUrl(base, input, p1Spec, p2Spec);
  const dualUrls = dualPlan.urls as Record<string, unknown>;
  const sessionTotal =
    typeof dualPlan.session_total_micro_usd === "string"
      ? dualPlan.session_total_micro_usd
      : null;

  const anchorTool = p2Spec.toolName;
  const blitzUrl = cabinetCoachUrl(base, "credits-blitz", anchorTool, handoff);
  const marchUrl = cabinetCoachUrl(base, "marquee-march", anchorTool, handoff);
  const attractUrl = cabinetCoachUrl(base, "attract-mode", anchorTool, handoff);
  const tagTeamNext = buildTagTeamReplayUrl(
    base,
    {
      tool_name: p2Spec.toolName,
      p2_pick: "bonus",
      transport: input.transport,
    },
    p2Spec,
    p1Spec,
  );

  const encore_frames = [
    {
      frame: 1,
      neon_line: "★ TWIN ENCORE ★ BOTH TICKETS REDEEMED ★",
      action:
        "Re-run dual-prize with the same co-op handoff (transport, picks, optional dual payment lint).",
      url: typeof dualUrls.dual_prize === "string" ? dualUrls.dual_prize : encore_replay.replace("/scc/twin-encore?", "/scc/dual-prize?"),
      mcp_hint: "scc_dual_prize",
    },
    {
      frame: 2,
      neon_line: "★ CREDITS BLITZ ★ STACK THE NEXT QUARTERS ★",
      action: `Queue bonus cabinets after co-op; optional budget_micro_usd caps spend (session was ${sessionTotal ?? "n/a"} µUSD).`,
      url: blitzUrl,
      mcp_hint: "scc_credits_blitz",
    },
    {
      frame: 3,
      neon_line: "★ MARQUEE MARCH ★ HOT CABINET ORDER ★",
      action: "Reorder blitz queue using privacy-safe lobby heat.",
      url: marchUrl,
      mcp_hint: "scc_marquee_march",
    },
    {
      frame: 4,
      neon_line: "★ ATTRACT MODE ★ IDLE LOOP ★",
      action: "Neon idle frames preserving blitz handoff — frame 14 loops back here.",
      url: attractUrl,
      mcp_hint: "scc_attract_mode",
    },
    {
      frame: 5,
      neon_line: "★ TAG TEAM REMATCH ★",
      action: "Plan a fresh P1+P2 pair anchored on the P2 cabinet you just cleared.",
      url: tagTeamNext,
      mcp_hint: "scc_tag_team",
    },
    {
      frame: 6,
      neon_line: "★ PRESS START ★ 25-STEP RUNWAY ★",
      action: "Full Continue Screen including twin-encore step 25 (and step 26 all-nighter).",
      url: cabinetCoachUrl(base, "play-runway", anchorTool, handoff),
      mcp_hint: "scc_play_runway",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/twin-encore/v1",
    twin_encore_title: "TWIN ENCORE — victory lap then arcade loop-back",
    neon_banner: "★ ENCORE! ★ LOOP THE MARQUEE ★ INSERT ANOTHER STACK ★",
    session: dualPlan.session,
    player_one_cabinet: dualPlan.player_one_cabinet,
    player_two_cabinet: dualPlan.player_two_cabinet,
    session_total_micro_usd: sessionTotal,
    transport: dualPlan.transport,
    pay_to: config.payTo,
    network: config.network,
    dual_prize_snapshot: {
      prize_rows_count: Array.isArray(dualPlan.prize_rows) ? dualPlan.prize_rows.length : 0,
      session_victory_loop: dualPlan.session_victory_loop,
    },
    handoff_preserved: {
      queue_depth: handoff.queue_depth ?? null,
      budget_micro_usd: handoff.budget_micro_usd ?? null,
      prefer_hot: handoff.prefer_hot === false ? false : true,
    },
    encore_frames,
    encore_prerequisite:
      "Complete BOTH prize_rows victory_steps (all sync_strike_rows live-settles durable) before looping — do not blitz until P2 credits-blitz step on dual-prize finishes.",
    agent_loop: [
      "1. After dual-prize (runway step 24) twin victory_steps complete, GET /scc/twin-encore with the same co-op + optional queue_depth/budget_micro_usd handoff.",
      "2. Walk encore_frames in order or jump to frame 2 credits-blitz once encore_prerequisite is satisfied.",
      "3. Use urls.tag_team_rematch for a new co-op mission; urls.dual_prize reopens twin ticket funnels.",
      "4. attract-mode frame 14 (after deploy) and play-runway step 25 document this encore coach.",
      "5. urls.twin_encore preserves transport, picks, and blitz handoff for agent retries.",
    ],
    urls: {
      ...dualUrls,
      twin_encore: encore_replay,
      dual_prize:
        typeof dualUrls.dual_prize === "string"
          ? dualUrls.dual_prize
          : encore_replay.replace("/scc/twin-encore?", "/scc/dual-prize?"),
      credits_blitz: blitzUrl,
      marquee_march: marchUrl,
      attract_mode: attractUrl,
      tag_team_rematch: tagTeamNext,
      play_runway: cabinetCoachUrl(base, "play-runway", anchorTool, handoff),
      all_nighter: encore_replay.replace("/scc/twin-encore?", "/scc/all-nighter?"),
    },
    mcp_tool: "scc_twin_encore",
    http_twin_encore_url: encore_replay,
    guidance:
      "Post dual-co-op retention — composes dual-prize then maps encore_frames to credits-blitz, attract-mode, and tag-team rematch without facilitator I/O.",
  };

  if (input.include_dual_prize === true) {
    out.dual_prize = dualPlan;
  }

  return out;
}