import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";
import {
  buildTagTeam,
  buildTagTeamReplayUrl,
  type TagTeamInput,
} from "./tag-team.ts";

export interface TeamClearInput extends TagTeamInput {
  /** Embed full tag-team JSON (default false). */
  include_tag_team?: boolean;
}

function buildCabinetSettleChecklist(
  base: string,
  spec: StarlightToolSpec,
): Array<Record<string, unknown>> {
  const tn = spec.toolName;
  const enc = encodeURIComponent(tn);
  return [
    {
      step: "replay-shield",
      url: `${base}/scc/replay-shield?tool_name=${enc}`,
      mcp_tool: "scc_replay_shield",
    },
    {
      step: "pay-gate",
      url: `${base}/scc/pay-gate?tool_name=${enc}`,
      mcp_tool: "scc_pay_gate",
    },
    {
      step: "tap-play",
      url: `${base}/scc/tap-play?tool_name=${enc}`,
      mcp_tool: "scc_tap_play",
    },
    {
      step: "live-settle",
      url: `${base}${spec.httpPath}`,
      http_method: "POST",
      note: "PAYMENT-SIGNATURE + fresh Idempotency-Key per wallet/agent",
    },
    {
      step: "prize-ticket",
      url: `${base}/scc/prize-ticket?tool_name=${enc}`,
      mcp_tool: "scc_prize_ticket",
    },
    {
      step: "score-chalk",
      url: `${base}/scc/score-chalk?tool_name=${enc}`,
      mcp_tool: "scc_score_chalk",
    },
  ];
}

/** Stable replay URL — same handoff params as tag-team on /scc/team-clear. */
export function buildTeamClearReplayUrl(
  base: string,
  input: TeamClearInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const tagReplay = buildTagTeamReplayUrl(base, input, p1, p2);
  return tagReplay.replace("/scc/tag-team?", "/scc/team-clear?");
}

/** Free TEAM CLEAR — tag-team mission plus per-cabinet settle checklists (zero USDC). */
export async function buildTeamClear(
  config: RuntimeConfig,
  input: TeamClearInput,
): Promise<Record<string, unknown>> {
  const tagPlan = (await buildTagTeam(config, input)) as Record<string, unknown>;
  const p1Cabinet = tagPlan.player_one_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };
  const p2Cabinet = tagPlan.player_two_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };

  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("Team clear could not resolve P1/P2 cabinet specs.");
  }

  const base = config.publicBaseUrl;
  const team_clear_replay = buildTeamClearReplayUrl(base, input, p1Spec, p2Spec);
  const tagReplay =
    typeof (tagPlan.urls as { tag_team?: string } | undefined)?.tag_team === "string"
      ? (tagPlan.urls as { tag_team: string }).tag_team
      : buildTagTeamReplayUrl(base, input, p1Spec, p2Spec);

  const clear_rows = [
    {
      clear_sequence: 1,
      role: "PLAYER 1",
      tool_name: p1Cabinet.tool_name,
      call_id: p1Cabinet.call_id,
      display_name: p1Cabinet.display_name,
      amount_micro_usd: p1Cabinet.amount_micro_usd,
      usd: p1Cabinet.usd,
      settle_checklist: buildCabinetSettleChecklist(base, p1Spec),
      clear_banner: "CLEAR 1 — P1 drops the first quarter before P2 arms.",
      wallet_hint: "Wallet A — settle completely before starting P2 checklist.",
    },
    {
      clear_sequence: 2,
      role: "PLAYER 2",
      tool_name: p2Cabinet.tool_name,
      call_id: p2Cabinet.call_id,
      display_name: p2Cabinet.display_name,
      amount_micro_usd: p2Cabinet.amount_micro_usd,
      usd: p2Cabinet.usd,
      settle_checklist: buildCabinetSettleChecklist(base, p2Spec),
      clear_banner: "CLEAR 2 — P2 independent settle after P1 receipt is durable.",
      wallet_hint: "Wallet B — new Idempotency-Key; never reuse P1 PAYMENT-SIGNATURE.",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/team-clear/v1",
    clear_title: "TEAM CLEAR — dual-cabinet settle finale after TAG TEAM",
    neon_banner: "★ TEAM CLEAR ★ BOTH QUARTERS ★ CHECKLIST MODE ★",
    session: tagPlan.session,
    player_one_selection: tagPlan.player_one_selection,
    player_two_selection: tagPlan.player_two_selection,
    player_one_cabinet: p1Cabinet,
    player_two_cabinet: p2Cabinet,
    first_coin_sequence: tagPlan.first_coin_sequence,
    second_coin_sequence: tagPlan.second_coin_sequence,
    tag_team_sequence: tagPlan.tag_team_sequence,
    clear_rows,
    dual_agent_note: tagPlan.dual_agent_note,
    pay_to: tagPlan.pay_to,
    network: tagPlan.network,
    agent_loop: [
      "1. After tag-team planning (runway step 20), call GET /scc/team-clear with the same P1/P2 params.",
      "2. Walk clear_rows[0] settle_checklist for P1 wallet — shield → gate → tap → POST → prize-ticket → score-chalk.",
      "3. Only after P1 is durable: walk clear_rows[1] for P2 with a fresh Idempotency-Key.",
      "4. urls.team_clear preserves replay params (mirrors tag-team handoff on /scc/team-clear).",
      "5. Attract-mode frame 10 loops team-clear after dual mission planning.",
      "6. Runway step 22 split-quarter — POST both PaymentPayloads for offline dual lint before settles.",
      "7. Runway step 23 sync-coin — after split-quarter ready, walk sync_strike_rows P1 fire then P2 fire.",
      "8. Runway step 24 dual-prize — after both co-op settles, walk prize_rows victory_steps per wallet.",
    ],
    urls: {
      ...(tagPlan.urls as Record<string, unknown>),
      team_clear: team_clear_replay,
      tag_team: tagReplay,
      split_quarter: team_clear_replay.replace("/scc/team-clear?", "/scc/split-quarter?"),
      sync_coin: team_clear_replay.replace("/scc/team-clear?", "/scc/sync-coin?"),
      dual_prize: team_clear_replay.replace("/scc/team-clear?", "/scc/dual-prize?"),
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(p1Cabinet.tool_name)}`,
    },
    mcp_tool: "scc_team_clear",
    http_team_clear_url: team_clear_replay,
    guidance:
      "Zero facilitator I/O; composes tag-team then expands lap-style settle_checklists for each co-op cabinet.",
  };

  if (input.include_tag_team === true) {
    out.embedded_tag_team = tagPlan;
  }

  return out;
}