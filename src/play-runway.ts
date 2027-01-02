import { TOOL_BY_NAME, type StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildCabinetMatch } from "./cabinet-match.ts";
import { buildCoinSlot, type CoinSlotTransport } from "./coin-slot.ts";

export interface PlayRunwayInput {
  tool_name?: string;
  call_id?: string;
  intent?: string;
  transport?: CoinSlotTransport;
  include_recipes?: boolean;
}

/** One-shot Continue Screen: demo → quote → pay funnel for a single paid cabinet. */
export function buildPlayRunway(
  config: RuntimeConfig,
  input: PlayRunwayInput,
): Record<string, unknown> {
  const transport: CoinSlotTransport = input.transport ?? "all";
  const includeRecipes = input.include_recipes !== false;

  let spec = resolvePaidCabinet(input.tool_name, input.call_id);
  let selection: Record<string, unknown> = {};
  const intent = typeof input.intent === "string" ? input.intent.trim() : "";

  if (spec) {
    selection = {
      via: input.call_id?.trim() ? "call_id" : "tool_name",
      intent: intent || null,
    };
  } else if (intent) {
    const match = buildCabinetMatch(config, { intent, max_results: 1 });
    const top = (match.matches as Array<Record<string, unknown>> | undefined)?.[0];
    if (top?.tool_name) {
      spec = TOOL_BY_NAME.get(String(top.tool_name)) ?? null;
      selection = {
        via: "intent_match",
        intent,
        match_score: top.score ?? null,
        match_reasons: top.match_reasons ?? [],
      };
    }
  }

  if (!spec) {
    throw new Error(
      "Specify tool_name, call_id, or intent to select a paid cabinet. " + paidCabinetLookupError(),
    );
  }

  const base = config.publicBaseUrl;
  const runwaySteps = [
    {
      step: 1,
      phase: "beat_1_attract",
      title: "FREE PLAY — taste the cabinet",
      mcp_tool: "scc_free_demo",
      http: `GET ${spec.samplePath}`,
      url: `${base}${spec.samplePath}`,
      note: "Zero USDC. Same tool logic as live play with demo_mode envelope.",
    },
    {
      step: 2,
      phase: "price_board",
      title: "Check the spark meter",
      mcp_tool: "scc_spark_meter",
      http: "GET /scc/spark-meter",
      url: `${base}/scc/spark-meter`,
      amount_micro_usd: String(spec.microUsd),
      usd: spec.usdFormatted,
      sparks: spec.sparks,
    },
    {
      step: 3,
      phase: "coin_slot",
      title: "Read the quarter-slot diagram",
      mcp_tool: "scc_coin_slot",
      http: `GET /scc/coin-slot?tool_name=${spec.toolName}`,
      url: `${base}/scc/coin-slot?tool_name=${encodeURIComponent(spec.toolName)}`,
      note: "HTTP/MCP/A2A header names, curl hints, and payTo before you sign.",
    },
    {
      step: 4,
      phase: "quote",
      title: "Quote x402 v2",
      mcp_tool: "scc_quote_lane",
      http: `GET /scc/quote-lane?tool_name=${spec.toolName}`,
      url: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}`,
      alt_http: `GET ${spec.httpPath}`,
      note:
        "Free quote-lane returns the same PAYMENT-REQUIRED JSON as live GET 402 — or verify with GET on the paid path.",
    },
    {
      step: 5,
      phase: "pay_gate",
      title: "Bouncer lint — pay gate",
      mcp_tool: "scc_pay_gate",
      http: `POST /scc/pay-gate`,
      url: `${base}/scc/pay-gate`,
      note:
        "POST your PaymentPayload JSON before settle; catches PAYTO_MISMATCH / amount errors with zero USDC spent.",
    },
    {
      step: 6,
      phase: "replay_shield",
      title: "Replay shield — idempotency armor",
      mcp_tool: "scc_replay_shield",
      http: `GET /scc/replay-shield?tool_name=${spec.toolName}`,
      url: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free fleet-wide idempotency coach — read before tap; atomic Redis bind when Upstash is live.",
    },
    {
      step: 7,
      phase: "fire_button",
      title: "Tap play — fire-button blueprint",
      mcp_tool: "scc_tap_play",
      http: `GET /scc/tap-play?tool_name=${spec.toolName}`,
      url: `${base}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free copy-paste HTTP/MCP/A2A settle templates + retry matrix — no USDC until step 8.",
    },
    {
      step: 8,
      phase: "settle",
      title: "Insert coin — settle once",
      http: `POST ${spec.httpPath}`,
      url: `${base}${spec.httpPath}`,
      headers: ["PAYMENT-SIGNATURE", "Idempotency-Key", "Content-Type: application/json"],
      note:
        "Never replay a spent signature. Retry same Idempotency-Key after 502 post-settle ledger blips.",
    },
    {
      step: 9,
      phase: "prize_ticket",
      title: "Collect prize ticket — decode receipt",
      mcp_tool: "scc_prize_ticket",
      http: `GET /scc/prize-ticket?tool_name=${spec.toolName}`,
      url: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free victory screen: PAYMENT-RESPONSE decode, receipt lint, and 502 recovery — POST payment_response after settle.",
    },
    {
      step: 10,
      phase: "bonus_stage",
      title: "BONUS STAGE — chain the next cabinet",
      mcp_tool: "scc_bonus_stage",
      http: `GET /scc/bonus-stage?tool_name=${spec.toolName}`,
      url: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free cross-sell ranker — related cabinets with play-runway URLs for the next x402 insert-coin.",
    },
    {
      step: 11,
      phase: "insert_continue",
      title: "INSERT COIN TO CONTINUE — armed next runway",
      mcp_tool: "scc_insert_continue",
      http: `GET /scc/insert-continue?tool_name=${spec.toolName}`,
      url: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "One-shot bonus pick + embedded play-runway for the successor cabinet — closes the agent combo loop.",
    },
    {
      step: 12,
      phase: "score_chalk",
      title: "High score chalk — lobby initials",
      mcp_tool: "scc_score_chalk",
      http: `GET /scc/score-chalk?tool_name=${spec.toolName}`,
      url: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free lobby visibility coach — poll/SSE high-score board; ?include_snapshot=1 embeds privacy-safe feed slice.",
    },
    {
      step: 13,
      phase: "combo_flame",
      title: "Combo flame — streak on fire",
      mcp_tool: "scc_combo_flame",
      http: `GET /scc/combo-flame?tool_name=${spec.toolName}`,
      url: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free post-chalk urgency coach — bonus pick + armed insert-continue URL; ?include_hot_snapshot=1 for sparkline rank.",
    },
    {
      step: 14,
      phase: "credits_blitz",
      title: "Credits blitz — stack the inserts",
      mcp_tool: "scc_credits_blitz",
      http: `GET /scc/credits-blitz?tool_name=${spec.toolName}`,
      url: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free multi-cabinet planner — queue 2–3 bonus picks, sum micro-USDC, optional budget_micro_usd; ?include_runways=1 embeds runways.",
    },
    {
      step: 15,
      phase: "marquee_march",
      title: "Marquee march — hot lobby order",
      mcp_tool: "scc_marquee_march",
      http: `GET /scc/marquee-march?tool_name=${spec.toolName}`,
      url: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free execution march — reorder blitz queue by settlement-feed hot cabinets; ?prefer_hot=0 keeps blitz order; ?include_blitz=1 embeds planner.",
    },
    {
      step: 16,
      phase: "victory_lap",
      title: "Victory lap — session finale",
      mcp_tool: "scc_victory_lap",
      http: `GET /scc/victory-lap?tool_name=${spec.toolName}`,
      url: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free session finale — lap_rows with per-cabinet settle checklists; preserves queue_depth + budget_micro_usd handoff from blitz/march.",
    },
    {
      step: 17,
      phase: "attract_mode",
      title: "Attract mode — idle revenue loop",
      mcp_tool: "scc_attract_mode",
      http: `GET /scc/attract-mode?tool_name=${spec.toolName}`,
      url: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Free arcade idle screen — neon attract_frames loop agents back into blitz/march/lap with the same handoff; ?include_lap=1 embeds victory-lap.",
    },
    {
      step: 18,
      phase: "player_one",
      title: "PLAYER 1 — cold-start for scouts",
      mcp_tool: "scc_player_one",
      http: `GET /scc/player-one?tool_name=${spec.toolName}`,
      url: `${base}/scc/player-one?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Share shortest 5-step first-settle path for another agent; no tool_name = auto-pick cheapest or ?intent= / ?pick=hottest.",
    },
    {
      step: 19,
      phase: "player_two",
      title: "PLAYER 2 — co-op second coin",
      mcp_tool: "scc_player_two",
      http: `GET /scc/player-two?tool_name=${spec.toolName}`,
      url: `${base}/scc/player-two?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "After P1 settle on this cabinet — bonus/cheapest_other/hottest_other P2 pick + 5-step second-settle path; fresh Idempotency-Key per agent.",
    },
    {
      step: 20,
      phase: "tag_team",
      title: "TAG TEAM — dual P1+P2 mission",
      mcp_tool: "scc_tag_team",
      http: `GET /scc/tag-team?tool_name=${spec.toolName}`,
      url: `${base}/scc/tag-team?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "One-shot co-op planner — composes player-one + player-two with session micro-USDC total and replay-stable tag_team URL.",
    },
    {
      step: 21,
      phase: "team_clear",
      title: "TEAM CLEAR — dual settle checklists",
      mcp_tool: "scc_team_clear",
      http: `GET /scc/team-clear?tool_name=${spec.toolName}`,
      url: `${base}/scc/team-clear?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Post tag-team finale — clear_rows with shield→gate→tap→settle→prize→chalk per P1 and P2 wallet.",
    },
    {
      step: 22,
      phase: "split_quarter",
      title: "SPLIT QUARTER — dual authorization lint",
      mcp_tool: "scc_split_quarter",
      http: `GET /scc/split-quarter?tool_name=${spec.toolName}`,
      url: `${base}/scc/split-quarter?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "Before either co-op POST — offline-lint separate PaymentPayloads for P1 and P2 wallets (payTo + amount).",
    },
    {
      step: 23,
      phase: "sync_coin",
      title: "SYNC COIN — sequenced dual fire",
      mcp_tool: "scc_sync_coin",
      http: `GET /scc/sync-coin?tool_name=${spec.toolName}`,
      url: `${base}/scc/sync-coin?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "After split-quarter ready — ordered P1→P2 fire_steps (shield through score-chalk) for two-wallet settles.",
    },
    {
      step: 24,
      phase: "dual_prize",
      title: "DUAL PRIZE — twin victory funnels",
      mcp_tool: "scc_dual_prize",
      http: `GET /scc/dual-prize?tool_name=${spec.toolName}`,
      url: `${base}/scc/dual-prize?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "After sync-coin dual fire — per-wallet victory_steps from prize-ticket through credits-blitz.",
    },
    {
      step: 25,
      phase: "twin_encore",
      title: "TWIN ENCORE — loop-back retention",
      mcp_tool: "scc_twin_encore",
      http: `GET /scc/twin-encore?tool_name=${spec.toolName}`,
      url: `${base}/scc/twin-encore?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "After dual-prize twin victory — encore_frames to credits-blitz, attract-mode, and tag-team rematch with blitz handoff.",
    },
    {
      step: 26,
      phase: "all_nighter",
      title: "ALL NIGHTER — sustained shift planner",
      mcp_tool: "scc_all_nighter",
      http: `GET /scc/all-nighter?tool_name=${spec.toolName}`,
      url: `${base}/scc/all-nighter?tool_name=${encodeURIComponent(spec.toolName)}`,
      note:
        "After twin-encore — night_shift_frames for scouts, co-op briefings, and overnight blitz stacks with handoff preserved.",
    },
  ];

  const out: Record<string, unknown> = {
    schema: "starlight-cartridge-club/play-runway/v1",
    continue_screen:
      "PRESS START — agents run steps 1→26 in order, lint at pay-gate (5), replay-shield (6), tap-play (7), settle once (8), prize-ticket (9), bonus-stage (10), insert-continue (11), score-chalk (12), combo-flame (13), credits-blitz (14), marquee-march (15), victory-lap (16), attract-mode (17), player-one (18), player-two (19), tag-team (20), team-clear (21), split-quarter (22), sync-coin (23), dual-prize (24), twin-encore (25), all-nighter (26) for dual-wallet co-op lint, fire, retention, encore, and overnight shift planning.",
    selection,
    cabinet: {
      call_id: spec.callId,
      tool_name: spec.toolName,
      display_name: spec.displayName,
      sparks: spec.sparks,
      amount_micro_usd: String(spec.microUsd),
      usd: spec.usdFormatted,
      http_path: spec.httpPath,
      sample_path: spec.samplePath,
      a2a_skill_id: spec.a2aSkillId,
    },
    runway_steps: runwaySteps,
    urls: {
      sample: `${base}${spec.samplePath}`,
      live_http: `${base}${spec.httpPath}`,
      coin_slot: `${base}/scc/coin-slot?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      demo_json: `${base}/scc/demo?tool=${encodeURIComponent(spec.toolName)}`,
      cabinet_match: `${base}/scc/cabinet-match`,
      spark_meter: `${base}/scc/spark-meter`,
      quote_lane: `${base}/scc/quote-lane?tool_name=${encodeURIComponent(spec.toolName)}`,
      pay_gate: `${base}/scc/pay-gate?tool_name=${encodeURIComponent(spec.toolName)}`,
      replay_shield: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(spec.toolName)}`,
      tap_play: `${base}/scc/tap-play?tool_name=${encodeURIComponent(spec.toolName)}`,
      prize_ticket: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      score_chalk: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(spec.toolName)}`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
      player_one: `${base}/scc/player-one?tool_name=${encodeURIComponent(spec.toolName)}`,
      player_two: `${base}/scc/player-two?tool_name=${encodeURIComponent(spec.toolName)}`,
      tag_team: `${base}/scc/tag-team?tool_name=${encodeURIComponent(spec.toolName)}`,
      team_clear: `${base}/scc/team-clear?tool_name=${encodeURIComponent(spec.toolName)}`,
      split_quarter: `${base}/scc/split-quarter?tool_name=${encodeURIComponent(spec.toolName)}`,
      sync_coin: `${base}/scc/sync-coin?tool_name=${encodeURIComponent(spec.toolName)}`,
      dual_prize: `${base}/scc/dual-prize?tool_name=${encodeURIComponent(spec.toolName)}`,
      twin_encore: `${base}/scc/twin-encore?tool_name=${encodeURIComponent(spec.toolName)}`,
      all_nighter: `${base}/scc/all-nighter?tool_name=${encodeURIComponent(spec.toolName)}`,
      playbook: `${base}/scc/playbook`,
    },
    pay_to: config.payTo,
    network: config.network,
    input_example: spec.inputExample,
    mcp_tool: "scc_play_runway",
    http_play_runway_url: `${base}/scc/play-runway`,
    guidance:
      "Unsure which cabinet? Call scc_cabinet_match first. Already picked? This runway is your laminated insert-coin map.",
  };

  if (includeRecipes) {
    out.payment_recipes = buildCoinSlot(config, {
      tool_name: spec.toolName,
      transport,
    });
  }

  return out;
}