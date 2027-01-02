import { randomUUID } from "node:crypto";
import { ALL_TOOLS, TOOL_BY_NAME, TOOL_BY_SKILL_ID, type StarlightToolSpec } from "./catalog.ts";
import {
  A2A_PROTOCOL_VERSION,
  CANONICAL_BRANDING,
  type RuntimeConfig,
} from "./config.ts";
import { canonicalJson, sha256Hex } from "./tools/canonical.ts";
import {
  executePlaybookFetch,
  executeComboFlame,
  executeCreditsBlitz,
  executeMarqueeMarch,
  executeVictoryLap,
  executeAttractMode,
  executePlayerOne,
  executePlayerTwo,
  executeTagTeam,
  executeTeamClear,
  executeSplitQuarter,
  executeSyncCoin,
  executeDualPrize,
  executeAllNighter,
  executeTwinEncore,
  executeScoreChalk,
  executeTool,
  validateToolInput,
} from "./tools/index.ts";
import {
  buildPaymentRequired,
  cacheSettledOutput,
  verifyAndSettlePayment,
} from "./x402.ts";

interface A2aTaskRecord {
  id: string;
  contextId: string;
  skillId: string;
  args: Record<string, unknown>;
  status: {
    state: "submitted" | "working" | "input-required" | "completed" | "failed" | "canceled";
    timestamp: string;
    message?: Record<string, unknown>;
  };
  artifacts?: Array<Record<string, unknown>>;
}

const taskStore = new Map<string, A2aTaskRecord>();
const MAX_TASKS = 500;

function saveTask(task: A2aTaskRecord): void {
  if (taskStore.size >= MAX_TASKS) {
    const oldestKey = taskStore.keys().next().value;
    if (oldestKey) taskStore.delete(oldestKey);
  }
  taskStore.set(task.id, task);
}

export function buildAgentCard(config: RuntimeConfig): Record<string, unknown> {
  const extensions: Array<Record<string, unknown>> = [
    {
      uri: "https://github.com/google-agentic-commerce/a2a-x402/blob/main/spec/v0.2",
      description: "In-band x402 v2 micropayments over Base USDC (exact scheme).",
      required: false,
    },
    {
      uri: "https://github.com/google-agentic-commerce/ap2/v1",
      description: "Agent Payments Protocol (AP2) v1 compatibility surface.",
      required: false,
    },
  ];

  if (config.sealkeeperClaimToken) {
    extensions.push({
      uri: "https://sealkeeper.run/ext/claim",
      params: { token: config.sealkeeperClaimToken },
    });
  }

  return {
    name: config.serviceName,
    description:
      "The Starlight Cartridge Club — 90s arcade x402 v2, MCP & A2A clubhouse hosting 10 dual-purpose agent safety, linting, DLP, DAG planning, Merkle receipt, spend-guard, quorum & DSSE tools on Base USDC.",
    version: config.version,
    protocolVersion: A2A_PROTOCOL_VERSION,
    url: `${config.publicBaseUrl}/a2a`,
    preferredTransport: "JSONRPC",
    supportedInterfaces: [
      {
        url: `${config.publicBaseUrl}/a2a`,
        protocolBinding: "JSONRPC",
      },
    ],
    provider: {
      organization: CANONICAL_BRANDING.organization,
      url: CANONICAL_BRANDING.website,
    },
    documentationUrl: `${config.publicBaseUrl}/`,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: false,
      extensions,
    },
    defaultInputModes: ["application/json", "text/plain"],
    defaultOutputModes: ["application/json", "text/plain"],
    skills: ALL_TOOLS.map((t) => ({
      id: t.a2aSkillId,
      name: `${t.displayName} (${t.paid ? `${t.sparks} Sparks / ${t.usdFormatted}` : "Free"})`,
      description: t.description,
      tags: [...t.tags],
      examples: [JSON.stringify({ skill: t.a2aSkillId, input: t.inputExample })],
    })),
  };
}

