import {
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  type StarlightToolSpec,
} from "./catalog.ts";
import { buildCabinetMatch } from "./cabinet-match.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { getSettlementFeed } from "./settlement-feed.ts";
import { appendCabinetAnchorReplay } from "./replay-url.ts";

export type PlayerOnePick = "cheapest" | "hottest" | "intent" | "anchor";

const PLAYER_ONE_PICK_VALUES: readonly PlayerOnePick[] = [
  "cheapest",
  "hottest",
  "intent",
  "anchor",
];

/** Rejects unknown pick strings (HTTP query typos must not silently fall through). */
export function parsePlayerOnePick(raw: unknown): PlayerOnePick | undefined {
  if (raw === undefined || raw === null || raw === "") return undefined;
  if (typeof raw !== "string") {
    throw new Error(
      `Invalid pick; use one of: ${PLAYER_ONE_PICK_VALUES.join(", ")}.`,
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (!(PLAYER_ONE_PICK_VALUES as readonly string[]).includes(trimmed)) {
    throw new Error(
      `Invalid pick "${trimmed}"; use one of: ${PLAYER_ONE_PICK_VALUES.join(", ")}.`,
    );
  }
  return trimmed as PlayerOnePick;
}

function intentHasMatchableTokens(intent: string): boolean {
  return intent
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .some((t) => t.length > 1);
}

export interface PlayerOneInput {
  tool_name?: string;
  call_id?: string;
  intent?: string;
  /** How to choose a cabinet when anchor is unset (default cheapest, or intent when intent is set). */
  pick?: PlayerOnePick;
}

function cheapestPaidCabinet(): StarlightToolSpec {
  return [...PAID_STARTER_TOOLS].sort((a, b) =>
    a.microUsd < b.microUsd ? -1 : a.microUsd > b.microUsd ? 1 : 0,
  )[0]!;
}

async function resolvePlayerOneCabinet(
  config: RuntimeConfig,
  input: PlayerOneInput,
): Promise<{ spec: StarlightToolSpec; selection: Record<string, unknown> }> {
  const toolNameHint =
    typeof input.tool_name === "string" ? input.tool_name.trim() : "";
  const callIdHint = typeof input.call_id === "string" ? input.call_id.trim() : "";
  if (toolNameHint || callIdHint) {
    const anchored = resolvePaidCabinet(input.tool_name, input.call_id);
    if (!anchored) {
      throw new Error(paidCabinetLookupError());
    }
    return {
      spec: anchored,
      selection: {
        via: callIdHint ? "call_id" : "tool_name",
        pick: "anchor",
      },
    };
  }

  const intent = typeof input.intent === "string" ? input.intent.trim() : "";
  let pick: PlayerOnePick = input.pick ?? (intent ? "intent" : "cheapest");
  if (pick === "anchor") {
    throw new Error(paidCabinetLookupError());
  }

  if (pick === "intent") {
    if (!intent) {
      throw new Error('pick "intent" requires a non-empty intent string.');
    }
    if (!intentHasMatchableTokens(intent)) {
      throw new Error(
        `Intent "${intent}" has no matchable tokens — use words longer than one character.`,
      );
    }
    const match = buildCabinetMatch(config, { intent, max_results: 1 });
    const top = (match.matches as Array<Record<string, unknown>> | undefined)?.[0];
    if (!top?.tool_name) {
      throw new Error(`No cabinet matched intent "${intent}".`);
    }
    const reasons = Array.isArray(top.match_reasons)
      ? (top.match_reasons as string[])
      : [];
    const score = typeof top.score === "number" ? top.score : 0;
    if (score <= 0 || reasons.includes("default:starter-batch-top-cabinets")) {
      throw new Error(`No cabinet matched intent "${intent}".`);
    }
    const toolName = String(top.tool_name);
    const spec = TOOL_BY_NAME.get(toolName);
    if (!spec?.paid) {
      throw new Error(`No cabinet matched intent "${intent}".`);
    }
    return {
      spec,
      selection: {
        via: "intent_match",
        pick,
        intent,
        match_score: top.score ?? null,
        match_reasons: top.match_reasons ?? [],
      },
    };
  }

  if (pick === "hottest") {
    const feed = await getSettlementFeed(12);
    const hot = feed.aggregates.hotCabinets[0];
    if (hot?.toolName) {
      const spec = TOOL_BY_NAME.get(hot.toolName);
      if (spec?.paid) {
        return {
          spec,
          selection: {
            via: "lobby_hot",
            pick,
            play_count: hot.playCount,
            fallback: false,
          },
        };
      }
    }
    const spec = cheapestPaidCabinet();
    return {
      spec,
      selection: {
        via: "lobby_hot_fallback_cheapest",
        pick,
        fallback: true,
        note: "No hot cabinets in feed sample — defaulted to cheapest paid cabinet.",
      },
    };
  }

  const spec = cheapestPaidCabinet();
  return {
    spec,
    selection: {
      via: "cheapest_paid",
      pick: "cheapest",
    },
  };
}

/** Stable replay URL for this player-one response. */
export function buildPlayerOneReplayUrl(
  base: string,
  input: PlayerOneInput,
  spec: StarlightToolSpec,
  selection: Record<string, unknown>,
): string {
  const params = new URLSearchParams();
  const via = typeof selection.via === "string" ? selection.via : "";
  const pick = selection.pick as PlayerOnePick | undefined;
  if (via === "call_id" || via === "tool_name" || pick === "anchor") {
    appendCabinetAnchorReplay(params, spec, input, {
      tool: "tool_name",
      call: "call_id",
    });
  } else {
    const intent = typeof input.intent === "string" ? input.intent.trim() : "";
    if (pick === "intent" && intent) {
      params.set("intent", intent);
      params.set("pick", "intent");
    } else if (pick === "hottest") {
      params.set("pick", "hottest");
    } else {
      params.set("pick", pick ?? "cheapest");
    }
  }
  return `${base}/scc/player-one?${params.toString()}`;
}

/** Free PLAYER 1 — cold-start shortest path to first paid settle (zero USDC). */
export async function buildPlayerOne(
  config: RuntimeConfig,
  input: PlayerOneInput,
): Promise<Record<string, unknown>> {
  const { spec, selection } = await resolvePlayerOneCabinet(config, input);
  const base = config.publicBaseUrl;
  const tn = spec.toolName;
  const player_one_replay = buildPlayerOneReplayUrl(base, input, spec, selection);

  const first_coin_sequence = [
    {
      sequence: 1,
      phase: "beat_1_attract",
      title: "FREE PLAY — sample output",
      url: `${base}${spec.samplePath}`,
      mcp_tool: "scc_free_demo",
    },
    {
      sequence: 2,
      phase: "quote",
      title: "Quote x402 v2 (offline)",
      url: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(tn)}`,
      mcp_tool: "scc_quote_lane",
    },
    {
      sequence: 3,
      phase: "replay_shield",
      title: "Replay shield — mint Idempotency-Key",
      url: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(tn)}`,
      mcp_tool: "scc_replay_shield",
    },
    {
      sequence: 4,
      phase: "fire_button",
      title: "Tap play — settle blueprint",
      url: `${base}/scc/tap-play?tool_name=${encodeURIComponent(tn)}`,
      mcp_tool: "scc_tap_play",
    },
    {
      sequence: 5,
      phase: "settle",
      title: "Insert coin — POST once",
      url: `${base}${spec.httpPath}`,
      http_method: "POST",
      headers: ["PAYMENT-SIGNATURE", "Idempotency-Key", "Content-Type: application/json"],
      amount_micro_usd: String(spec.microUsd),
      usd: spec.usdFormatted,
    },
  ];

  return {
    schema: "starlight-cartridge-club/player-one/v1",
    player_title: "PLAYER 1 — press start for your first paid play",
    neon_banner: "★ PLAYER 1 READY ★ INSERT COIN ★",
    selection,
    cabinet: {
      call_id: spec.callId,
      tool_name: tn,
      display_name: spec.displayName,
      sparks: spec.sparks,
      amount_micro_usd: String(spec.microUsd),
      usd: spec.usdFormatted,
      http_path: spec.httpPath,
      sample_path: spec.samplePath,
    },
    first_coin_sequence,
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Cold agents: call GET /scc/player-one (no tool_name) — default pick cheapest paid cabinet.",
      "2. With intent: ?intent=dsse or pick=intent — cabinet-match top pick + same 5-step coin path.",
      "3. Lobby heat: ?pick=hottest — privacy-safe hotCabinets leader, else cheapest fallback.",
      "4. After first settle: player-two, tag-team, or team-clear for co-op, play-runway (21 steps), or attract-mode frame 7 for scouts.",
      "5. Refer another scout: ?tool_name=<cabinet> pins PLAYER 1 to that cabinet (anchor pick).",
    ],
    urls: {
      player_one: player_one_replay,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(tn)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(tn)}`,
      cabinet_match: `${base}/scc/cabinet-match`,
      playbook: `${base}/scc/playbook`,
      spark_meter: `${base}/scc/spark-meter`,
    },
    mcp_tool: "scc_player_one",
    http_player_one_url: player_one_replay,
    guidance:
      "Zero facilitator I/O; picks a paid cabinet and returns the shortest 5-step path from free sample through tap-play to live POST — optimized for first x402 conversion.",
  };
}