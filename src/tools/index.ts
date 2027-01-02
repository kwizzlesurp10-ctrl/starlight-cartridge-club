import {
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  TOOL_BY_SLUG,
  type StarlightToolSpec,
} from "../catalog.ts";
import { buildAgentQuickstart } from "../agent-quickstart.ts";
import { buildLiveLobbyHints } from "../lobby-board.ts";
import { buildCabinetMatch } from "../cabinet-match.ts";
import { buildCoinSlot, type CoinSlotTransport } from "../coin-slot.ts";
import { buildPlayRunway, type PlayRunwayInput } from "../play-runway.ts";
import { buildPayGate, type PayGateTransport } from "../pay-gate.ts";
import { buildTapPlay, type TapPlayTransport } from "../tap-play.ts";
import { buildPrizeTicket, type PrizeTicketTransport } from "../prize-ticket.ts";
import { buildBonusStage, type BonusStageInput } from "../bonus-stage.ts";
import { buildInsertContinue, type InsertContinueInput } from "../insert-continue.ts";
import { buildReplayShield, type ReplayShieldInput } from "../replay-shield.ts";
import { buildComboFlame, type ComboFlameInput } from "../combo-flame.ts";
import { buildCreditsBlitz, type CreditsBlitzInput } from "../credits-blitz.ts";
import { buildMarqueeMarch, type MarqueeMarchInput } from "../marquee-march.ts";
import { buildVictoryLap, type VictoryLapInput } from "../victory-lap.ts";
import { buildAttractMode, type AttractModeInput } from "../attract-mode.ts";
import {
  buildPlayerOne,
  parsePlayerOnePick,
  type PlayerOneInput,
} from "../player-one.ts";
import {
  buildPlayerTwo,
  parsePlayerTwoPick,
  type PlayerTwoInput,
} from "../player-two.ts";
import { buildTagTeam, type TagTeamInput } from "../tag-team.ts";
import { buildTeamClear, type TeamClearInput } from "../team-clear.ts";
import { buildSplitQuarter, type SplitQuarterInput } from "../split-quarter.ts";
import { buildDualPrize, type DualPrizeInput } from "../dual-prize.ts";
import { buildAllNighter, type AllNighterInput } from "../all-nighter.ts";
import { buildTwinEncore, type TwinEncoreInput } from "../twin-encore.ts";
import { buildSyncCoin, type SyncCoinInput } from "../sync-coin.ts";
import { buildScoreChalk, type ScoreChalkInput } from "../score-chalk.ts";
import { buildQuoteLane, type QuoteLaneTransport } from "../quote-lane.ts";
import { buildSparkMeter } from "../spark-meter.ts";
import { getSettlementFeed } from "../settlement-feed.ts";
import {
  getConfig,
  MICRO_USD_PER_SPARK,
  MICRO_USD_PER_TOKEN,
  SPARKS_PER_TOKEN,
  type RuntimeConfig,
} from "../config.ts";
import { runAgentCardLint, type AgentCardLintInput } from "./scc01-agent-card-lint.ts";
import { runPassAttest, type PassAttestInput } from "./scc02-pass-attest.ts";
import {
  runPromptInjectionScan,
  type PromptInjectionInput,
} from "./scc07-prompt-injection-scan.ts";
import {
  runSchemaDriftDiff,
  type SchemaDriftInput,
} from "./scc10-schema-drift-diff.ts";
import {
  runStructuredRedact,
  type StructuredRedactInput,
} from "./scc12-structured-redact.ts";
import {
  runDagPlanCompile,
  type DagPlanCompileInput,
} from "./scc21-dag-plan-compile.ts";
import {
  runReceiptMerkleBatch,
  type ReceiptMerkleBatchInput,
} from "./scc26-receipt-merkle-batch.ts";
import {
  runSpendVelocityBreaker,
  type SpendVelocityBreakerInput,
} from "./scc35-spend-velocity-breaker.ts";
import {
  runQuorumAdjudicate,
  type QuorumAdjudicateInput,
} from "./scc39-quorum-adjudicate.ts";
import {
  runDsseAttestationWrap,
  type DsseAttestationWrapInput,
} from "./scc44-dsse-attestation-wrap.ts";

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateToolInput(
  spec: StarlightToolSpec,
  rawArgs: unknown,
): ValidationResult {
  if (!rawArgs || typeof rawArgs !== "object" || Array.isArray(rawArgs)) {
    return { ok: false, errors: ["Input must be a JSON object."] };
  }
  const args = rawArgs as Record<string, unknown>;
  const errors: string[] = [];
  const schema = spec.inputSchema;

  for (const reqKey of schema.required ?? []) {
    if (args[reqKey] === undefined || args[reqKey] === null) {
      errors.push(`Missing required field "${reqKey}".`);
    }
  }

  if (schema.additionalProperties === false) {
    for (const k of Object.keys(args)) {
      if (!(k in schema.properties)) {
        errors.push(`Unexpected property "${k}" (additionalProperties: false).`);
      }
    }
  }

  for (const [k, prop] of Object.entries(schema.properties)) {
    if (args[k] === undefined) continue;
    const val = args[k];
    const t = prop.type;
    if (t === "string" && typeof val !== "string") {
      errors.push(`Field "${k}" must be a string.`);
    } else if (t === "boolean" && typeof val !== "boolean") {
      errors.push(`Field "${k}" must be a boolean.`);
    } else if (t === "integer" && (typeof val !== "number" || !Number.isInteger(val))) {
      errors.push(`Field "${k}" must be an integer.`);
    } else if (t === "number" && (typeof val !== "number" || !Number.isFinite(val))) {
      errors.push(`Field "${k}" must be a finite number.`);
    } else if (t === "array" && !Array.isArray(val)) {
      errors.push(`Field "${k}" must be an array.`);
    } else if (t === "object" && (typeof val !== "object" || val === null || Array.isArray(val))) {
      errors.push(`Field "${k}" must be an object.`);
    }

    if (Array.isArray(prop.enum) && !prop.enum.includes(val)) {
      errors.push(`Field "${k}" must be one of: ${prop.enum.join(", ")}.`);
    }
  }

  const toolAnchor = typeof args.tool_name === "string" ? args.tool_name.trim() : "";
  const callAnchor = typeof args.call_id === "string" ? args.call_id.trim() : "";
  const hasP1Anchor = !!(toolAnchor || callAnchor);
  const nextToolAnchor =
    typeof args.next_tool_name === "string" ? args.next_tool_name.trim() : "";
  const nextCallAnchor =
    typeof args.next_call_id === "string" ? args.next_call_id.trim() : "";
  const hasP2Pin = !!(nextToolAnchor || nextCallAnchor);

  if (spec.toolName === "scc_player_two") {
    if (!hasP1Anchor) {
      errors.push('Missing P1 anchor: provide "tool_name" or "call_id".');
    }
    if (args.pick === "explicit" && !hasP2Pin) {
      errors.push('pick "explicit" requires next_tool_name or next_call_id.');
    }
  }

  if (spec.toolName === "scc_player_one") {
    if (args.pick === "anchor" && !hasP1Anchor) {
      errors.push('pick "anchor" requires tool_name or call_id.');
    }
    if (
      args.pick === "intent" &&
      !(typeof args.intent === "string" && args.intent.trim())
    ) {
      errors.push('pick "intent" requires a non-empty intent string.');
    }
  }

  if (
    spec.toolName === "scc_tag_team" ||
    spec.toolName === "scc_team_clear" ||
    spec.toolName === "scc_split_quarter" ||
    spec.toolName === "scc_sync_coin" ||
    spec.toolName === "scc_dual_prize" ||
    spec.toolName === "scc_twin_encore" ||
    spec.toolName === "scc_all_nighter"
  ) {
    if (args.p1_pick === "anchor" && !hasP1Anchor) {
      errors.push('p1_pick "anchor" requires tool_name or call_id.');
    }
    if (args.p2_pick === "explicit" && !hasP2Pin) {
      errors.push('p2_pick "explicit" requires next_tool_name or next_call_id.');
    }
  }

  return { ok: errors.length === 0, errors };
}

