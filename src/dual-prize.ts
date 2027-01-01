import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildSyncCoin, buildSyncCoinReplayUrl, type SyncCoinInput } from "./sync-coin.ts";

export interface DualPrizeInput extends SyncCoinInput {
  /** Embed full sync-coin JSON (default false). */
  include_sync_coin?: boolean;
}

function buildVictorySteps(
  base: string,
  spec: StarlightToolSpec,
  transport: NonNullable<SyncCoinInput["transport"]>,
): Array<Record<string, unknown>> {
  const enc = encodeURIComponent(spec.toolName);
  const transportQ = `&transport=${transport}`;
  return [
    {
      step: "prize-ticket",
      url: `${base}/scc/prize-ticket?tool_name=${enc}${transportQ}`,
      mcp_tool: "scc_prize_ticket",
      note: "Decode PAYMENT-RESPONSE; optional payment_response lint after settle.",
    },
    {
      step: "bonus-stage",
      url: `${base}/scc/bonus-stage?tool_name=${enc}`,
      mcp_tool: "scc_bonus_stage",
      note: "Cross-sell related paid cabinets after this wallet clears.",
    },
    {
      step: "insert-continue",
      url: `${base}/scc/insert-continue?tool_name=${enc}`,
      mcp_tool: "scc_insert_continue",
      note: "INSERT COIN TO CONTINUE — bonus pick + embedded play-runway for successor.",
    },
    {
      step: "combo-flame",
      url: `${base}/scc/combo-flame?tool_name=${enc}`,
      mcp_tool: "scc_combo_flame",
      note: "Streak coach after score-chalk; arms insert-continue when hot.",
    },
    {
      step: "credits-blitz",
      url: `${base}/scc/credits-blitz?tool_name=${enc}&queue_depth=1`,
      mcp_tool: "scc_credits_blitz",
      note: "Stack the next multi-cabinet session after dual co-op completes.",
    },
  ];
}

/** Stable replay URL — same handoff params as sync-coin on /scc/dual-prize. */
export function buildDualPrizeReplayUrl(
  base: string,
  input: DualPrizeInput,
  p1: StarlightToolSpec,
  p2: StarlightToolSpec,
): string {
  const syncReplay = buildSyncCoinReplayUrl(base, input, p1, p2);
  return syncReplay.replace("/scc/sync-coin?", "/scc/dual-prize?");
}

/** Free DUAL PRIZE — sync-coin fire plan plus per-strike victory funnel (zero USDC). */
export async function buildDualPrize(
  config: RuntimeConfig,
  input: DualPrizeInput,
): Promise<Record<string, unknown>> {
  const syncPlan = (await buildSyncCoin(config, input)) as Record<string, unknown>;
  const strikeRows = syncPlan.sync_strike_rows as Array<{
    strike_sequence: number;
    role: string;
    authorization_slot: number;
    tool_name: string;
    call_id: string;
    display_name: string;
    amount_micro_usd: string;
    usd: string;
    prerequisite: string;
    fire_steps: unknown[];
  }>;

  const p1Cabinet = syncPlan.player_one_cabinet as { tool_name: string };
  const p2Cabinet = syncPlan.player_two_cabinet as { tool_name: string };
  const p1Spec = TOOL_BY_NAME.get(p1Cabinet.tool_name);
  const p2Spec = TOOL_BY_NAME.get(p2Cabinet.tool_name);
  if (!p1Spec || !p2Spec) {
    throw new Error("Dual prize could not resolve P1/P2 cabinet specs.");
  }

  const transport = input.transport ?? "http";
  const base = config.publicBaseUrl;
  const dual_prize_replay = buildDualPrizeReplayUrl(base, input, p1Spec, p2Spec);
  const syncUrls = syncPlan.urls as Record<string, unknown>;

  const prize_rows = strikeRows.map((row, index) => {
    const spec = row.authorization_slot === 1 ? p1Spec : p2Spec;
    const priorDone =
      index === 0
        ? "Complete sync_strike_rows[0] fire_steps through live-settle before victory_steps."
        : "Complete BOTH sync_strike_rows fire_steps through dual live-settle before P2 victory_steps.";
    return {
      prize_sequence: row.strike_sequence,
      role: row.role,
      authorization_slot: row.authorization_slot,
      tool_name: row.tool_name,
      call_id: row.call_id,
      display_name: row.display_name,
      amount_micro_usd: row.amount_micro_usd,
      usd: row.usd,
      fire_prerequisite: row.prerequisite,
      victory_prerequisite: priorDone,
      sync_fire_steps: row.fire_steps,
      victory_steps: buildVictorySteps(base, spec, transport),
      prize_banner:
        row.authorization_slot === 1
          ? "TICKET WINDOW 1 — redeem after P1 PAYMENT-RESPONSE."
          : "TICKET WINDOW 2 — redeem after P2 PAYMENT-RESPONSE (both wallets).",
    };
  });

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/dual-prize/v1",
    dual_prize_title: "DUAL PRIZE — sync fire then twin victory funnels",
    neon_banner: "★ DOUBLE MARQUEE ★ FIRE SYNC → REDEEM BOTH ★",
    session: syncPlan.session,
    player_one_cabinet: syncPlan.player_one_cabinet,
    player_two_cabinet: syncPlan.player_two_cabinet,
    session_total_micro_usd: syncPlan.session_total_micro_usd,
    transport,
    pay_to: config.payTo,
    network: config.network,
    sync_snapshot: {
      dual_fire_rules: syncPlan.dual_fire_rules,
      split_quarter_snapshot: syncPlan.split_quarter_snapshot,
    },
    prize_rows,
    session_victory_loop: [
      "After prize_rows[1].victory_steps, GET /scc/twin-encore (runway step 25) for encore_frames with blitz handoff.",
      "Or run credits-blitz directly with queue_depth tuned to your remaining budget.",
      "marquee-march → victory-lap → attract-mode loops the arcade for the next dual-wallet mission.",
    ],
    agent_loop: [
      "1. After sync-coin (runway step 23) dual fire completes, GET /scc/dual-prize with the same handoff params (including transport).",
      "2. Walk prize_rows[0] victory_steps only after sync_strike_rows[0] live-settle output is durable (see victory_prerequisite + fire_prerequisite).",
      "3. Complete sync_strike_rows[1] live-settle before any prize_rows[1] victory_steps — do not redeem P2 tickets early.",
      "4. Walk prize_rows[1] victory_steps prize-ticket → credits-blitz only after P2 PAYMENT-RESPONSE.",
      "5. urls.dual_prize preserves replay params; urls.sync_coin re-runs the sequenced fire plan.",
      "6. urls.twin_encore (step 25) loops encore_frames after both victory_steps complete.",
    ],
    urls: {
      ...syncUrls,
      twin_encore: dual_prize_replay.replace("/scc/dual-prize?", "/scc/twin-encore?"),
      all_nighter: dual_prize_replay.replace("/scc/dual-prize?", "/scc/all-nighter?"),
      dual_prize: dual_prize_replay,
      sync_coin:
        typeof syncUrls.sync_coin === "string"
          ? syncUrls.sync_coin
          : dual_prize_replay.replace("/scc/dual-prize?", "/scc/sync-coin?"),
    },
    mcp_tool: "scc_dual_prize",
    http_dual_prize_url: dual_prize_replay,
    guidance:
      "Revenue retention coach — composes sync-coin then maps post-settle prize-ticket through credits-blitz per wallet without facilitator I/O.",
  };

  if (input.include_sync_coin === true) {
    out.sync_coin = syncPlan;
  }

  return out;
}