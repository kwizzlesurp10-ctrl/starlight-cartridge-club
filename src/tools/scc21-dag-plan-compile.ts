export interface DagToolNode {
  tool_id: string;
  depends_on?: string[];
  input_schema?: Record<string, unknown>;
  output_schema?: Record<string, unknown>;
  cost_micro_usd: number | string;
  timing?: string;
  affinity?: string;
}

export interface DagPlanCompileInput {
  goal_spec: string;
  available_tools: DagToolNode[];
  max_total_micro_usd: number;
  max_parallel_width?: number;
}

const SYNERGY_PAIRS: Array<{ from: string; to: string; label: string }> = [
  {
    from: "slate",
    to: "cyan",
    label: "Clean Blueprint (Slate -> Cyan): +25% bonus tickets",
  },
  {
    from: "violet",
    to: "amber",
    label: "Trap-Free Blitz (Violet -> Amber): trap shield + free Juice untap",
  },
  {
    from: "cobalt",
    to: "cyan",
    label: "Sealed Dossier (Cobalt -> Cyan): 2x Efficiency Ladder weight",
  },
];

function extractPropTypes(schema?: Record<string, unknown>): Map<string, string> {
  const out = new Map<string, string>();
  if (!schema || typeof schema !== "object") return out;
  const props = schema.properties;
  if (!props || typeof props !== "object") return out;
  for (const [k, v] of Object.entries(props as Record<string, unknown>)) {
    if (v && typeof v === "object") {
      const t = (v as Record<string, unknown>).type;
      out.set(k, typeof t === "string" ? t : "any");
    }
  }
  return out;
}

