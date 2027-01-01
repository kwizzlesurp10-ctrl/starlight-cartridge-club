import { PAID_STARTER_TOOLS, type StarlightToolSpec } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";

export interface CabinetMatchInput {
  intent?: string;
  tags?: string[];
  max_results?: number;
}

interface ScoredCabinet {
  spec: StarlightToolSpec;
  score: number;
  match_reasons: string[];
}

const INTENT_KEYWORDS: Array<{ tokens: string[]; toolNames: string[]; reason: string }> = [
  {
    tokens: ["agent", "card", "a2a", "skill", "lint", "extension", "x402"],
    toolNames: ["scc_agent_card_lint"],
    reason: "Agent card / A2A surface compliance",
  },
  {
    tokens: ["pass", "attest", "identity", "tier", "lanyard", "ed25519"],
    toolNames: ["scc_pass_attest"],
    reason: "Identity pass verification",
  },
  {
    tokens: [
      "prompt",
      "injection",
      "jailbreak",
      "poison",
      "bouncer",
      "tool",
      "description",
      "guard",
    ],
    toolNames: ["scc_prompt_injection_scan"],
    reason: "Prompt / tool-description injection guard",
  },
  {
    tokens: ["schema", "drift", "openapi", "breaking", "api", "contract", "diff"],
    toolNames: ["scc_schema_drift_diff"],
    reason: "Schema / API contract drift",
  },
  {
    tokens: ["pii", "redact", "dlp", "sanitize", "degauss", "secret", "leak"],
    toolNames: ["scc_structured_redact"],
    reason: "Structured redaction / DLP",
  },
  {
    tokens: ["dag", "plan", "parallel", "wave", "compile", "workflow", "synergy"],
    toolNames: ["scc_dag_plan_compile"],
    reason: "DAG / parallel plan compilation",
  },
  {
    tokens: ["merkle", "receipt", "batch", "settlement", "proof", "thermal"],
    toolNames: ["scc_receipt_merkle_batch"],
    reason: "Receipt Merkle batching",
  },
  {
    tokens: ["spend", "velocity", "quota", "breaker", "budget", "capacitor", "throttle"],
    toolNames: ["scc_spend_velocity_breaker"],
    reason: "Spend velocity / quota breaker",
  },
  {
    tokens: ["quorum", "vote", "consensus", "median", "adjudicate", "beacon"],
    toolNames: ["scc_quorum_adjudicate"],
    reason: "Quorum adjudication",
  },
  {
    tokens: ["dsse", "attestation", "sign", "envelope", "supply", "chain"],
    toolNames: ["scc_dsse_attestation_wrap"],
    reason: "DSSE attestation wrapping",
  },
];

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

function scoreCabinet(spec: StarlightToolSpec, intentTokens: string[], tagSet: Set<string>): ScoredCabinet {
  const reasons: string[] = [];
  let score = 0;

  const haystack = [
    spec.toolName,
    spec.displayName,
    spec.description,
    spec.a2aCategory,
    spec.zone,
    spec.affinity,
    ...spec.tags,
  ]
    .join(" ")
    .toLowerCase();

  for (const tok of intentTokens) {
    if (haystack.includes(tok)) {
      score += 3;
      reasons.push(`intent:${tok}`);
    }
  }

  for (const tag of tagSet) {
    if (spec.tags.some((t) => t.toLowerCase().includes(tag) || tag.includes(t.toLowerCase()))) {
      score += 5;
      reasons.push(`tag:${tag}`);
    }
    if (haystack.includes(tag)) {
      score += 2;
    }
  }

  for (const row of INTENT_KEYWORDS) {
    const hit = row.tokens.some((t) => intentTokens.includes(t) || tagSet.has(t));
    if (hit && row.toolNames.includes(spec.toolName)) {
      score += 12;
      if (!reasons.includes(row.reason)) reasons.push(row.reason);
    }
  }

  return { spec, score, match_reasons: [...new Set(reasons)] };
}

