import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildLiveSettleStep } from "./live-settle-step.ts";
import { buildSplitQuarterReplayUrl, buildSplitQuarter, type SplitQuarterInput } from "./split-quarter.ts";
import { buildTagTeamReplayUrl } from "./tag-team.ts";

export interface SyncCoinInput extends SplitQuarterInput {
  /** Embed full split-quarter JSON (default false). */
  include_split_quarter?: boolean;
}

function buildStrikeFireSteps(
  config: RuntimeConfig,
  spec: StarlightToolSpec,
  transport: NonNullable<SplitQuarterInput["transport"]>,
): Array<Record<string, unknown>> {
  const base = config.publicBaseUrl;
  const enc = encodeURIComponent(spec.toolName);
  return [
    {
      step: "replay-shield",
      url: `${base}/scc/replay-shield?tool_name=${enc}`,
      mcp_tool: "scc_replay_shield",
    },
    {
      step: "pay-gate",
      url: `${base}/scc/pay-gate?tool_name=${enc}&transport=${transport}`,
      mcp_tool: "scc_pay_gate",
    },
    {
      step: "tap-play",
      url: `${base}/scc/tap-play?tool_name=${enc}&transport=${transport}`,
      mcp_tool: "scc_tap_play",
    },
    buildLiveSettleStep(config, spec, transport),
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

interface QuarterAuthSlot {
  slot: number;
  ready: boolean | null;
  mode?: string;
}

function readAuthSlots(quarterPlan: Record<string, unknown>): QuarterAuthSlot[] {
  const raw = quarterPlan.authorization_slots;
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (row): row is QuarterAuthSlot =>
      !!row &&
      typeof row === "object" &&
      typeof (row as QuarterAuthSlot).slot === "number" &&
      ("ready" in row
        ? (row as QuarterAuthSlot).ready === null ||
          typeof (row as QuarterAuthSlot).ready === "boolean"
        : true),
  );
}

function slotReady(slots: QuarterAuthSlot[], slot: 1 | 2): boolean | null {
  return slots.find((s) => s.slot === slot)?.ready ?? null;
}

function buildSlotOnePrerequisite(mode: string, slots: QuarterAuthSlot[]): string {
  if (mode !== "preflight") {
    return "Run POST /scc/split-quarter with both PaymentPayloads (exact µUSD) before dual FIRE.";
  }
  const p1 = slotReady(slots, 1);
  if (p1 === true) return "Slot 1 preflight ready — proceed to fire_steps.";
  if (p1 === false) {
    return "Fix split-quarter slot 1 preflight (exact amount + payTo) before FIRE.";
  }
  return "POST split-quarter with p1_payment_payload for slot 1 offline lint before FIRE.";
}

function buildSlotTwoPrerequisite(mode: string, slots: QuarterAuthSlot[]): string {
  if (mode !== "preflight") {
    return "Run POST /scc/split-quarter with both PaymentPayloads (exact µUSD) before arming slot 2 FIRE.";
  }
  const p1 = slotReady(slots, 1);
  const p2 = slotReady(slots, 2);
  if (p2 === false) {
    return "Fix split-quarter slot 2 preflight (exact amount + payTo) — then complete P1 live-settle before slot 2 FIRE.";
  }
  if (p2 !== true) {
    return "POST split-quarter with p2_payment_payload for slot 2 offline lint — then P1 live-settle before slot 2 FIRE.";
  }
  if (p1 !== true) {
    return "Slot 2 lint is ready — fix split-quarter slot 1 preflight and complete P1 live-settle before slot 2 FIRE.";
  }
  return "P1 live-settle completed — slot 2 preflight ready; mint Idempotency-Key B independent from slot 1.";
}

/** Stable replay URL — same handoff params as tag-team on /scc/sync-coin. */
export function buildSyncCoinReplayUrl(
  base: string,
  input: SyncCoinInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const tagReplay = buildTagTeamReplayUrl(base, input, p1, p2);
  return tagReplay.replace("/scc/tag-team?", "/scc/sync-coin?");
}

/** Free SYNC COIN — split-quarter dual lint then ordered P1→P2 fire sequence (zero USDC). */
export async function buildSyncCoin(
  config: RuntimeConfig,
  input: SyncCoinInput,
): Promise<Record<string, unknown>> {
  const quarterPlan = (await buildSplitQuarter(config, input)) as Record<string, unknown>;
  const p1Cabinet = quarterPlan.player_one_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };
  const p2Cabinet = quarterPlan.player_two_cabinet as {
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
  };

  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("Sync coin could not resolve P1/P2 cabinet specs.");
  }

  const transport = input.transport ?? "http";
  const base = config.publicBaseUrl;
  const sync_coin_replay = buildSyncCoinReplayUrl(base, input, p1Spec, p2Spec);
  const split_quarter_replay = buildSplitQuarterReplayUrl(base, input, p1Spec, p2Spec);

  const quarterMode = typeof quarterPlan.mode === "string" ? quarterPlan.mode : "checklist";
  const authSlots = readAuthSlots(quarterPlan);

  const sync_strike_rows = [
    {
      strike_sequence: 1,
      role: "PLAYER 1",
      authorization_slot: 1,
      tool_name: p1Cabinet.tool_name,
      call_id: p1Cabinet.call_id,
      display_name: p1Cabinet.display_name,
      amount_micro_usd: p1Cabinet.amount_micro_usd,
      usd: p1Cabinet.usd,
      wallet_hint: "Wallet A — complete slot 1 settle (or idempotent replay) before arming slot 2.",
      prerequisite: buildSlotOnePrerequisite(quarterMode, authSlots),
      fire_steps: buildStrikeFireSteps(config, p1Spec, transport),
      sync_banner: "STRIKE 1 — drop the first synced quarter.",
    },
    {
      strike_sequence: 2,
      role: "PLAYER 2",
      authorization_slot: 2,
      tool_name: p2Cabinet.tool_name,
      call_id: p2Cabinet.call_id,
      display_name: p2Cabinet.display_name,
      amount_micro_usd: p2Cabinet.amount_micro_usd,
      usd: p2Cabinet.usd,
      wallet_hint: "Wallet B — arm only after P1 PAYMENT-RESPONSE is durable or idempotent replay returns output.",
      prerequisite: buildSlotTwoPrerequisite(quarterMode, authSlots),
      fire_steps: buildStrikeFireSteps(config, p2Spec, transport),
      sync_banner: "STRIKE 2 — second wallet follows the first beat.",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/sync-coin/v1",
    sync_title: "SYNC COIN — dual lint then sequenced co-op fire",
    neon_banner: "★ SYNC THE DROP ★ P1 FIRE → P2 FIRE ★",
    session: quarterPlan.session,
    player_one_cabinet: p1Cabinet,
    player_two_cabinet: p2Cabinet,
    session_total_micro_usd: quarterPlan.session_total_micro_usd,
    transport,
    pay_to: config.payTo,
    network: config.network,
    split_quarter_snapshot: {
      mode: quarterPlan.mode,
      ready: quarterPlan.ready,
      authorization_slots: quarterPlan.authorization_slots,
    },
    dual_fire_rules: [
      "Complete sync_strike_rows[0] live-settle before starting sync_strike_rows[1] fire_steps.",
      "Each strike uses its own Idempotency-Key and PaymentPayload — never cross slots.",
      "split-quarter amountPolicy exact: authorization.value must match amount_micro_usd per slot.",
      "On 502 after on-chain settle, retry the same Idempotency-Key for that slot only.",
      "409 TAP_CODE_ALREADY_PUNCHED → new authorization for that wallet; do not reuse signatures.",
    ],
    sync_strike_rows,
    agent_loop: [
      "1. After split-quarter (runway step 22) reports ready:true for both slots, call GET /scc/sync-coin with the same handoff params.",
      "2. Walk sync_strike_rows[0] fire_steps shield→gate→tap→live-settle for P1 wallet (transport matches ?transport=).",
      "3. Confirm P1 output or idempotent replay before sync_strike_rows[1].",
      "4. Repeat fire_steps for P2 with a fresh Idempotency-Key / taskId B.",
      "5. urls.sync_coin preserves replay params; urls.dual_prize (runway step 24) adds per-wallet victory funnels.",
      "6. urls.split_quarter re-runs dual lint if payloads drift.",
    ],
    urls: {
      ...(quarterPlan.urls as Record<string, unknown>),
      sync_coin: sync_coin_replay,
      dual_prize: sync_coin_replay.replace("/scc/sync-coin?", "/scc/dual-prize?"),
      twin_encore: sync_coin_replay.replace("/scc/sync-coin?", "/scc/twin-encore?"),
      all_nighter: sync_coin_replay.replace("/scc/sync-coin?", "/scc/all-nighter?"),
      split_quarter: split_quarter_replay,
      team_clear: quarterPlan.urls && typeof (quarterPlan.urls as { team_clear?: string }).team_clear === "string"
        ? (quarterPlan.urls as { team_clear: string }).team_clear
        : sync_coin_replay.replace("/scc/sync-coin?", "/scc/team-clear?"),
    },
    mcp_tool: "scc_sync_coin",
    http_sync_coin_url: sync_coin_replay,
    guidance:
      "Revenue conversion coach — composes split-quarter exact lint then returns ordered dual-wallet fire_steps without facilitator I/O.",
  };

  if (input.include_split_quarter === true) {
    out.split_quarter = quarterPlan;
  }

  return out;
}