export async function executePlaybookFetch(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const includeQuickstart = args.include_quickstart !== false;
  const includeSparkMeter = args.include_spark_meter !== false;
  const includeLiveLobby = args.include_live_lobby === true;
  const directory = executeTool(TOOL_BY_NAME.get("scc_clubhouse_directory")!, {
    zone_filter: args.zone_filter,
    affinity_filter: args.affinity_filter,
  });
  const config = runtimeConfig ?? getConfig();
  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/playbook-fetch/v1",
    directory,
    mcp_tool: "scc_playbook_fetch",
    http_playbook_url: `${config.publicBaseUrl}/scc/playbook`,
    http_spark_meter_url: `${config.publicBaseUrl}/scc/spark-meter`,
    http_cabinet_match_url: `${config.publicBaseUrl}/scc/cabinet-match`,
    http_coin_slot_url: `${config.publicBaseUrl}/scc/coin-slot`,
    http_play_runway_url: `${config.publicBaseUrl}/scc/play-runway`,
    http_quote_lane_url: `${config.publicBaseUrl}/scc/quote-lane`,
    http_pay_gate_url: `${config.publicBaseUrl}/scc/pay-gate`,
    http_tap_play_url: `${config.publicBaseUrl}/scc/tap-play`,
    http_prize_ticket_url: `${config.publicBaseUrl}/scc/prize-ticket`,
    http_bonus_stage_url: `${config.publicBaseUrl}/scc/bonus-stage`,
    http_insert_continue_url: `${config.publicBaseUrl}/scc/insert-continue`,
    http_replay_shield_url: `${config.publicBaseUrl}/scc/replay-shield`,
    http_score_chalk_url: `${config.publicBaseUrl}/scc/score-chalk`,
    http_combo_flame_url: `${config.publicBaseUrl}/scc/combo-flame`,
    http_credits_blitz_url: `${config.publicBaseUrl}/scc/credits-blitz`,
    http_marquee_march_url: `${config.publicBaseUrl}/scc/marquee-march`,
    http_victory_lap_url: `${config.publicBaseUrl}/scc/victory-lap`,
    http_attract_mode_url: `${config.publicBaseUrl}/scc/attract-mode`,
    http_player_one_url: `${config.publicBaseUrl}/scc/player-one`,
    http_player_two_url: `${config.publicBaseUrl}/scc/player-two`,
    http_tag_team_url: `${config.publicBaseUrl}/scc/tag-team`,
    http_team_clear_url: `${config.publicBaseUrl}/scc/team-clear`,
    http_split_quarter_url: `${config.publicBaseUrl}/scc/split-quarter`,
    http_sync_coin_url: `${config.publicBaseUrl}/scc/sync-coin`,
    http_dual_prize_url: `${config.publicBaseUrl}/scc/dual-prize`,
    http_twin_encore_url: `${config.publicBaseUrl}/scc/twin-encore`,
    http_all_nighter_url: `${config.publicBaseUrl}/scc/all-nighter`,
    agent_quickstart_url: `${config.publicBaseUrl}/.well-known/agent-quickstart.json`,
    live_lobby: buildLiveLobbyHints(config),
  };
  if (includeQuickstart) {
    out.quickstart = buildAgentQuickstart(config);
  }
  if (includeSparkMeter) {
    out.spark_meter = buildSparkMeter(config);
  }
  if (includeLiveLobby) {
    out.live_lobby_snapshot = await getSettlementFeed(12);
  }
  return out;
}

