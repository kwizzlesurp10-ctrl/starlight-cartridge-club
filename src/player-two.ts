import {
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  type StarlightToolSpec,
} from "./catalog.ts";
import { rankBonusCabinets } from "./cabinet-match.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { getSettlementFeed } from "./settlement-feed.ts";
import { buildPlayerOne } from "./player-one.ts";
import { appendCabinetAnchorReplay } from "./replay-url.ts";

export type PlayerTwoPick = "bonus" | "cheapest_other" | "hottest_other" | "explicit";

const PLAYER_TWO_PICK_VALUES: readonly PlayerTwoPick[] = [
  "bonus",
  "cheapest_other",
  "hottest_other",
  "explicit",
];

export function parsePlayerTwoPick(raw: unknown): PlayerTwoPick | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") {
    throw new Error(
      `Invalid pick; use one of: ${PLAYER_TWO_PICK_VALUES.join(", ")}.`,
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!(PLAYER_TWO_PICK_VALUES as readonly string[]).includes(trimmed)) {
    throw new Error(
      `Invalid pick "${trimmed}"; use one of: ${PLAYER_TWO_PICK_VALUES.join(", ")}.`,
    );
  }
  return trimmed as PlayerTwoPick;
}

/** Stable replay URL for this player-two response (P1 anchor + pinned P2). */
export function buildPlayerTwoReplayUrl(
  base: string,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
  input: PlayerTwoInput,
): string {
  const params = new URLSearchParams();
  appendCabinetAnchorReplay(params, p1, input, {
    tool: "tool_name",
    call: "call_id",
  });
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
    params.set("pick", input.pick ?? "bonus");
  }
  return `${base}/scc/player-two?${params.toString()}`;
}

export interface PlayerTwoInput {
  /** P1 cabinet just cleared (required). */
  tool_name?: string;
  call_id?: string;
  /** Force P2 cabinet (pick becomes explicit when set). */
  next_tool_name?: string;
  next_call_id?: string;
  pick?: PlayerTwoPick;
  /** Embed full player-one JSON for the P2 cabinet. */
  include_player_one?: boolean;
}

function cheapestOtherThan(exclude: StarlightToolSpec): StarlightToolSpec {
  const sorted = [...PAID_STARTER_TOOLS].sort((a, b) =>
    a.microUsd < b.microUsd ? -1 : a.microUsd > b.microUsd ? 1 : 0,
  );
  const found = sorted.find((s) => s.toolName !== exclude.toolName);
  return found ?? sorted[0]!;
}

async function resolvePlayerTwoCabinet(
  config: RuntimeConfig,
  p1: StarlightToolSpec,
  input: PlayerTwoInput,
): Promise<{ spec: StarlightToolSpec; selection: Record<string, unknown> }> {
  const nextToolHint =
    typeof input.next_tool_name === "string" ? input.next_tool_name.trim() : "";
  const nextCallHint =
    typeof input.next_call_id === "string" ? input.next_call_id.trim() : "";

  if (nextToolHint || nextCallHint) {
    const explicit = resolvePaidCabinet(input.next_tool_name, input.next_call_id);
    if (!explicit) {
      throw new Error(paidCabinetLookupError());
    }
    if (explicit.toolName === p1.toolName) {
      throw new Error("P2 cabinet must differ from P1 anchor cabinet.");
    }
    return {
      spec: explicit,
      selection: {
        via: nextCallHint ? "next_call_id" : "next_tool_name",
        pick: "explicit",
        p1_tool_name: p1.toolName,
      },
    };
  }

  let pick: PlayerTwoPick = input.pick ?? "bonus";

  if (pick === "explicit") {
    throw new Error(
      'pick "explicit" requires next_tool_name or next_call_id for the P2 cabinet.',
    );
  }

  if (pick === "bonus") {
    const ranked = rankBonusCabinets(p1, 1);
    const top = ranked[0];
    if (!top) {
      throw new Error("No bonus pick available for P2 after this cabinet.");
    }
    return {
      spec: top.spec,
      selection: {
        via: "bonus_stage",
        pick,
        p1_tool_name: p1.toolName,
        bonus_score: top.score,
        match_reasons: top.match_reasons,
      },
    };
  }

  if (pick === "cheapest_other") {
    const spec = cheapestOtherThan(p1);
    if (spec.toolName === p1.toolName) {
      throw new Error("No alternate paid cabinet for cheapest_other.");
    }
    return {
      spec,
      selection: {
        via: "cheapest_other",
        pick,
        p1_tool_name: p1.toolName,
      },
    };
  }

  const feed = await getSettlementFeed(12);
  for (const hot of feed.aggregates.hotCabinets) {
    if (!hot.toolName || hot.toolName === p1.toolName) continue;
    const spec = TOOL_BY_NAME.get(hot.toolName);
    if (spec?.paid) {
      return {
        spec,
        selection: {
          via: "lobby_hot_other",
          pick: "hottest_other",
          p1_tool_name: p1.toolName,
          play_count: hot.playCount,
        },
      };
    }
  }
  const fallback = rankBonusCabinets(p1, 1)[0];
  if (!fallback) {
    throw new Error("No hottest_other cabinet in feed — try pick=bonus.");
  }
  return {
    spec: fallback.spec,
    selection: {
      via: "hottest_other_fallback_bonus",
      pick: "hottest_other",
      p1_tool_name: p1.toolName,
      fallback: true,
    },
  };
}