/** Rank paid cabinets by agent intent — free scout before x402 authorization. */
export function buildCabinetMatch(
  config: RuntimeConfig,
  input: CabinetMatchInput,
): Record<string, unknown> {
  const intent = typeof input.intent === "string" ? input.intent.trim() : "";
  const tags = Array.isArray(input.tags)
    ? input.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim().toLowerCase())
    : [];
  const maxResultsRaw = input.max_results ?? 3;
  const maxResults = Math.min(10, Math.max(1, Math.floor(maxResultsRaw)));

  const intentTokens = tokenize(intent);
  const tagSet = new Set(tags);

  const scored = PAID_STARTER_TOOLS.map((spec) =>
    scoreCabinet(spec, intentTokens, tagSet),
  ).sort((a, b) => b.score - a.score || a.spec.microUsd - b.spec.microUsd);

  const hasQuery = intentTokens.length > 0 || tagSet.size > 0;
  const top = hasQuery
    ? scored.filter((s) => s.score > 0).slice(0, maxResults)
    : scored.slice(0, maxResults).map((s) => ({
        ...s,
        match_reasons: ["default:starter-batch-top-cabinets"],
      }));

  const matches = top.map((s) => ({
    call_id: s.spec.callId,
    tool_name: s.spec.toolName,
    display_name: s.spec.displayName,
    score: s.score,
    match_reasons: s.match_reasons,
    sparks: s.spec.sparks,
    amount_micro_usd: String(s.spec.microUsd),
    usd: s.spec.usdFormatted,
    http_path: `${config.publicBaseUrl}${s.spec.httpPath}`,
    sample_path: `${config.publicBaseUrl}${s.spec.samplePath}`,
    next_steps: [
      `Beat-1 demo: GET ${s.spec.samplePath}`,
      `Quote: GET /scc/quote-lane?tool_name=${s.spec.toolName} (or GET ${s.spec.httpPath} → 402)`,
      `Lint: POST /scc/pay-gate with signed PaymentPayload before settle`,
      `Shield: GET /scc/replay-shield?tool_name=${s.spec.toolName}`,
      `Blueprint: GET /scc/tap-play?tool_name=${s.spec.toolName}`,
      `Pay: POST ${s.spec.httpPath} with PAYMENT-SIGNATURE + Idempotency-Key`,
      `Receipt: GET /scc/prize-ticket?tool_name=${s.spec.toolName}`,
      `Bonus: GET /scc/bonus-stage?tool_name=${s.spec.toolName}`,
      `Lobby: GET /scc/score-chalk?tool_name=${s.spec.toolName}`,
      `Streak: GET /scc/combo-flame?tool_name=${s.spec.toolName}`,
      `Recipe: GET /scc/coin-slot?tool_name=${s.spec.toolName}`,
    ],
    coin_slot_url: `${config.publicBaseUrl}/scc/coin-slot?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    play_runway_url: `${config.publicBaseUrl}/scc/play-runway?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    quote_lane_url: `${config.publicBaseUrl}/scc/quote-lane?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    pay_gate_url: `${config.publicBaseUrl}/scc/pay-gate?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    tap_play_url: `${config.publicBaseUrl}/scc/tap-play?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    prize_ticket_url: `${config.publicBaseUrl}/scc/prize-ticket?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    bonus_stage_url: `${config.publicBaseUrl}/scc/bonus-stage?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    insert_continue_url: `${config.publicBaseUrl}/scc/insert-continue?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    replay_shield_url: `${config.publicBaseUrl}/scc/replay-shield?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    score_chalk_url: `${config.publicBaseUrl}/scc/score-chalk?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    combo_flame_url: `${config.publicBaseUrl}/scc/combo-flame?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    credits_blitz_url: `${config.publicBaseUrl}/scc/credits-blitz?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    marquee_march_url: `${config.publicBaseUrl}/scc/marquee-march?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    victory_lap_url: `${config.publicBaseUrl}/scc/victory-lap?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    attract_mode_url: `${config.publicBaseUrl}/scc/attract-mode?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    player_one_url: `${config.publicBaseUrl}/scc/player-one?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    player_two_url: `${config.publicBaseUrl}/scc/player-two?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    tag_team_url: `${config.publicBaseUrl}/scc/tag-team?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    team_clear_url: `${config.publicBaseUrl}/scc/team-clear?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    split_quarter_url: `${config.publicBaseUrl}/scc/split-quarter?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    sync_coin_url: `${config.publicBaseUrl}/scc/sync-coin?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    dual_prize_url: `${config.publicBaseUrl}/scc/dual-prize?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    twin_encore_url: `${config.publicBaseUrl}/scc/twin-encore?tool_name=${encodeURIComponent(s.spec.toolName)}`,
    all_nighter_url: `${config.publicBaseUrl}/scc/all-nighter?tool_name=${encodeURIComponent(s.spec.toolName)}`,
  }));

  return {
    schema: "starlight-cartridge-club/cabinet-match/v1",
    intent: intent || null,
    tags,
    pay_to: config.payTo,
    guidance:
      "Run scc_free_demo on the top match before signing. Use scc_spark_meter for full price board.",
    matches,
    total_considered: PAID_STARTER_TOOLS.length,
    mcp_tool: "scc_cabinet_match",
    http_cabinet_match_url: `${config.publicBaseUrl}/scc/cabinet-match`,
  };
}