function resolveSkillAndArgs(message: Record<string, unknown>): {
  spec: StarlightToolSpec | null;
  args: Record<string, unknown>;
} {
  const parts = Array.isArray(message.parts) ? (message.parts as Array<Record<string, unknown>>) : [];
  let skillRef = "";
  let args: Record<string, unknown> = {};

  const meta =
    message.metadata && typeof message.metadata === "object"
      ? (message.metadata as Record<string, unknown>)
      : {};
  if (typeof meta.skillId === "string") skillRef = meta.skillId;
  if (typeof meta.toolName === "string") skillRef = meta.toolName;

  for (const part of parts) {
    if ((part.kind === "data" || part.type === "data") && part.data && typeof part.data === "object") {
      const data = part.data as Record<string, unknown>;
      if (typeof data.skill === "string") skillRef = data.skill;
      else if (typeof data.skillId === "string") skillRef = data.skillId;
      else if (typeof data.tool === "string") skillRef = data.tool;

      if (data.input && typeof data.input === "object" && !Array.isArray(data.input)) {
        args = data.input as Record<string, unknown>;
      } else if (data.arguments && typeof data.arguments === "object" && !Array.isArray(data.arguments)) {
        args = data.arguments as Record<string, unknown>;
      } else {
        const clone = { ...data };
        delete clone.skill;
        delete clone.skillId;
        delete clone.tool;
        args = clone;
      }
    } else if ((part.kind === "text" || part.type === "text") && typeof part.text === "string") {
      try {
        const parsed = JSON.parse(part.text) as Record<string, unknown>;
        if (typeof parsed.skill === "string") skillRef = parsed.skill;
        if (parsed.input && typeof parsed.input === "object") {
          args = parsed.input as Record<string, unknown>;
        }
      } catch {
        if (!skillRef) skillRef = "scc-clubhouse-directory";
      }
    }
  }

  const spec =
    TOOL_BY_SKILL_ID.get(skillRef) ??
    TOOL_BY_NAME.get(skillRef) ??
    (skillRef ? null : TOOL_BY_SKILL_ID.get("scc-clubhouse-directory") ?? null);

  return { spec, args };
}

function buildFailedA2aTask(
  taskId: string,
  contextId: string,
  spec: StarlightToolSpec,
  args: Record<string, unknown>,
  reason: string,
): A2aTaskRecord {
  return {
    id: taskId,
    contextId,
    skillId: spec.a2aSkillId,
    args,
    status: {
      state: "failed",
      timestamp: new Date().toISOString(),
      message: {
        kind: "message",
        role: "agent",
        messageId: randomUUID(),
        parts: [{ kind: "text", text: reason }],
      },
    },
  };
}

async function executeA2aTool(
  spec: StarlightToolSpec,
  args: Record<string, unknown>,
  config: RuntimeConfig,
): Promise<Record<string, unknown>> {
  switch (spec.toolName) {
    case "scc_playbook_fetch":
      return executePlaybookFetch(args, config);
    case "scc_score_chalk":
      return executeScoreChalk(args, config);
    case "scc_combo_flame":
      return executeComboFlame(args, config);
    case "scc_credits_blitz":
      return executeCreditsBlitz(args, config);
    case "scc_marquee_march":
      return await executeMarqueeMarch(args, config);
    case "scc_victory_lap":
      return await executeVictoryLap(args, config);
    case "scc_attract_mode":
      return await executeAttractMode(args, config);
    case "scc_player_one":
      return await executePlayerOne(args, config);
    case "scc_player_two":
      return await executePlayerTwo(args, config);
    case "scc_tag_team":
      return await executeTagTeam(args, config);
    case "scc_team_clear":
      return await executeTeamClear(args, config);
    case "scc_split_quarter":
      return await executeSplitQuarter(args, config);
    case "scc_sync_coin":
      return await executeSyncCoin(args, config);
    case "scc_dual_prize":
      return await executeDualPrize(args, config);
    case "scc_twin_encore":
      return await executeTwinEncore(args, config);
    case "scc_all_nighter":
      return await executeAllNighter(args, config);
    default:
      return executeTool(spec, args, config);
  }
}