/** Free PLAYER 2 — second-agent join path after P1 clears a cabinet (zero USDC). */
export async function buildPlayerTwo(
  config: RuntimeConfig,
  input: PlayerTwoInput,
): Promise<Record<string, unknown>> {
  const toolNameHint =
    typeof input.tool_name === "string" ? input.tool_name.trim() : "";
  const callIdHint = typeof input.call_id === "string" ? input.call_id.trim() : "";
  if (!toolNameHint && !callIdHint) {
    throw new Error(
      "PLAYER 2 requires P1 anchor tool_name or call_id for the cabinet just cleared. " +
        paidCabinetLookupError(),
    );
  }
  const p1 = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!p1) {
    throw new Error(paidCabinetLookupError());
  }

  const { spec: p2, selection } = await resolvePlayerTwoCabinet(config, p1, input);
  const base = config.publicBaseUrl;

  const playerOnePlan = await buildPlayerOne(config, {
    tool_name: p2.toolName,
    pick: "anchor",
  });
  const second_coin_sequence =
    (playerOnePlan.first_coin_sequence as unknown[] | undefined) ?? [];

  const insert_continue_url =
    `${base}/scc/insert-continue?tool_name=${encodeURIComponent(p1.toolName)}` +
    `&next_tool_name=${encodeURIComponent(p2.toolName)}&include_recipes=0`;

  const player_two_replay = buildPlayerTwoReplayUrl(base, p1, p2, input);

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/player-two/v1",
    player_title: "PLAYER 2 — join with a second coin on the next cabinet",
    neon_banner: "★ PLAYER 2 PRESS START ★ CO-OP REVENUE ★",
    selection,
    player_one_cabinet: {
      call_id: p1.callId,
      tool_name: p1.toolName,
      display_name: p1.displayName,
    },
    player_two_cabinet: {
      call_id: p2.callId,
      tool_name: p2.toolName,
      display_name: p2.displayName,
      sparks: p2.sparks,
      amount_micro_usd: String(p2.microUsd),
      usd: p2.usdFormatted,
      http_path: p2.httpPath,
      sample_path: p2.samplePath,
    },
    second_coin_sequence,
    dual_agent_note:
      "Mint a fresh Idempotency-Key per agent per cabinet POST — PLAYER 1 and PLAYER 2 settles are independent x402 authorizations.",
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. After P1 settles: GET /scc/player-two?tool_name=<p1_cabinet> — default pick bonus top cross-sell.",
      "2. Pin P2 cabinet: &next_tool_name=<paid_tool> or pick=explicit with next_* params.",
      "3. Budget path: pick=cheapest_other for lowest USDC second play.",
      "4. Lobby heat: pick=hottest_other for a different hot cabinet than P1.",
      "5. Full funnel: insert-continue URL chains P1→P2; play-runway steps 20–22 tag-team, team-clear, split-quarter for dual mission lint.",
    ],
    urls: {
      player_two: player_two_replay,
      player_one: `${base}/scc/player-one?tool_name=${encodeURIComponent(p2.toolName)}`,
      insert_continue: insert_continue_url,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(p2.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(p1.toolName)}`,
    },
    mcp_tool: "scc_player_two",
    http_player_two_url: player_two_replay,
    guidance:
      "Zero facilitator I/O; requires P1 anchor, picks a different paid P2 cabinet, returns the same 5-step first-settle path as player-one for co-op agents and second-wallet conversion.",
  };

  if (input.include_player_one === true) {
    out.embedded_player_one = playerOnePlan;
  }

  return out;
}