export async function executeScoreChalk(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const input: ScoreChalkInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    include_snapshot: args.include_snapshot === true,
  };
  return buildScoreChalk(runtimeConfig ?? getConfig(), input);
}

export async function executeComboFlame(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const bonusRankRaw = args.bonus_rank;
  const bonus_rank =
    typeof bonusRankRaw === "number"
      ? bonusRankRaw
      : typeof bonusRankRaw === "string"
        ? Number.parseInt(bonusRankRaw, 10)
        : undefined;
  const input: ComboFlameInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    include_hot_snapshot: args.include_hot_snapshot === true,
    bonus_rank: Number.isFinite(bonus_rank) ? bonus_rank : undefined,
  };
  return buildComboFlame(runtimeConfig ?? getConfig(), input);
}

export function executeCreditsBlitz(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Record<string, unknown> {
  const depthRaw = args.queue_depth;
  const queue_depth =
    typeof depthRaw === "number"
      ? depthRaw
      : typeof depthRaw === "string"
        ? Number.parseInt(depthRaw, 10)
        : undefined;
  const input: CreditsBlitzInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    queue_depth: Number.isFinite(queue_depth) ? queue_depth : undefined,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : args.prefer_hot === true ? true : undefined,
    include_runways: args.include_runways === true,
  };
  return buildCreditsBlitz(runtimeConfig ?? getConfig(), input);
}

