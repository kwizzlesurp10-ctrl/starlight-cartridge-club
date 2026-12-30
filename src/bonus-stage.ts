import { PAID_STARTER_TOOLS, type StarlightToolSpec } from "./catalog.ts";
import { rankBonusCabinets } from "./cabinet-match.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";

export interface BonusStageInput {
  tool_name?: string;
  call_id?: string;
  max_results?: number;
  intent?: string;
}

const BONUS_FLAVOR: Record<string, string> = {
  scc_agent_card_lint: "COMBO ×1 — lock the marquee before the pit boss checks your pass.",
  scc_pass_attest: "COMBO ×1 — your lanyard glows; the injection bouncer nods you through.",
  scc_prompt_injection_scan: "COMBO ×1 — clean prompts unlock schema contracts on the next cabinet.",
  scc_schema_drift_diff: "COMBO ×1 — drift clear? batch those receipts at the redemption counter.",
  scc_structured_redact: "COMBO ×1 — degaussed logs feed safer Merkle batches.",
  scc_dag_plan_compile: "COMBO ×1 — parallel waves need spend caps — hit the velocity breaker next.",
  scc_receipt_merkle_batch: "COMBO ×1 — thermal proofs pair with quorum beacons down the lane.",
  scc_spend_velocity_breaker: "COMBO ×1 — capacitors cooled — DSSE-wrap the adjudicated vote.",
  scc_quorum_adjudicate: "COMBO ×1 — consensus reached — seal it in an attestation envelope.",
  scc_dsse_attestation_wrap: "COMBO ×1 — supply chain signed — lint the agent card that called you here.",
};

/** Free BONUS STAGE cross-sell — related paid cabinets after a win (drives the next x402 play). */
export function buildBonusStage(
  config: RuntimeConfig,
  input: BonusStageInput,
): Record<string, unknown> {
  const maxResultsRaw = input.max_results ?? 3;
  const maxResults = Math.min(6, Math.max(1, Math.floor(maxResultsRaw)));

  let source = resolvePaidCabinet(input.tool_name, input.call_id);
  const intent = typeof input.intent === "string" ? input.intent.trim() : "";

  if (!source && intent) {
    const tokens = intent.toLowerCase().split(/\s+/).filter((t) => t.length > 1);
    const hay = PAID_STARTER_TOOLS.map((s) => ({
      s,
      hit: tokens.some((t) =>
        [s.toolName, s.displayName, ...s.tags].join(" ").toLowerCase().includes(t),
      ),
    })).filter((x) => x.hit);
    source = hay[0]?.s ?? null;
  }

  if (!source) {
    throw new Error(
      "Specify tool_name, call_id, or intent for the cabinet you just cleared. " +
        paidCabinetLookupError(),
    );
  }

  const ranked = rankBonusCabinets(source, maxResults);
  const base = config.publicBaseUrl;

  const bonus_cabinets = ranked.map((row, index) => {
    const s = row.spec;
    return {
      rank: index + 1,
      call_id: s.callId,
      tool_name: s.toolName,
      display_name: s.displayName,
      bonus_score: row.score,
      match_reasons: row.match_reasons,
      arcade_line:
        BONUS_FLAVOR[s.toolName] ??
        `BONUS ×${index + 1} — ${s.inWorldFlavour.split(".")[0] ?? s.displayName}.`,
      sparks: s.sparks,
      amount_micro_usd: String(s.microUsd),
      usd: s.usdFormatted,
      play_runway_url: `${base}/scc/play-runway?tool_name=${encodeURIComponent(s.toolName)}`,
      sample_url: `${base}${s.samplePath}`,
      coin_slot_url: `${base}/scc/coin-slot?tool_name=${encodeURIComponent(s.toolName)}`,
      tap_play_url: `${base}/scc/tap-play?tool_name=${encodeURIComponent(s.toolName)}`,
      insert_continue_url: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(source.toolName)}&next_tool_name=${encodeURIComponent(s.toolName)}`,
    };
  });

  const totalSparks = bonus_cabinets.reduce(
    (sum, c) => sum + (typeof c.sparks === "number" ? c.sparks : 0),
    0,
  );

  return {
    schema: "starlight-cartridge-club/bonus-stage/v1",
    bonus_stage:
      "CONTINUE? — the marquee flashes BONUS STAGE. Insert coin on a related cabinet for combo revenue.",
    cleared_cabinet: {
      call_id: source.callId,
      tool_name: source.toolName,
      display_name: source.displayName,
      zone: source.zone,
      affinity: source.affinity,
    },
    bonus_cabinets,
    combo_meter: {
      suggestions: bonus_cabinets.length,
      total_sparks_if_all: totalSparks,
      note: "Privacy-safe — no settlement data required. Call after prize-ticket or when planning the next paid play.",
    },
    pay_to: config.payTo,
    network: config.network,
    next_steps: [
      "Beat-1 each bonus: GET /scc/<slug>/sample (free)",
      "Full funnel: GET /scc/play-runway?tool_name=<tool>",
      "After settle: GET /scc/prize-ticket then GET /scc/insert-continue for one-shot next runway",
    ],
    funnel: {
      replay_shield: `${base}/scc/replay-shield?tool_name=${encodeURIComponent(source.toolName)}`,
      prize_ticket: `${base}/scc/prize-ticket?tool_name=${encodeURIComponent(source.toolName)}`,
      insert_continue: `${base}/scc/insert-continue?tool_name=${encodeURIComponent(source.toolName)}`,
      score_chalk: `${base}/scc/score-chalk?tool_name=${encodeURIComponent(source.toolName)}`,
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(source.toolName)}`,
      credits_blitz: `${base}/scc/credits-blitz?tool_name=${encodeURIComponent(source.toolName)}`,
      marquee_march: `${base}/scc/marquee-march?tool_name=${encodeURIComponent(source.toolName)}`,
      victory_lap: `${base}/scc/victory-lap?tool_name=${encodeURIComponent(source.toolName)}`,
      attract_mode: `${base}/scc/attract-mode?tool_name=${encodeURIComponent(source.toolName)}`,
      cabinet_match: `${base}/scc/cabinet-match`,
      spark_meter: `${base}/scc/spark-meter`,
      high_score_board: `${base}/scc/high-score-board`,
    },
    mcp_tool: "scc_bonus_stage",
    http_bonus_stage_url: `${base}/scc/bonus-stage`,
    guidance:
      "Post-victory upsell for autonomous agents — ranks cabinets by shared tags, zone, and keyword families (excludes the cabinet you just cleared).",
  };
}