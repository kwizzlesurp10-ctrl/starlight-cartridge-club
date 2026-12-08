import { canonicalJson, sha256Hex } from "./canonical.ts";

export interface CandidateArtifact {
  agentId: string;
  artifactPayload: Record<string, unknown>;
  weight: number;
  signature?: string;
}

export interface QuorumAdjudicateInput {
  candidateArtifacts: CandidateArtifact[];
  consensusRule:
    | "weighted_majority"
    | "supermajority_2_3"
    | "unanimous"
    | "numeric_median";
  equivalenceFields?: string[];
}

function projectFields(
  payload: Record<string, unknown>,
  fields?: string[],
): Record<string, unknown> {
  if (!fields || fields.length === 0) return payload;
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const parts = field.replace(/^\$\.?/, "").split(".");
    let cur: unknown = payload;
    for (const p of parts) {
      if (cur && typeof cur === "object" && p in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[p];
      } else {
        cur = undefined;
        break;
      }
    }
    out[field] = cur;
  }
  return out;
}

function extractFirstNumeric(
  payload: Record<string, unknown>,
  fields?: string[],
): { field: string; value: number } | null {
  const projected = projectFields(payload, fields);
  for (const [k, v] of Object.entries(projected)) {
    if (typeof v === "number" && Number.isFinite(v)) {
      return { field: k, value: v };
    }
  }
  return null;
}

export function runQuorumAdjudicate(
  input: QuorumAdjudicateInput,
): Record<string, unknown> {
  const validSubs = input.candidateArtifacts.filter(
    (s) =>
      s &&
      typeof s.agentId === "string" &&
      s.agentId.trim().length > 0 &&
      typeof s.weight === "number" &&
      Number.isFinite(s.weight) &&
      s.weight > 0 &&
      s.artifactPayload &&
      typeof s.artifactPayload === "object",
  );

  const voteTallyDigest = `0x${sha256Hex(
    canonicalJson({
      consensusRule: input.consensusRule,
      equivalenceFields: input.equivalenceFields ?? [],
      ballots: validSubs.map((s) => ({
        agentId: s.agentId,
        weight: s.weight,
        claim: projectFields(s.artifactPayload, input.equivalenceFields),
      })),
    }),
  )}`;

  if (validSubs.length < 2) {
    return {
      quorumReached: false,
      winningClaim: {
        payload: validSubs[0]?.artifactPayload ?? {},
        confidence: 0,
        supportingWeight: validSubs[0]?.weight ?? 0,
        totalWeight: validSubs[0]?.weight ?? 0,
      },
      dissentingAgents: validSubs.map((s) => s.agentId),
      voteTallyDigest,
    };
  }

  const totalWeight = validSubs.reduce((acc, s) => acc + s.weight, 0);

  // Special case: weighted numeric median
  if (input.consensusRule === "numeric_median") {
    const numericEntries = validSubs
      .map((s) => ({
        sub: s,
        num: extractFirstNumeric(s.artifactPayload, input.equivalenceFields),
      }))
      .filter(
        (x): x is { sub: CandidateArtifact; num: { field: string; value: number } } =>
          x.num !== null,
      )
      .sort((a, b) => a.num.value - b.num.value);

    if (numericEntries.length < 2) {
      return {
        quorumReached: false,
        winningClaim: { payload: {}, confidence: 0, supportingWeight: 0, totalWeight },
        dissentingAgents: validSubs.map((s) => s.agentId),
        voteTallyDigest,
      };
    }

    const numTotalWeight = numericEntries.reduce((acc, x) => acc + x.sub.weight, 0);
    let cumulative = 0;
    let medianEntry = numericEntries[0];
    for (const entry of numericEntries) {
      cumulative += entry.sub.weight;
      if (cumulative >= numTotalWeight / 2) {
        medianEntry = entry;
        break;
      }
    }

    const medianVal = medianEntry.num.value;
    const fieldName = medianEntry.num.field;
    const tolerance = Math.max(1e-9, Math.abs(medianVal) * 0.05);

    const supporting = numericEntries.filter(
      (e) => Math.abs(e.num.value - medianVal) <= tolerance,
    );
    const supportingWeight = supporting.reduce((acc, e) => acc + e.sub.weight, 0);
    const supportingIds = new Set(supporting.map((e) => e.sub.agentId));
    const dissentingAgents = validSubs
      .filter((s) => !supportingIds.has(s.agentId))
      .map((s) => s.agentId);

    return {
      quorumReached: supportingWeight / totalWeight > 0.5,
      winningClaim: {
        payload: { [fieldName]: medianVal },
        confidence: Number((supportingWeight / totalWeight).toFixed(4)),
        supportingWeight: Number(supportingWeight.toFixed(4)),
        totalWeight: Number(totalWeight.toFixed(4)),
      },
      dissentingAgents,
      voteTallyDigest,
    };
  }

  // Bucket claims by canonical projected representation
  const buckets = new Map<
    string,
    { weight: number; samplePayload: Record<string, unknown>; agents: string[] }
  >();

  for (const sub of validSubs) {
    const projected = projectFields(sub.artifactPayload, input.equivalenceFields);
    const key = canonicalJson(projected);
    const existing = buckets.get(key);
    if (existing) {
      existing.weight += sub.weight;
      existing.agents.push(sub.agentId);
    } else {
      buckets.set(key, {
        weight: sub.weight,
        samplePayload: projected,
        agents: [sub.agentId],
      });
    }
  }

  const ranked = [...buckets.values()].sort((a, b) => b.weight - a.weight);
  const top = ranked[0];
  const ratio = top.weight / totalWeight;

  let quorumReached = false;
  if (input.consensusRule === "weighted_majority") {
    quorumReached = ratio > 0.5;
  } else if (input.consensusRule === "supermajority_2_3") {
    quorumReached = ratio >= 2 / 3 - 1e-9;
  } else if (input.consensusRule === "unanimous") {
    quorumReached = ranked.length === 1;
  }

  const winnerSet = new Set(top.agents);
  const dissentingAgents = validSubs
    .filter((s) => !winnerSet.has(s.agentId))
    .map((s) => s.agentId);

  return {
    quorumReached,
    winningClaim: {
      payload: top.samplePayload,
      confidence: Number(ratio.toFixed(4)),
      supportingWeight: Number(top.weight.toFixed(4)),
      totalWeight: Number(totalWeight.toFixed(4)),
    },
    dissentingAgents,
    voteTallyDigest,
  };
}