export async function executeMarqueeMarch(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const depthRaw = args.queue_depth;
  const queue_depth =
    typeof depthRaw === "number"
      ? depthRaw
      : typeof depthRaw === "string"
        ? Number.parseInt(depthRaw, 10)
        : undefined;
  const input: MarqueeMarchInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    queue_depth: Number.isFinite(queue_depth) ? queue_depth : undefined,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : args.prefer_hot === true ? true : undefined,
    include_blitz: args.include_blitz === true,
  };
  return buildMarqueeMarch(runtimeConfig ?? getConfig(), input);
}

export async function executeVictoryLap(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const depthRaw = args.queue_depth;
  const queue_depth =
    typeof depthRaw === "number"
      ? depthRaw
      : typeof depthRaw === "string"
        ? Number.parseInt(depthRaw, 10)
        : undefined;
  const input: VictoryLapInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    queue_depth: Number.isFinite(queue_depth) ? queue_depth : undefined,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : args.prefer_hot === true ? true : undefined,
    include_march: args.include_march === true,
  };
  return buildVictoryLap(runtimeConfig ?? getConfig(), input);
}

export async function executeAttractMode(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const depthRaw = args.queue_depth;
  const queue_depth =
    typeof depthRaw === "number"
      ? depthRaw
      : typeof depthRaw === "string"
        ? Number.parseInt(depthRaw, 10)
        : undefined;
  const input: AttractModeInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    queue_depth: Number.isFinite(queue_depth) ? queue_depth : undefined,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : args.prefer_hot === true ? true : undefined,
    include_march: args.include_march === true,
    include_lap: args.include_lap === true,
  };
  return buildAttractMode(runtimeConfig ?? getConfig(), input);
}

export async function executePlayerOne(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const pick = parsePlayerOnePick(args.pick);
  const input: PlayerOneInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    pick,
  };
  return buildPlayerOne(runtimeConfig ?? getConfig(), input);
}

export async function executePlayerTwo(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const pick = parsePlayerTwoPick(args.pick);
  const input: PlayerTwoInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    pick,
    include_player_one: args.include_player_one === true,
  };
  return buildPlayerTwo(runtimeConfig ?? getConfig(), input);
}

export async function executeTagTeam(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const input: TagTeamInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    include_player_one: args.include_player_one === true,
    include_player_two: args.include_player_two === true,
    transport,
  };
  return buildTagTeam(runtimeConfig ?? getConfig(), input);
}

export async function executeTeamClear(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const input: TeamClearInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    include_player_one: args.include_player_one === true,
    include_player_two: args.include_player_two === true,
    include_tag_team: args.include_tag_team === true,
  };
  return buildTeamClear(runtimeConfig ?? getConfig(), input);
}

export async function executeSplitQuarter(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const input: SplitQuarterInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    transport,
    p1_payment_payload: args.p1_payment_payload,
    p2_payment_payload: args.p2_payment_payload,
    p1_payment_base64:
      typeof args.p1_payment_base64 === "string" ? args.p1_payment_base64 : undefined,
    p2_payment_base64:
      typeof args.p2_payment_base64 === "string" ? args.p2_payment_base64 : undefined,
  };
  return buildSplitQuarter(runtimeConfig ?? getConfig(), input);
}

export async function executeSyncCoin(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const input: SyncCoinInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    transport,
    p1_payment_payload: args.p1_payment_payload,
    p2_payment_payload: args.p2_payment_payload,
    p1_payment_base64:
      typeof args.p1_payment_base64 === "string" ? args.p1_payment_base64 : undefined,
    p2_payment_base64:
      typeof args.p2_payment_base64 === "string" ? args.p2_payment_base64 : undefined,
    include_split_quarter: args.include_split_quarter === true,
  };
  return buildSyncCoin(runtimeConfig ?? getConfig(), input);
}

