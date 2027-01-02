import { cabinetCoachUrl, blitzHandoffFromInput } from "./blitz-query.ts";
import { TOOL_BY_NAME } from "./catalog.ts";
import { buildBonusStage } from "./bonus-stage.ts";
import { paidCabinetLookupError, resolvePaidCabinet } from "./cabinet-resolve.ts";
import type { RuntimeConfig } from "./config.ts";
import { buildPlayRunway } from "./play-runway.ts";

export interface CreditsBlitzInput {
  tool_name?: string;
  call_id?: string;
  queue_depth?: number;
  budget_micro_usd?: string;
  /** When false, blitz replay URLs append prefer_hot=0 (default hot reorder is true). */
  prefer_hot?: boolean;
  include_runways?: boolean;
}

function parseBudgetMicro(raw: string | undefined): bigint | null {
  if (raw === undefined || raw === "") return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("budget_micro_usd must be a non-negative integer string (micro-USD).");
  }
  return BigInt(trimmed);
}

/** Free CREDITS BLITZ — multi-cabinet paid session planner with budget cap (zero USDC). */
export function buildCreditsBlitz(
  config: RuntimeConfig,
  input: CreditsBlitzInput,
): Record<string, unknown> {
  const anchor = resolvePaidCabinet(input.tool_name, input.call_id);
  if (!anchor) {
    throw new Error(paidCabinetLookupError());
  }

  const depthRaw = input.queue_depth ?? 2;
  const queueDepth = Math.min(3, Math.max(1, Math.floor(depthRaw)));
  const budgetMicro = parseBudgetMicro(input.budget_micro_usd);
  const includeRunways = input.include_runways === true;

  const bonusStage = buildBonusStage(config, {
    tool_name: anchor.toolName,
    max_results: 6,
  }) as {
    cleared_cabinet: { tool_name: string; display_name: string };
    bonus_cabinets: Array<{
      rank: number;
      tool_name: string;
      call_id: string;
      display_name: string;
      bonus_score: number;
      amount_micro_usd: string;
      usd: string;
      play_runway_url: string;
      insert_continue_url: string;
    }>;
  };

  const candidates = bonusStage.bonus_cabinets;
  if (!candidates.length) {
    throw new Error("No bonus cabinets for credits blitz — try cabinet-match with an intent.");
  }

  const base = config.publicBaseUrl;
  let runningTotal = 0n;
  const queue: Array<Record<string, unknown>> = [];

  let chainFromTool = anchor.toolName;

  for (const pick of candidates) {
    if (queue.length >= queueDepth) break;
    const micro = BigInt(pick.amount_micro_usd);
    if (budgetMicro !== null && runningTotal + micro > budgetMicro) {
      continue;
    }
    const spec = TOOL_BY_NAME.get(pick.tool_name);
    if (!spec) continue;

    const insertUrl =
      `${base}/scc/insert-continue?tool_name=${encodeURIComponent(chainFromTool)}` +
      `&next_tool_name=${encodeURIComponent(pick.tool_name)}&include_recipes=0`;

    const entry: Record<string, unknown> = {
      sequence: queue.length + 1,
      tool_name: pick.tool_name,
      call_id: pick.call_id,
      display_name: pick.display_name,
      bonus_score: pick.bonus_score,
      amount_micro_usd: pick.amount_micro_usd,
      usd: pick.usd,
      sparks: spec.sparks,
      idempotency_key_hint: `fresh-uuid-per-settle-${queue.length + 1}`,
      insert_continue_url: insertUrl,
      play_runway_url: pick.play_runway_url,
      tap_play_url: `${base}/scc/tap-play?tool_name=${encodeURIComponent(pick.tool_name)}`,
      live_http_url: `${base}${spec.httpPath}`,
      settle: {
        step: "runway-8",
        note: "One PAYMENT-SIGNATURE per sequence item — never reuse signatures across cabinets.",
      },
    };

    if (includeRunways) {
      entry.embedded_play_runway = buildPlayRunway(config, {
        tool_name: pick.tool_name,
        include_recipes: false,
      });
    }

    queue.push(entry);
    runningTotal += micro;
    chainFromTool = pick.tool_name;
  }

  if (!queue.length) {
    throw new Error(
      budgetMicro !== null
        ? "Budget too low for any bonus pick — raise budget_micro_usd or reduce queue_depth."
        : "Could not assemble blitz queue.",
    );
  }

  const queuedNames = new Set(queue.map((row) => String(row.tool_name)));
  const remainingBudget = budgetMicro !== null ? budgetMicro - runningTotal : null;
  const budgetExhaustedBeforeFullDepth =
    budgetMicro !== null &&
    queue.length < queueDepth &&
    !candidates.some((pick) => {
      if (queuedNames.has(pick.tool_name)) return false;
      return remainingBudget !== null && BigInt(pick.amount_micro_usd) <= remainingBudget;
    });

  const handoff = blitzHandoffFromInput({
    queue_depth: queueDepth,
    budget_micro_usd: budgetMicro?.toString(),
    prefer_hot: input.prefer_hot,
  });

  return {
    schema: "starlight-cartridge-club/credits-blitz/v1",
    blitz_title: "CREDITS BLITZ — stack the next inserts",
    anchor_cabinet: {
      tool_name: anchor.toolName,
      call_id: anchor.callId,
      display_name: anchor.displayName,
    },
    cleared_cabinet: bonusStage.cleared_cabinet,
    queue_depth_requested: queueDepth,
    queue,
    totals: {
      cabinets_queued: queue.length,
      total_micro_usd: runningTotal.toString(),
      total_usd_approx: (Number(runningTotal) / 1_000_000).toFixed(6).replace(/\.?0+$/, "") || "0",
      budget_micro_usd: budgetMicro?.toString() ?? null,
      budget_exhausted_before_full_depth: budgetExhaustedBeforeFullDepth,
    },
    pay_to: config.payTo,
    network: config.network,
    agent_loop: [
      "1. Runway step 14 — after combo-flame when you want 2–3 paid plays planned in one response.",
      `2. Execute queue items in sequence (1→${queue.length}); mint a new Idempotency-Key per settle.`,
      "3. For each item: open insert_continue_url (embeds runway) or use play_runway_url directly.",
      "4. Per cabinet: pay-gate (5) → replay-shield (6) → tap-play (7) → settle (8) → prize-ticket (9).",
      "5. After each settle, update chain anchor to that tool_name before the next insert-continue.",
      "6. Call marquee-march (runway step 15) to reorder the queue by lobby heat before multi-settle.",
      "7. Call victory-lap (runway step 16) for per-row settle checklists on the same blitz handoff.",
      "8. Close the loop with score-chalk → combo-flame → credits-blitz → marquee-march → victory-lap → attract-mode for another stack.",
    ],
    urls: {
      credits_blitz: cabinetCoachUrl(base, "credits-blitz", anchor.toolName, handoff),
      marquee_march: cabinetCoachUrl(base, "marquee-march", anchor.toolName, handoff),
      victory_lap: cabinetCoachUrl(base, "victory-lap", anchor.toolName, handoff),
      attract_mode: cabinetCoachUrl(base, "attract-mode", anchor.toolName, handoff),
      combo_flame: `${base}/scc/combo-flame?tool_name=${encodeURIComponent(anchor.toolName)}`,
      spark_meter: `${base}/scc/spark-meter`,
      cabinet_match: `${base}/scc/cabinet-match`,
    },
    mcp_tool: "scc_credits_blitz",
    http_credits_blitz_url: `${base}/scc/credits-blitz`,
    guidance:
      "Multi-cabinet revenue planner for autonomous agents — ranks bonus picks, sums micro-USDC, optional budget_micro_usd cap, optional include_runways=true embeds full play-runway per queued cabinet.",
  };
}