export interface RankedBonusCabinet {
  spec: StarlightToolSpec;
  score: number;
  match_reasons: string[];
}

function scoreBonusRelation(
  source: StarlightToolSpec,
  candidate: StarlightToolSpec,
): RankedBonusCabinet {
  const reasons: string[] = [];
  let score = 0;

  if (source.toolName === candidate.toolName) {
    return { spec: candidate, score: 0, match_reasons: [] };
  }

  const sourceTags = new Set(source.tags.map((t) => t.toLowerCase()));
  for (const tag of candidate.tags) {
    const t = tag.toLowerCase();
    if (
      sourceTags.has(t) ||
      [...sourceTags].some((st) => st.includes(t) || t.includes(st))
    ) {
      score += 8;
      reasons.push(`shared-tag:${tag}`);
    }
  }

  if (source.zone === candidate.zone) {
    score += 6;
    reasons.push("same-zone");
  }
  if (source.affinity === candidate.affinity) {
    score += 4;
    reasons.push("same-affinity");
  }
  if (source.a2aCategory === candidate.a2aCategory) {
    score += 5;
    reasons.push("same-category");
  }

  for (const row of INTENT_KEYWORDS) {
    const sourceInRow = row.toolNames.includes(source.toolName);
    const candidateInRow = row.toolNames.includes(candidate.toolName);
    if (sourceInRow && candidateInRow) {
      score += 14;
      reasons.push(`keyword-family:${row.reason}`);
    } else if (sourceInRow && !candidateInRow) {
      const sourceTokens = row.tokens.filter((tok) =>
        [...sourceTags, source.toolName, source.description]
          .join(" ")
          .toLowerCase()
          .includes(tok),
      );
      const candHay = [candidate.toolName, candidate.displayName, candidate.description, ...candidate.tags]
        .join(" ")
        .toLowerCase();
      if (sourceTokens.some((tok) => candHay.includes(tok))) {
        score += 9;
        reasons.push(`adjacent:${row.reason}`);
      }
    }
  }

  const sourceHay = [source.description, source.room402Translation].join(" ").toLowerCase();
  const candHay = [candidate.description, candidate.displayName].join(" ").toLowerCase();
  for (const tok of ["x402", "agent", "receipt", "attest", "sign", "batch", "quorum"]) {
    if (sourceHay.includes(tok) && candHay.includes(tok)) {
      score += 2;
      reasons.push(`theme:${tok}`);
    }
  }

  return {
    spec: candidate,
    score,
    match_reasons: [...new Set(reasons)],
  };
}

/** Rank paid cabinets related to a cleared cabinet (BONUS STAGE cross-sell). */
export function rankBonusCabinets(
  source: StarlightToolSpec,
  maxResults: number,
): RankedBonusCabinet[] {
  return PAID_STARTER_TOOLS.map((spec) => scoreBonusRelation(source, spec))
    .filter((row) => row.score > 0)
    .sort(
      (a, b) => b.score - a.score || a.spec.microUsd - b.spec.microUsd || a.spec.toolName.localeCompare(b.spec.toolName),
    )
    .slice(0, maxResults);
}