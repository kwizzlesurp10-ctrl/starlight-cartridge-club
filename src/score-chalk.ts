import type { StarlightToolSpec } from "./catalog.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildLiveLobbyHints } from "./lobby-board.ts";
import { getSettlementFeed, type HotCabinetStats } from "./settlement-feed.ts";

export interface ScoreChalkInput {
  tool_name?: string;
  call_id?: string;
  include_snapshot?: boolean;
}

function hotRankForTool(hot: HotCabinetStats[], spec: StarlightToolSpec): {
  rank: number | null;
  play_count: number | null;
} {
  const idx = hot.findIndex((h) => h.toolName === spec.toolName);
  if (idx < 0) return { rank: null, play_count: null };
  return { rank: idx + 1, play_count: hot[idx]?.playCount ?? null };
}

/** Free HIGH SCORE CHALK — lobby visibility coach after a paid settle (zero USDC). */
export async function buildScoreChalk(
  config: RuntimeConfig,
  input: ScoreChalkInput,
): Promise<Record<string, unknown>> {
  const spec: StarlightToolSpec | null = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!spec) {
    throw new Error(paidCabinetLookupError());
  }

  const base = config.publicBaseUrl;
  const includeSnapshot = input.include_snapshot === true;

  let feedBackend: string | undefined;
  let hotRank: number | null = null;
  let hotPlayCount: number | null = null;
  let recentSample: Array<Record<string, unknown>> | undefined;
  let cabinetRecentCount: number | undefined;

  if (includeSnapshot) {
    const feed = await getSettlementFeed(12);
    feedBackend = feed.backend;
    const hot = feed.aggregates.hotCabinets;
    const rankInfo = hotRankForTool(hot, spec);
    hotRank = rankInfo.rank;
    hotPlayCount = rankInfo.play_count;
    cabinetRecentCount = feed.entries.filter((e) => e.toolName === spec.toolName).length;
    recentSample = feed.entries.slice(0, 6).map((e) => ({
      tool_name: e.toolName,
      display_name: e.displayName,
      amount_micro_usd: e.amountMicroUsd,
      transport: e.transport,
      settled_at: e.settledAt,
      matches_requested_cabinet: e.toolName === spec.toolName,
    }));
  }

  return {
    schema: "starlight-cartridge-club/score-chalk/v1",
    chalk_title: "HIGH SCORE CHALK — initials on the board",
    call_id: spec.callId,
    tool_name: spec.toolName,
    display_name: spec.displayName,
    amount_micro_usd: String(spec.microUsd),
    usd: spec.usdFormatted,
    pay_to: config.payTo,
    network: config.network,
    privacy_note:
      "The lobby feed records tool name, quoted micro-USDC, transport, and timestamp only — no wallet, IP, tx hash, or payer identity.",
    live_lobby: buildLiveLobbyHints(config),
    chalk_steps: [
      {
        step: 1,
        title: "Settle once",
        action: `POST ${base}${spec.httpPath} with PAYMENT-SIGNATURE + Idempotency-Key`,
        mcp_tool: spec.toolName,
      },
      {
        step: 2,
        title: "Decode receipt",
        action: `GET ${base}/scc/prize-ticket?tool_name=${spec.toolName}`,
        mcp_tool: "scc_prize_ticket",
      },
      {
        step: 3,
        title: "Poll the marquee",
        action: `GET ${base}/scc/high-score-board (or EventSource ${base}/scc/high-score-board/stream)`,
        note: "Look for your cabinet tool_name in recent entries — fleet-wide when Upstash backs the feed.",
      },
      {
        step: 4,
        title: "Chain another credit",
        action: `GET ${base}/scc/bonus-stage?tool_name=${spec.toolName}`,
        mcp_tool: "scc_bonus_stage",
        note: "Hot cabinets climb the sparkline — combo plays boost visibility.",
      },
    ],
    verify_checklist: [
      "PAYMENT-RESPONSE header present on 200 (see prize-ticket decode guide).",
      "GET /scc/high-score-board aggregates.byTransport reflects your transport if sampled.",
      `Cabinet ${spec.toolName} may appear under aggregates.hotCabinets after repeated settles.`,
      "Humans see the lobby widget; agents should poll JSON or use include_snapshot=true on this route.",
    ],
    lobby_snapshot: includeSnapshot
      ? {
          backend: feedBackend,
          cabinet_recent_in_sample: cabinetRecentCount,
          hot_rank_in_sample: hotRank,
          hot_play_count_in_sample: hotPlayCount,
          recent_entries_sample: recentSample,
          snapshot_note:
            "Feed rows are privacy-safe aggregates — matches_requested_cabinet is tool_name equality only, not proof your wallet settled.",
        }
      : undefined,
    funnel: {
      prize_ticket: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(spec.toolName)}`,
      bonus_stage: `${base}/scc/bonus-stage?tool_name=${encodeURIComponent(spec.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(spec.toolName)}`,
      play_runway: `${base}/scc/play-runway?tool_name=${encodeURIComponent(spec.toolName)}`,
      high_score_board: `${base}/scc/high-score-board`,
      high_score_stream: `${base}/scc/high-score-board/stream`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(spec.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(spec.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(spec.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(spec.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(spec.toolName)}`,
    },
    mcp_tool: "scc_score_chalk",
    http_score_chalk_url: `${base}/scc/score-chalk`,
    guidance:
      "Call after prize-ticket decode to confirm lobby visibility and plan the next insert-coin. include_snapshot=true embeds a privacy-safe feed slice.",
  };
}