export async function executeDualPrize(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const input: DualPrizeInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    transport,
    p1_payment_payload: args.p1_payment_payload,
    p2_payment_payload: args.p2_payment_payload,
    p1_payment_base64:
      typeof args.p1_payment_base64 === "string" ? args.p1_payment_base64 : undefined,
    p2_payment_base64:
      typeof args.p2_payment_base64 === "string" ? args.p2_payment_base64 : undefined,
    include_split_quarter: args.include_split_quarter === true,
    include_sync_coin: args.include_sync_coin === true,
  };
  return buildDualPrize(runtimeConfig ?? getConfig(), input);
}

export async function executeTwinEncore(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const queueDepthRaw = args.queue_depth;
  const queue_depth =
    typeof queueDepthRaw === "number" && Number.isFinite(queueDepthRaw)
      ? Math.trunc(queueDepthRaw)
      : undefined;
  const input: TwinEncoreInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    transport,
    p1_payment_payload: args.p1_payment_payload,
    p2_payment_payload: args.p2_payment_payload,
    p1_payment_base64:
      typeof args.p1_payment_base64 === "string" ? args.p1_payment_base64 : undefined,
    p2_payment_base64:
      typeof args.p2_payment_base64 === "string" ? args.p2_payment_base64 : undefined,
    include_split_quarter: args.include_split_quarter === true,
    include_sync_coin: args.include_sync_coin === true,
    include_dual_prize: args.include_dual_prize === true,
    queue_depth,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : undefined,
  };
  return buildTwinEncore(runtimeConfig ?? getConfig(), input);
}

