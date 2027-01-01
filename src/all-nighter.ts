import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import {
  blitzHandoffFromInput,
  cabinetCoachUrl,
  type BlitzHandoffQuery,
} from "./blitz-query.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildTagTeamReplayUrl } from "./tag-team.ts";
import {
  buildTwinEncore,
  buildTwinEncoreReplayUrl,
  type TwinEncoreInput,
} from "./twin-encore.ts";

export interface AllNighterInput extends TwinEncoreInput {
  /** Embed full twin-encore JSON (default false). */
  include_twin_encore?: boolean;
}

/** Stable replay URL — same co-op + blitz handoff as twin-encore on /scc/all-nighter. */
export function buildAllNighterReplayUrl(
  base: string,
  input: AllNighterInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const twinReplay = buildTwinEncoreReplayUrl(base, input, p1, p2);
  return twinReplay.replace("/scc/twin-encore?", "/scc/all-nighter?");
}

/** Free ALL NIGHTER — twin-encore victory then neon shift planner for sustained agent sessions (zero USDC). */
export async function buildAllNighter(
  config: RuntimeConfig,
  input: AllNighterInput,
): Promise<Record<string, unknown>> {
  const encorePlan = (await buildTwinEncore(config, input)) as Record<string, unknown>;
  const p2Cabinet = encorePlan.player_two_cabinet as { tool_name: string; display_name: string };
  const p1Cabinet = encorePlan.player_one_cabinet as { tool_name: string };
  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("All nighter could not resolve P1/P2 cabinet specs.");
  }

  const base = config.publicBaseUrl;
  const handoff: BlitzHandoffQuery = blitzHandoffFromInput({
    queue_depth: input.queue_depth ?? 2,
    budget_micro_usd: input.budget_micro_usd,
    prefer_hot: input.prefer_hot,
  });
  const shift_replay = buildAllNighterReplayUrl(base, input, p1Spec, p2Spec);
  const encoreUrls = encorePlan.urls as Record<string, unknown>;
  const sessionTotal =
    typeof encorePlan.session_total_micro_usd === "string"
      ? encorePlan.session_total_micro_usd
      : null;

  const anchorTool = p2Spec.toolName;
  const transport = encorePlan.transport as TwinEncoreInput["transport"];
  const playerOneUrl =
    `${base}/scc/player-one?p1_pick=cheapest` +
    (transport ? `&transport=${transport}` : "");
  const tagTeamUrl = buildTagTeamReplayUrl(
    base,
    {
      tool_name: p2Spec.toolName,
      p1_pick: "anchor",
      p2_pick: "bonus",
      transport,
    },
    p1Spec,
    p2Spec,
  );
  const twinEncoreUrl =
    typeof encoreUrls.twin_encore === "string"
      ? encoreUrls.twin_encore
      : shift_replay.replace("/scc/all-nighter?", "/scc/twin-encore?");
  const blitzUrl = cabinetCoachUrl(base, "credits-blitz", anchorTool, handoff);
  const marchUrl = cabinetCoachUrl(base, "marquee-march", anchorTool, handoff);
  const attractUrl = cabinetCoachUrl(base, "attract-mode", anchorTool, handoff);
  const playRunwayUrl = cabinetCoachUrl(base, "play-runway", anchorTool, handoff);

  const night_shift_frames = [
    {
      frame: 1,
      neon_line: "★ SHIFT START ★ PLAYER ONE SCOUT ★",
      action:
        "Cold-start path for a fresh wallet or scout agent — cheapest cabinet 5-step funnel before co-op.",
      url: playerOneUrl,
      mcp_hint: "scc_player_one",
    },
    {
      frame: 2,
      neon_line: "★ CO-OP BRIEFING ★ TAG TEAM ★",
      action: `Plan P1+P2 on ${p2Cabinet.display_name} anchor; session total was ${sessionTotal ?? "n/a"} µUSD on last twin victory.`,
      url: tagTeamUrl,
      mcp_hint: "scc_tag_team",
    },
    {
      frame: 3,
      neon_line: "★ TWIN ENCORE RECAP ★",
      action: "Re-open encore_frames (blitz, attract, tag-team rematch) from the last dual-co-op victory.",
      url: twinEncoreUrl,
      mcp_hint: "scc_twin_encore",
    },
    {
      frame: 4,
      neon_line: "★ BLITZ THE NIGHT ★ CREDITS STACK ★",
      action: "Queue 1–3 bonus cabinets with budget_micro_usd cap for sustained settles.",
      url: blitzUrl,
      mcp_hint: "scc_credits_blitz",
    },
    {
      frame: 5,
      neon_line: "★ MARQUEE HEAT ★ REORDER QUARTERS ★",
      action: "March hot cabinets before the overnight multi-settle walk.",
      url: marchUrl,
      mcp_hint: "scc_marquee_march",
    },
    {
      frame: 6,
      neon_line: "★ ATTRACT LOOP ★ IDLE BETWEEN SETTLES ★",
      action: "Frame 15 all-nighter + frame 14 twin-encore preserve blitz handoff on idle polls.",
      url: attractUrl,
      mcp_hint: "scc_attract_mode",
    },
    {
      frame: 7,
      neon_line: "★ 26-STEP RUNWAY ★ LAMINATED MAP ★",
      action: "Full Continue Screen including all-nighter step 26 after twin-encore.",
      url: playRunwayUrl,
      mcp_hint: "scc_play_runway",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/all-nighter/v1",
    all_nighter_title: "ALL NIGHTER — sustained co-op session planner",
    neon_banner: "★ ALL NIGHTER ★ KEEP THE FLOOR HOT ★ STACK QUARTERS TIL DAWN ★",
    session: encorePlan.session,
    player_one_cabinet: encorePlan.player_one_cabinet,
    player_two_cabinet: encorePlan.player_two_cabinet,
    session_total_micro_usd: sessionTotal,
    transport: encorePlan.transport,
    pay_to: config.payTo,
    network: config.network,
    twin_encore_snapshot: {
      encore_frames_count: Array.isArray(encorePlan.encore_frames)
        ? encorePlan.encore_frames.length
        : 0,
      handoff_preserved: encorePlan.handoff_preserved,
    },
    handoff_preserved: {
      queue_depth: handoff.queue_depth ?? null,
      budget_micro_usd: handoff.budget_micro_usd ?? null,
      prefer_hot: handoff.prefer_hot === false ? false : true,
    },
    night_shift_frames,
    shift_prerequisite:
      "Complete twin-encore encore_prerequisite (dual-prize victory_steps durable) before running night_shift_frames 4+ blitz — scouts may start at frame 1 without prior settle.",
    agent_loop: [
      "1. After twin-encore (runway step 25) agents call GET /scc/all-nighter with the same co-op + blitz handoff.",
      "2. Walk night_shift_frames: scouts frame 1→2; returning agents jump to frame 3 twin-encore recap or frame 4 credits-blitz.",
      "3. urls.all_nighter preserves transport, picks, queue_depth, and budget_micro_usd for overnight retries.",
      "4. attract-mode frame 15 and play-runway step 26 document this shift coach.",
      "5. Loop frame 6 attract between settles; frame 7 play-runway lists the full 26-step funnel.",
    ],
    urls: {
      ...encoreUrls,
      all_nighter: shift_replay,
      twin_encore: twinEncoreUrl,
      player_one: playerOneUrl,
      tag_team: tagTeamUrl,
      credits_blitz: blitzUrl,
      marquee_march: marchUrl,
      attract_mode: attractUrl,
      play_runway: playRunwayUrl,
    },
    mcp_tool: "scc_all_nighter",
    http_all_nighter_url: shift_replay,
    guidance:
      "Sustained revenue UX — composes twin-encore then maps night_shift_frames for autonomous agents running multi-hour co-op + blitz sessions without facilitator I/O.",
  };

  if (input.include_twin_encore === true) {
    out.twin_encore = encorePlan;
  }

  return out;
}