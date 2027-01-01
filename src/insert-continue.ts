import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import { buildBonusStage, type BonusStageInput } from "./bonus-stage.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildPlayRunway, type PlayRunwayInput } from "./play-runway.ts";
import type { CoinSlotTransport } from "./coin-slot.ts";

export interface InsertContinueInput {
  tool_name?: string;
  call_id?: string;
  intent?: string;
  next_tool_name?: string;
  next_call_id?: string;
  bonus_rank?: number;
  transport?: CoinSlotTransport;
  include_runway?: boolean;
  include_recipes?: boolean;
}

/** INSERT COIN TO CONTINUE — pick bonus-stage successor and embed full play-runway. */
export function buildInsertContinue(
  config: RuntimeConfig,
  input: InsertContinueInput,
): Record<string, unknown> {
  const includeRunway = input.include_runway !== false;
  const clearedIntent = typeof input.intent === "string" ? input.intent.trim() : "";

  const bonusInput: BonusStageInput = {
    tool_name: input.tool_name,
    call_id: input.call_id,
    intent: clearedIntent || undefined,
    max_results: 5,
  };

  const bonusStage = buildBonusStage(config, bonusInput) as {
    cleared_cabinet: { tool_name: string; call_id: string; display_name: string };
    bonus_cabinets: Array<{
      rank: number;
      tool_name: string;
      call_id: string;
      display_name: string;
      bonus_score: number;
      play_runway_url: string;
      amount_micro_usd: string;
      sparks: number;
      usd: string;
    }>;
  };

  const bonusList = bonusStage.bonus_cabinets;
  if (!bonusList.length) {
    throw new Error("No bonus cabinets available for continue — try cabinet-match instead.");
  }

  let nextSpec: StarlightToolSpec | null = null;
  let selection: Record<string, unknown> = {};

  const nextByName = input.next_tool_name?.trim();
  const nextByCall = input.next_call_id?.trim();
  if (nextByName || nextByCall) {
    nextSpec = resolvePaidCabinet(nextByName, nextByCall);
    if (!nextSpec) {
      throw new Error(`Unknown next cabinet. ${paidCabinetLookupError()}`);
    }
    if (nextSpec.toolName === bonusStage.cleared_cabinet.tool_name) {
      throw new Error("next_tool_name must differ from the cabinet you just cleared.");
    }
    selection = {
      via: nextByCall ? "next_call_id" : "next_tool_name",
      next_tool_name: nextSpec.toolName,
      next_call_id: nextSpec.callId,
    };
  } else {
    const rankRaw = input.bonus_rank ?? 1;
    const rank = Math.min(bonusList.length, Math.max(1, Math.floor(rankRaw)));
    const pick = bonusList[rank - 1];
    if (!pick) {
      throw new Error(`bonus_rank ${rank} out of range (1–${bonusList.length}).`);
    }
    nextSpec = TOOL_BY_NAME.get(pick.tool_name) ?? null;
    if (!nextSpec) {
      throw new Error(`Bonus pick ${pick.tool_name} is not a paid cabinet.`);
    }
    selection = {
      via: "bonus_rank",
      bonus_rank: rank,
      bonus_score: pick.bonus_score,
    };
  }

  const base = config.publicBaseUrl;
  const cleared = bonusStage.cleared_cabinet;

  const runwayInput: PlayRunwayInput = {
    tool_name: nextSpec.toolName,
    transport: input.transport ?? "all",
    include_recipes: input.include_recipes,
  };

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/insert-continue/v1",
    insert_continue:
      "INSERT COIN TO CONTINUE — the high score saved; the next cabinet is armed with a full 24-step runway.",
    cleared_cabinet: cleared,
    next_cabinet: {
      call_id: nextSpec.callId,
      tool_name: nextSpec.toolName,
      display_name: nextSpec.displayName,
      sparks: nextSpec.sparks,
      amount_micro_usd: String(nextSpec.microUsd),
      usd: nextSpec.usdFormatted,
      http_path: nextSpec.httpPath,
      sample_path: nextSpec.samplePath,
    },
    selection,
    bonus_stage_snapshot: {
      suggestions: bonusList.length,
      picked_from: selection.via,
      all_bonus_tool_names: bonusList.map((c) => c.tool_name),
    },
    pay_to: config.payTo,
    network: config.network,
    urls: {
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(cleared.tool_name)}`,
      next_play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(nextSpec.toolName)}`,
      next_coin_slot: `${base}/scc/coin-slot?tool_name=${encodeURIComponent(nextSpec.toolName)}`,
      next_tap_play: `${base}/scc/tap-play?tool_name=${encodeURIComponent(nextSpec.toolName)}`,
      next_live_http: `${base}${nextSpec.httpPath}`,
      next_sample: `${base}${nextSpec.samplePath}`,
    },
    agent_loop: [
      "1. You cleared a cabinet — call prize-ticket if you still need receipt decode.",
      "2. This response picked the next bonus cabinet and (by default) embeds its play-runway.",
      "3. Run runway steps 5–8: pay-gate (5) → replay-shield (6) → tap-play (7) → settle once (8) with Idempotency-Key.",
      "4. After settle: prize-ticket (9) → bonus-stage (10) → insert-continue (11) → score-chalk (12) → combo-flame (13) → credits-blitz (14) → marquee-march (15) → victory-lap (16) → attract-mode (17) → player-one (18) → player-two (19) → tag-team (20) → team-clear (21) for co-op combo plays.",
    ],
    mcp_tool: "scc_insert_continue",
    http_insert_continue_url: `${base}/scc/insert-continue`,
    guidance:
      "One-shot continuation for autonomous agents after bonus-stage — avoids a second round-trip to fetch play-runway for the top bonus pick.",
  };

  if (includeRunway) {
    out.next_play_runway = buildPlayRunway(config, runwayInput);
  }

  return out;
}