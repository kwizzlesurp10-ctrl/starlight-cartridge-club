import { resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildPlayerOne, parsePlayerOnePick, type PlayerOneInput, type PlayerOnePick } from "./player-one.ts";
import {
  buildPlayerTwo,
  buildPlayerTwoReplayUrl,
  parsePlayerTwoPick,
  type PlayerTwoInput,
  type PlayerTwoPick,
} from "./player-two.ts";
import type { StarlightToolSpec } from "./catalog.ts";
import type { PayGateTransport } from "./pay-gate.ts";
import { appendCabinetAnchorReplay } from "./replay-url.ts";

export interface TagTeamInput {
  /** Pin P1 cabinet (optional — else p1_pick / intent cold-start). */
  tool_name?: string;
  call_id?: string;
  intent?: string;
  p1_pick?: PlayerOnePick;
  /** Pin P2 cabinet. */
  next_tool_name?: string;
  next_call_id?: string;
  p2_pick?: PlayerTwoPick;
  include_player_one?: boolean;
  include_player_two?: boolean;
  /** Preserved on co-op replay URLs (split-quarter / sync-coin / dual-prize). */
  transport?: PayGateTransport;
}

function sumMicroUsd(a: string, b: string): string {
  try {
    return String(BigInt(a) + BigInt(b));
  } catch {
    return a;
  }
}

/** Stable replay URL preserving P1/P2 selection params. */
export function buildTagTeamReplayUrl(
  base: string,
  input: TagTeamInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const params = new URLSearchParams();
  const callIdHint = typeof input.call_id === "string" ? input.call_id.trim() : "";
  const toolNameHint = typeof input.tool_name === "string" ? input.tool_name.trim() : "";
  const hadP1Anchor = !!(callIdHint || toolNameHint);
  if (hadP1Anchor) {
    appendCabinetAnchorReplay(params, p1, input, {
      tool: "tool_name",
      call: "call_id",
    });
  } else {
    const intent = typeof input.intent === "string" ? input.intent.trim() : "";
    if (intent) params.set("intent", intent);
    params.set("p1_pick", input.p1_pick ?? (intent ? "intent" : "cheapest"));
  }
  const nextCallHint = typeof input.next_call_id === "string" ? input.next_call_id.trim() : "";
  const nextToolHint = typeof input.next_tool_name === "string" ? input.next_tool_name.trim() : "";
  if (nextToolHint || nextCallHint) {
    appendCabinetAnchorReplay(
      params,
      p2,
      { tool_name: input.next_tool_name, call_id: input.next_call_id },
      { tool: "next_tool_name", call: "next_call_id" },
    );
  } else {
    params.set("p2_pick", input.p2_pick ?? "bonus");
  }
  if (input.transport === "http" || input.transport === "mcp" || input.transport === "a2a") {
    params.set("transport", input.transport);
  }
  return `${base}/scc/tag-team?${params.toString()}`;
}

/** Free TAG TEAM — dual P1+P2 co-op session planner in one call (zero USDC). */
export async function buildTagTeam(
  config: RuntimeConfig,
  input: TagTeamInput,
): Promise<Record<string, unknown>> {
  const p1Input: PlayerOneInput = {
    tool_name: input.tool_name,
    call_id: input.call_id,
    intent: input.intent,
    pick: input.p1_pick,
  };

  const playerOnePlan = await buildPlayerOne(config, p1Input);
  const p1Cabinet = playerOnePlan.cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };

  const p2Input: PlayerTwoInput = {
    tool_name: p1Cabinet.tool_name,
    call_id: p1Cabinet.call_id,
    next_tool_name: input.next_tool_name,
    next_call_id: input.next_call_id,
    pick: input.p2_pick,
  };

  const playerTwoPlan = await buildPlayerTwo(config, p2Input);
  const p2Cabinet = playerTwoPlan.player_two_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };

  const p1Spec = resolvePaidCabinet(p1Cabinet.tool_name, p1Cabinet.call_id);
  const p2Spec = resolvePaidCabinet(p2Cabinet.tool_name, p2Cabinet.call_id);
  if (!p1Spec || !p2Spec) {
    throw new Error("Tag team could not resolve P1/P2 cabinets.");
  }

  const base = config.publicBaseUrl;
  const tag_team_replay = buildTagTeamReplayUrl(base, input, p1Spec, p2Spec);
  const player_two_replay = buildPlayerTwoReplayUrl(base, p1Spec, p2Spec, p2Input);
  const session_total_micro_usd = sumMicroUsd(
    p1Cabinet.amount_micro_usd,
    p2Cabinet.amount_micro_usd,
  );

  const first_coin_sequence =
    (playerOnePlan.first_coin_sequence as unknown[] | undefined) ?? [];
  const second_coin_sequence =
    (playerTwoPlan.second_coin_sequence as unknown[] | undefined) ?? [];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/tag-team/v1",
    tag_title: "TAG TEAM — dual-wallet co-op mission planner",
    neon_banner: "★ TAG TEAM ★ P1 + P2 ★ TWO COINS ★ TWO CABINETS ★",
    session: {
      cabinets: 2,
      session_total_micro_usd,
      session_total_usd_note: "Sum of two independent x402 authorizations — settle P1 before arming P2.",
      p1_micro_usd: p1Cabinet.amount_micro_usd,
      p2_micro_usd: p2Cabinet.amount_micro_usd,
    },
    player_one_selection: playerOnePlan.selection,
    player_two_selection: playerTwoPlan.selection,
    player_one_cabinet: p1Cabinet,
    player_two_cabinet: p2Cabinet,
    first_coin_sequence,
    second_coin_sequence,
    tag_team_sequence: [
      { team_step: 1, role: "PLAYER 1", phases: first_coin_sequence },
      { team_step: 2, role: "PLAYER 2", phases: second_coin_sequence },
    ],
    dual_agent_note: playerTwoPlan.dual_agent_note,
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Cold dual agents: GET /scc/tag-team — default p1_pick cheapest + p2_pick bonus cross-sell.",
      "2. Pin P1: tool_name= or intent= + p1_pick; pin P2: next_tool_name= or p2_pick.",
      "3. Run first_coin_sequence (P1) with wallet A; after P1 settles, run second_coin_sequence (P2) with wallet B.",
      "4. Mint fresh Idempotency-Key per agent per POST — never share PAYMENT-SIGNATURE across cabinets.",
      "5. Play-runway step 20 embeds this coach; steps 21–22 team-clear + split-quarter for dual checklists and PaymentPayload lint.",
      "6. Attract-mode frames 9–10 loop tag-team then team-clear for dual-wallet missions.",
    ],
    urls: {
      tag_team: tag_team_replay,
      player_one: `${base}/scc/player-one?tool_name=${encodeURIComponent(p1Cabinet.tool_name)}`,
      player_two: player_two_replay,
      insert_continue: playerTwoPlan.urls
        ? (playerTwoPlan.urls as { insert_continue?: string }).insert_continue
        : undefined,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(p1Cabinet.tool_name)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(p1Cabinet.tool_name)}`,
    },
    mcp_tool: "scc_tag_team",
    http_tag_team_url: tag_team_replay,
    guidance:
      "Zero facilitator I/O; composes player-one + player-two into one TAG TEAM mission with summed micro-USDC and replay-stable URLs for dual-agent conversion.",
  };

  if (input.include_player_one === true) {
    out.embedded_player_one = playerOnePlan;
  }
  if (input.include_player_two === true) {
    out.embedded_player_two = playerTwoPlan;
  }

  return out;
}