export function runDagPlanCompile(input: DagPlanCompileInput): Record<string, unknown> {
  const maxWidth = Math.max(1, Math.floor(input.max_parallel_width ?? 4));
  const maxBudget = BigInt(Math.max(0, Math.floor(input.max_total_micro_usd)));
  const errors: string[] = [];

  const nodes = new Map<string, DagToolNode>();
  for (const raw of input.available_tools) {
    const id = String(raw.tool_id ?? "").trim();
    if (!id) {
      errors.push("Encountered a tool node with empty tool_id.");
      continue;
    }
    if (nodes.has(id)) {
      errors.push(`Duplicate tool_id "${id}" in available_tools.`);
      continue;
    }
    nodes.set(id, raw);
  }

  // Build adjacency and indegree maps
  const indegree = new Map<string, number>();
  const children = new Map<string, string[]>();
  const parents = new Map<string, string[]>();

  for (const id of nodes.keys()) {
    indegree.set(id, 0);
    children.set(id, []);
    parents.set(id, []);
  }

  for (const [id, node] of nodes.entries()) {
    const deps = Array.isArray(node.depends_on) ? node.depends_on : [];
    for (const dep of deps) {
      if (!nodes.has(dep)) {
        errors.push(`Node "${id}" depends on unknown tool_id "${dep}".`);
        continue;
      }
      if (dep === id) {
        errors.push(`Self-dependency cycle detected on node "${id}".`);
        continue;
      }
      children.get(dep)!.push(id);
      parents.get(id)!.push(dep);
      indegree.set(id, (indegree.get(id) ?? 0) + 1);
    }
  }

  // Verify schema edge compatibility between producer and consumer
  const edgeBindingsMap = new Map<
    string,
    Array<{ from: string; to: string; matched_fields: string[] }>
  >();

  for (const [toId, deps] of parents.entries()) {
    const consumer = nodes.get(toId)!;
    const consumerInputs = extractPropTypes(consumer.input_schema);
    const bindings: Array<{ from: string; to: string; matched_fields: string[] }> = [];

    for (const fromId of deps) {
      const producer = nodes.get(fromId)!;
      const producerOutputs = extractPropTypes(producer.output_schema);
      const matched: string[] = [];
      for (const [field, reqType] of consumerInputs.entries()) {
        if (producerOutputs.has(field)) {
          const prodType = producerOutputs.get(field)!;
          if (prodType !== "any" && reqType !== "any" && prodType !== reqType) {
            errors.push(
              `Schema type mismatch on edge ${fromId} -> ${toId} for field "${field}" (${prodType} vs ${reqType}).`,
            );
          } else {
            matched.push(field);
          }
        }
      }
      bindings.push({ from: fromId, to: toId, matched_fields: matched });
    }
    edgeBindingsMap.set(toId, bindings);
  }

  // Kahn's topological layering
  const levels: string[][] = [];
  let ready = [...indegree.entries()]
    .filter(([, deg]) => deg === 0)
    .map(([id]) => id)
    .sort();

  const processed = new Set<string>();
  const depthMap = new Map<string, number>();

  while (ready.length > 0) {
    levels.push(ready);
    const nextReady: string[] = [];
    for (const id of ready) {
      processed.add(id);
      const pDepths = (parents.get(id) ?? []).map((p) => depthMap.get(p) ?? 0);
      depthMap.set(id, pDepths.length ? Math.max(...pDepths) + 1 : 1);

      for (const child of children.get(id) ?? []) {
        const nd = (indegree.get(child) ?? 1) - 1;
        indegree.set(child, nd);
        if (nd === 0) nextReady.push(child);
      }
    }
    ready = nextReady.sort();
  }

  if (processed.size !== nodes.size) {
    const stuck = [...nodes.keys()].filter((id) => !processed.has(id)).sort();
    errors.push(`Dependency cycle detected involving nodes: ${stuck.join(", ")}.`);
  }

  // Pack topological levels into execution waves bounded by max_parallel_width
  const executionWaves: Array<{
    wave_index: number;
    nodes: string[];
    edge_bindings: Array<{ from: string; to: string; matched_fields: string[] }>;
    wave_cost_micro_usd: string;
  }> = [];

  let totalCost = 0n;
  let waveIndex = 0;

  for (const level of levels) {
    for (let i = 0; i < level.length; i += maxWidth) {
      const chunk = level.slice(i, i + maxWidth);
      let waveCost = 0n;
      const bindings: Array<{ from: string; to: string; matched_fields: string[] }> = [];
      for (const nodeId of chunk) {
        const node = nodes.get(nodeId)!;
        const c = BigInt(Math.max(0, Math.floor(Number(node.cost_micro_usd || 0))));
        waveCost += c;
        totalCost += c;
        bindings.push(...(edgeBindingsMap.get(nodeId) ?? []));
      }
      executionWaves.push({
        wave_index: waveIndex++,
        nodes: chunk,
        edge_bindings: bindings,
        wave_cost_micro_usd: waveCost.toString(),
      });
    }
  }

  // Detect Starlight Dual-Color Synergies across directed edges
  const synergies = new Set<string>();
  for (const [toId, deps] of parents.entries()) {
    const toAff = (nodes.get(toId)?.affinity ?? "").toLowerCase();
    for (const fromId of deps) {
      const fromAff = (nodes.get(fromId)?.affinity ?? "").toLowerCase();
      for (const pair of SYNERGY_PAIRS) {
        if (fromAff.includes(pair.from) && toAff.includes(pair.to)) {
          synergies.add(pair.label);
        }
      }
    }
  }

  const withinBudget = totalCost <= maxBudget;
  if (!withinBudget) {
    errors.push(
      `Planned micro-USD total (${totalCost.toString()}) exceeds max_total_micro_usd (${maxBudget.toString()}).`,
    );
  }

  const criticalPathSteps = depthMap.size ? Math.max(...depthMap.values()) : 0;

  return {
    valid_dag: errors.length === 0 && processed.size === nodes.size,
    within_budget: withinBudget,
    execution_waves: executionWaves,
    total_planned_micro_usd: totalCost.toString(),
    critical_path_steps: criticalPathSteps,
    synergy_bonuses: [...synergies],
    errors,
  };
}