export async function executeAllNighter(
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Promise<Record<string, unknown>> {
  const p1_pick = parsePlayerOnePick(args.p1_pick);
  const p2_pick = parsePlayerTwoPick(args.p2_pick);
  const transportRaw = args.transport;
  const transport: PayGateTransport | undefined =
    transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
      ? transportRaw
      : undefined;
  const queueDepthRaw = args.queue_depth;
  const queue_depth =
    typeof queueDepthRaw === "number" && Number.isFinite(queueDepthRaw)
      ? Math.trunc(queueDepthRaw)
      : undefined;
  const input: AllNighterInput = {
    tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
    call_id: typeof args.call_id === "string" ? args.call_id : undefined,
    intent: typeof args.intent === "string" ? args.intent : undefined,
    p1_pick,
    next_tool_name:
      typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
    next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
    p2_pick,
    transport,
    p1_payment_payload: args.p1_payment_payload,
    p2_payment_payload: args.p2_payment_payload,
    p1_payment_base64:
      typeof args.p1_payment_base64 === "string" ? args.p1_payment_base64 : undefined,
    p2_payment_base64:
      typeof args.p2_payment_base64 === "string" ? args.p2_payment_base64 : undefined,
    include_split_quarter: args.include_split_quarter === true,
    include_sync_coin: args.include_sync_coin === true,
    include_dual_prize: args.include_dual_prize === true,
    include_twin_encore: args.include_twin_encore === true,
    queue_depth,
    budget_micro_usd:
      typeof args.budget_micro_usd === "string" ? args.budget_micro_usd : undefined,
    prefer_hot: args.prefer_hot === false ? false : undefined,
  };
  return buildAllNighter(runtimeConfig ?? getConfig(), input);
}

export function executeTool(
  spec: StarlightToolSpec,
  args: Record<string, unknown>,
  runtimeConfig?: RuntimeConfig,
): Record<string, unknown> {
  switch (spec.toolName) {
    case "scc_agent_card_lint":
      return runAgentCardLint(args as unknown as AgentCardLintInput);
    case "scc_pass_attest":
      return runPassAttest(args as unknown as PassAttestInput);
    case "scc_prompt_injection_scan":
      return runPromptInjectionScan(args as unknown as PromptInjectionInput);
    case "scc_schema_drift_diff":
      return runSchemaDriftDiff(args as unknown as SchemaDriftInput);
    case "scc_structured_redact":
      return runStructuredRedact(args as unknown as StructuredRedactInput);
    case "scc_dag_plan_compile":
      return runDagPlanCompile(args as unknown as DagPlanCompileInput);
    case "scc_receipt_merkle_batch":
      return runReceiptMerkleBatch(args as unknown as ReceiptMerkleBatchInput);
    case "scc_spend_velocity_breaker":
      return runSpendVelocityBreaker(args as unknown as SpendVelocityBreakerInput);
    case "scc_quorum_adjudicate":
      return runQuorumAdjudicate(args as unknown as QuorumAdjudicateInput);
    case "scc_dsse_attestation_wrap":
      return runDsseAttestationWrap(args as unknown as DsseAttestationWrapInput);
    case "scc_clubhouse_directory": {
      const zoneFilter =
        typeof args.zone_filter === "string" ? args.zone_filter.toLowerCase() : "";
      const affFilter =
        typeof args.affinity_filter === "string" ? args.affinity_filter.toLowerCase() : "";
      const cabinets = PAID_STARTER_TOOLS.filter((t) => {
        if (zoneFilter && !t.zone.toLowerCase().includes(zoneFilter)) return false;
        if (affFilter && !t.affinity.toLowerCase().includes(affFilter)) return false;
        return true;
      }).map((t) => ({
        call_id: t.callId,
        display_name: t.displayName,
        tool_name: t.toolName,
        http_path: t.httpPath,
        sample_path: t.samplePath,
        a2a_skill_id: t.a2aSkillId,
        zone: t.zone,
        affinity: t.affinity,
        timing: t.timing,
        min_rank_tier: t.minRankTier,
        sparks: t.sparks,
        tokens: t.tokensFormatted,
        micro_usd: String(t.microUsd),
        usd: t.usdFormatted,
      }));
      return {
        clubhouse: "The Starlight Cartridge Club",
        unit_system: {
          spark_micro_usd: MICRO_USD_PER_SPARK,
          token_sparks: SPARKS_PER_TOKEN,
          token_micro_usd: MICRO_USD_PER_TOKEN,
        },
        cabinets,
        total_paid_cabinets: cabinets.length,
      };
    }
    case "scc_free_demo": {
      const target = String(args.tool_name ?? "").trim();
      const targetSpec =
        TOOL_BY_NAME.get(target) ?? TOOL_BY_SLUG.get(target);
      if (!targetSpec || !targetSpec.paid) {
        throw new Error(
          `Unknown paid tool "${target}". Try one of: ${PAID_STARTER_TOOLS.map((t) => t.toolName).join(", ")}`,
        );
      }
      const sampleOutput = executeTool(targetSpec, targetSpec.inputExample);
      return {
        demo_mode: true,
        tool_name: targetSpec.toolName,
        call_id: targetSpec.callId,
        display_name: targetSpec.displayName,
        cost_sparks: 0,
        live_price_sparks: targetSpec.sparks,
        live_price_usd: targetSpec.usdFormatted,
        sample_input: targetSpec.inputExample,
        sample_output: sampleOutput,
      };
    }
    case "scc_playbook_fetch":
      throw new Error("Use executePlaybookFetch() for scc_playbook_fetch (async lobby snapshot).");
    case "scc_spark_meter":
      return buildSparkMeter(runtimeConfig ?? getConfig());
    case "scc_cabinet_match":
      return buildCabinetMatch(runtimeConfig ?? getConfig(), {
        intent: typeof args.intent === "string" ? args.intent : undefined,
        tags: Array.isArray(args.tags)
          ? args.tags.filter((t): t is string => typeof t === "string")
          : undefined,
        max_results: typeof args.max_results === "number" ? args.max_results : undefined,
      });
    case "scc_coin_slot": {
      const transportRaw = args.transport;
      const transport: CoinSlotTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      return buildCoinSlot(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
      });
    }
    case "scc_play_runway": {
      const transportRaw = args.transport;
      const transport: CoinSlotTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      const runwayInput: PlayRunwayInput = {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        intent: typeof args.intent === "string" ? args.intent : undefined,
        transport,
        include_recipes: args.include_recipes === false ? false : undefined,
      };
      return buildPlayRunway(runtimeConfig ?? getConfig(), runwayInput);
    }
    case "scc_quote_lane": {
      const transportRaw = args.transport;
      const transport: QuoteLaneTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      return buildQuoteLane(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
      });
    }
    case "scc_pay_gate": {
      const transportRaw = args.transport;
      const transport: PayGateTransport | undefined =
        transportRaw === "http" || transportRaw === "mcp" || transportRaw === "a2a"
          ? transportRaw
          : undefined;
      return buildPayGate(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
        payment_payload: args.payment_payload,
        payment_base64:
          typeof args.payment_base64 === "string" ? args.payment_base64 : undefined,
      });
    }
    case "scc_tap_play": {
      const transportRaw = args.transport;
      const transport: TapPlayTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      return buildTapPlay(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
        include_recipes: args.include_recipes === false ? false : undefined,
      });
    }
    case "scc_prize_ticket": {
      const transportRaw = args.transport;
      const transport: PrizeTicketTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      return buildPrizeTicket(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
        payment_response: args.payment_response,
        payment_response_base64:
          typeof args.payment_response_base64 === "string"
            ? args.payment_response_base64
            : undefined,
      });
    }
    case "scc_bonus_stage": {
      const maxRaw = args.max_results;
      const max_results =
        typeof maxRaw === "number" && Number.isInteger(maxRaw) ? maxRaw : undefined;
      const input: BonusStageInput = {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        intent: typeof args.intent === "string" ? args.intent : undefined,
        max_results,
      };
      return buildBonusStage(runtimeConfig ?? getConfig(), input);
    }
    case "scc_insert_continue": {
      const transportRaw = args.transport;
      const transport: CoinSlotTransport | undefined =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      const rankRaw = args.bonus_rank;
      const bonus_rank =
        typeof rankRaw === "number" && Number.isInteger(rankRaw) ? rankRaw : undefined;
      const input: InsertContinueInput = {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        intent: typeof args.intent === "string" ? args.intent : undefined,
        next_tool_name:
          typeof args.next_tool_name === "string" ? args.next_tool_name : undefined,
        next_call_id: typeof args.next_call_id === "string" ? args.next_call_id : undefined,
        bonus_rank,
        transport,
        include_runway: args.include_runway === false ? false : undefined,
        include_recipes: args.include_recipes === false ? false : undefined,
      };
      return buildInsertContinue(runtimeConfig ?? getConfig(), input);
    }
    case "scc_replay_shield": {
      const transportRaw = args.transport;
      const transport: ReplayShieldInput["transport"] =
        transportRaw === "http" ||
        transportRaw === "mcp" ||
        transportRaw === "a2a" ||
        transportRaw === "all"
          ? transportRaw
          : undefined;
      return buildReplayShield(runtimeConfig ?? getConfig(), {
        tool_name: typeof args.tool_name === "string" ? args.tool_name : undefined,
        call_id: typeof args.call_id === "string" ? args.call_id : undefined,
        transport,
      });
    }
    case "scc_score_chalk":
      throw new Error("Use executeScoreChalk for scc_score_chalk (async lobby snapshot).");
    case "scc_combo_flame":
      throw new Error("Use executeComboFlame for scc_combo_flame (async hot snapshot).");
    case "scc_credits_blitz":
      throw new Error("Use executeCreditsBlitz for scc_credits_blitz.");
    case "scc_marquee_march":
      throw new Error("Use executeMarqueeMarch for scc_marquee_march (async hot reorder).");
    case "scc_victory_lap":
      throw new Error("Use executeVictoryLap for scc_victory_lap (async session finale).");
    case "scc_attract_mode":
      throw new Error("Use executeAttractMode for scc_attract_mode (async attract loop).");
    case "scc_player_one":
      throw new Error("Use executePlayerOne for scc_player_one (async cold start).");
    case "scc_player_two":
      throw new Error("Use executePlayerTwo for scc_player_two (async P2 join).");
    case "scc_tag_team":
      throw new Error("Use executeTagTeam for scc_tag_team (async tag team).");
    case "scc_team_clear":
      throw new Error("Use executeTeamClear for scc_team_clear (async team clear).");
    case "scc_split_quarter":
      throw new Error("Use executeSplitQuarter for scc_split_quarter (async dual lint).");
    case "scc_sync_coin":
      throw new Error("Use executeSyncCoin for scc_sync_coin (async sync strike).");
    case "scc_dual_prize":
      throw new Error("Use executeDualPrize for scc_dual_prize (async dual victory).");
    case "scc_twin_encore":
      throw new Error("Use executeTwinEncore for scc_twin_encore (async twin encore).");
    case "scc_all_nighter":
      throw new Error("Use executeAllNighter for scc_all_nighter (async all nighter).");
    default:
      throw new Error(`Unsupported tool: ${spec.toolName}`);
  }
}