export async function handleA2aRpc(
  body: unknown,
  config: RuntimeConfig,
): Promise<{ status: number; payload: unknown }> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      status: 400,
      payload: {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
      },
    };
  }

  const req = body as Record<string, unknown>;
  const id = req.id ?? null;
  const method = typeof req.method === "string" ? req.method : "";
  const params =
    req.params && typeof req.params === "object" && !Array.isArray(req.params)
      ? (req.params as Record<string, unknown>)
      : {};

  // Accept both A2A v0.3 and v1.0 method aliases
  if (method === "tasks/get" || method === "GetTask") {
    const taskId = String(params.id ?? params.taskId ?? "");
    const task = taskStore.get(taskId);
    if (!task) {
      return {
        status: 200,
        payload: {
          jsonrpc: "2.0",
          id,
          error: { code: -32001, message: `Task not found: ${taskId}` },
        },
      };
    }
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id, result: { kind: "task", ...task } },
    };
  }

  if (method === "tasks/cancel" || method === "CancelTask") {
    const taskId = String(params.id ?? params.taskId ?? "");
    const task = taskStore.get(taskId);
    if (!task) {
      return {
        status: 200,
        payload: {
          jsonrpc: "2.0",
          id,
          error: { code: -32001, message: `Task not found: ${taskId}` },
        },
      };
    }
    task.status = { state: "canceled", timestamp: new Date().toISOString() };
    saveTask(task);
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id, result: { kind: "task", ...task } },
    };
  }

  if (method !== "message/send" && method !== "SendMessage") {
    return {
      status: 200,
      payload: {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unsupported A2A method: ${method}` },
      },
    };
  }

  const message =
    params.message && typeof params.message === "object"
      ? (params.message as Record<string, unknown>)
      : {};
  const msgMeta =
    message.metadata && typeof message.metadata === "object"
      ? (message.metadata as Record<string, unknown>)
      : {};

  const existingTaskId =
    typeof message.taskId === "string"
      ? message.taskId
      : typeof params.taskId === "string"
        ? params.taskId
        : undefined;
  const existingTask = existingTaskId ? taskStore.get(existingTaskId) : undefined;

  let spec: StarlightToolSpec | null = null;
  let args: Record<string, unknown> = {};

  if (existingTask) {
    spec = TOOL_BY_SKILL_ID.get(existingTask.skillId) ?? null;
    args = existingTask.args;
  } else {
    const resolved = resolveSkillAndArgs(message);
    spec = resolved.spec;
    args = resolved.args;
  }

  if (!spec) {
    return {
      status: 200,
      payload: {
        jsonrpc: "2.0",
        id,
        error: {
          code: -32602,
          message: "Unknown A2A skill. Consult /.well-known/agent-card.json for valid skill IDs.",
        },
      },
    };
  }

  const taskId = existingTask?.id ?? existingTaskId ?? randomUUID();
  const contextId = existingTask?.contextId ?? (typeof message.contextId === "string" ? message.contextId : randomUUID());

  if (existingTask?.status.state === "completed") {
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id, result: { kind: "task", ...existingTask } },
    };
  }

  // Check input validation before charging
  const validation = validateToolInput(spec, args);
  if (!validation.ok) {
    const failedTask = buildFailedA2aTask(
      taskId,
      contextId,
      spec,
      args,
      `Input validation failed: ${validation.errors.join("; ")}`,
    );
    saveTask(failedTask);
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id, result: { kind: "task", ...failedTask } },
    };
  }

  // Handle a2a-x402 v0.2 payment requirement for paid skills
  let receipts: unknown[] = [];
  let fingerprint: string | undefined;

  if (spec.paid) {
    const paymentPayload = msgMeta["x402.payment.payload"];
    if (!paymentPayload) {
      const required = buildPaymentRequired({ config, tool: spec, transport: "a2a" });
      const pendingTask: A2aTaskRecord = {
        id: taskId,
        contextId,
        skillId: spec.a2aSkillId,
        args,
        status: {
          state: "input-required",
          timestamp: new Date().toISOString(),
          message: {
            kind: "message",
            role: "agent",
            messageId: randomUUID(),
            parts: [
              {
                kind: "text",
                text: `INSERT SLUG: ${spec.displayName} requires ${spec.sparks} Sparks (${spec.tokensFormatted} Tokens / ${spec.usdFormatted} USDC on Base).`,
              },
            ],
            metadata: {
              "x402.payment.status": "payment-required",
              "x402.payment.required": required,
            },
          },
        },
      };
      saveTask(pendingTask);
      return {
        status: 200,
        payload: { jsonrpc: "2.0", id, result: { kind: "task", ...pendingTask } },
      };
    }

    const reqDigest = sha256Hex(canonicalJson({ skill: spec.a2aSkillId, args }));
    const settled = await verifyAndSettlePayment({
      config,
      tool: spec,
      payment: paymentPayload,
      requestDigest: reqDigest,
      idempotencyKey: taskId,
      transport: "a2a",
    });

    if (settled.kind === "error") {
      const rejectedTask: A2aTaskRecord = {
        id: taskId,
        contextId,
        skillId: spec.a2aSkillId,
        args,
        status: {
          state: "failed",
          timestamp: new Date().toISOString(),
          message: {
            kind: "message",
            role: "agent",
            messageId: randomUUID(),
            parts: [{ kind: "text", text: settled.message }],
            metadata: {
              "x402.payment.status": "payment-failed",
              "x402.payment.error": settled.code,
            },
          },
        },
      };
      saveTask(rejectedTask);
      return {
        status: 200,
        payload: { jsonrpc: "2.0", id, result: { kind: "task", ...rejectedTask } },
      };
    }

    fingerprint = settled.fingerprint;
    receipts = [settled.receipt];

    if (settled.idempotentReplay && settled.cachedOutput) {
      const replayTask: A2aTaskRecord = {
        id: taskId,
        contextId,
        skillId: spec.a2aSkillId,
        args,
        status: {
          state: "completed",
          timestamp: new Date().toISOString(),
          message: {
            kind: "message",
            role: "agent",
            messageId: randomUUID(),
            parts: [
              {
                kind: "text",
                text: `${spec.displayName} (${spec.callId}) — idempotent replay (task ${taskId}).`,
              },
            ],
            metadata: {
              "x402.payment.status": "payment-completed",
              "x402.payment.receipts": receipts,
              "x402.idempotent-replay": true,
            },
          },
        },
        artifacts: [
          {
            artifactId: randomUUID(),
            name: `${spec.a2aSkillId}-result`,
            parts: [
              { kind: "data", data: settled.cachedOutput },
              { kind: "text", text: JSON.stringify(settled.cachedOutput) },
            ],
          },
        ],
      };
      saveTask(replayTask);
      return {
        status: 200,
        payload: { jsonrpc: "2.0", id, result: { kind: "task", ...replayTask } },
      };
    }
  }

  let output: Record<string, unknown>;
  try {
    output = await executeA2aTool(spec, args, config);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Tool execution failed.";
    const failedTask = buildFailedA2aTask(
      taskId,
      contextId,
      spec,
      args,
      `Execution failed: ${message}`,
    );
    saveTask(failedTask);
    return {
      status: 200,
      payload: { jsonrpc: "2.0", id, result: { kind: "task", ...failedTask } },
    };
  }
  if (fingerprint) {
    try {
      await cacheSettledOutput(fingerprint, output);
    } catch {
      /* completed task retained in memory; ledger cache may be retried */
    }
  }

  const completedTask: A2aTaskRecord = {
    id: taskId,
    contextId,
    skillId: spec.a2aSkillId,
    args,
    status: {
      state: "completed",
      timestamp: new Date().toISOString(),
      message: {
        kind: "message",
        role: "agent",
        messageId: randomUUID(),
        parts: [
          {
            kind: "text",
            text: `${spec.displayName} (${spec.callId}) completed cleanly.`,
          },
        ],
        ...(spec.paid
          ? {
              metadata: {
                "x402.payment.status": "payment-completed",
                "x402.payment.receipts": receipts,
              },
            }
          : {}),
      },
    },
    artifacts: [
      {
        artifactId: randomUUID(),
        name: `${spec.a2aSkillId}-result`,
        parts: [
          { kind: "data", data: output },
          { kind: "text", text: JSON.stringify(output) },
        ],
      },
    ],
  };
  saveTask(completedTask);

  return {
    status: 200,
    payload: { jsonrpc: "2.0", id, result: { kind: "task", ...completedTask } },
  };
}
