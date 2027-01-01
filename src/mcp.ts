import { ALL_TOOLS, TOOL_BY_NAME } from "./catalog.ts";
import {
  CANONICAL_BRANDING,
  MCP_PROTOCOL_VERSION,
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
  executeDualPrize,
  executeAllNighter,
  executeTwinEncore,
  executeSyncCoin,
  executeScoreChalk,
  executeTool,
  validateToolInput,
} from "./tools/index.ts";
import {
  buildPaymentRequired,
  cacheSettledOutput,
  decodePaymentHeader,
  verifyAndSettlePayment,
} from "./x402.ts";

export function buildMcpServerCard(config: RuntimeConfig): Record<string, unknown> {
  return {
    name: config.serviceName,
    slug: config.slug,
    version: config.version,
    protocolVersion: MCP_PROTOCOL_VERSION,
    transport: "streamable-http",
    endpoint: `${config.publicBaseUrl}/mcp`,
    author: CANONICAL_BRANDING.author,
    organization: CANONICAL_BRANDING.organization,
    website: CANONICAL_BRANDING.website,
    capabilities: {
      tools: { listChanged: false },
      x402: {
        version: 2,
        network: config.network,
        asset: config.asset,
        payTo: config.payTo,
        paymentMetaKey: "x402/payment",
        receiptMetaKey: "x402/payment-response",
      },
    },
    tools: ALL_TOOLS.map((t) => ({
      name: t.toolName,
      callId: t.callId,
      title: t.annotations.title,
      paid: t.paid,
      sparks: t.sparks,
      priceUsd: t.usdFormatted,
      amountMicroUsd: String(t.microUsd),
      zone: t.zone,
      affinity: t.affinity,
      timing: t.timing,
      minRankTier: t.minRankTier,
      description: t.description,
    })),
  };
}

function jsonRpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function jsonRpcError(id: unknown, code: number, message: string, data?: unknown) {
  return {
    jsonrpc: "2.0",
    id: id ?? null,
    error: { code, message, ...(data !== undefined ? { data } : {}) },
  };
}

export async function handleMcpRpc(
  body: unknown,
  config: RuntimeConfig,
): Promise<{ status: number; payload: unknown }> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return {
      status: 400,
      payload: jsonRpcError(null, -32600, "Invalid JSON-RPC 2.0 request object."),
    };
  }

  const req = body as Record<string, unknown>;
  const id = req.id;
  const method = typeof req.method === "string" ? req.method : "";
  const params =
    req.params && typeof req.params === "object" && !Array.isArray(req.params)
      ? (req.params as Record<string, unknown>)
      : {};

  switch (method) {
    case "initialize": {
      const requestedVersion =
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : MCP_PROTOCOL_VERSION;
      return {
        status: 200,
        payload: jsonRpcResult(id, {
          protocolVersion:
            requestedVersion === "2025-03-26" || requestedVersion === "2025-06-18"
              ? requestedVersion
              : MCP_PROTOCOL_VERSION,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: config.slug,
            title: config.serviceName,
            version: config.version,
          },
          instructions:
            "Welcome to The Starlight Cartridge Club! Call scc_clubhouse_directory or scc_free_demo first for zero-cost Beat-1 scouting before invoking paid x402 tools.",
        }),
      };
    }

    case "notifications/initialized":
    case "notifications/cancelled":
      return { status: 202, payload: null };

    case "ping":
      return { status: 200, payload: jsonRpcResult(id, {}) };

    case "tools/list":
      return {
        status: 200,
        payload: jsonRpcResult(id, {
          tools: ALL_TOOLS.map((t) => ({
            name: t.toolName,
            title: t.annotations.title,
            description: t.description,
            inputSchema: t.inputSchema,
            outputSchema: t.outputSchema,
            annotations: t.annotations,
          })),
        }),
      };

    case "tools/call": {
      const toolName = typeof params.name === "string" ? params.name : "";
      const spec = TOOL_BY_NAME.get(toolName);
      if (!spec) {
        return {
          status: 200,
          payload: jsonRpcResult(id, {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "UNKNOWN_TOOL",
                  message: `Tool "${toolName}" not found. Call tools/list or scc_clubhouse_directory.`,
                }),
              },
            ],
          }),
        };
      }

      const args =
        params.arguments &&
        typeof params.arguments === "object" &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      const meta =
        params._meta && typeof params._meta === "object" && !Array.isArray(params._meta)
          ? (params._meta as Record<string, unknown>)
          : {};

      let paymentPayload: unknown = meta["x402/payment"];
      if (typeof paymentPayload === "string") {
        paymentPayload = decodePaymentHeader(paymentPayload);
      }

      // Unpaid call on a paid tool -> @x402/mcp challenge (isError: true + structuredContent)
      if (spec.paid && !paymentPayload) {
        const challenge = buildPaymentRequired({
          config,
          tool: spec,
          transport: "mcp",
        });
        return {
          status: 200,
          payload: jsonRpcResult(id, {
            isError: true,
            content: [{ type: "text", text: JSON.stringify(challenge) }],
            structuredContent: challenge,
          }),
        };
      }

      // Validate input strictly BEFORE settling payment (never charge on malformed input!)
      const validation = validateToolInput(spec, args);
      if (!validation.ok) {
        return {
          status: 200,
          payload: jsonRpcResult(id, {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "INVALID_INPUT",
                  errors: validation.errors,
                }),
              },
            ],
          }),
        };
      }

      // Settle payment for paid tools
      let paymentResponseMeta: Record<string, unknown> | undefined;
      let fingerprint: string | undefined;

      if (spec.paid) {
        const reqDigest = sha256Hex(canonicalJson({ tool: spec.toolName, args }));
        const idempotencyKey =
          typeof meta["idempotencyKey"] === "string"
            ? (meta["idempotencyKey"] as string)
            : undefined;

        const settled = await verifyAndSettlePayment({
          config,
          tool: spec,
          payment: paymentPayload,
          requestDigest: reqDigest,
          idempotencyKey,
          transport: "mcp",
        });

        if (settled.kind === "error") {
          return {
            status: 200,
            payload: jsonRpcResult(id, {
              isError: true,
              content: [
                {
                  type: "text",
                  text: JSON.stringify({
                    error: settled.code,
                    httpStatus: settled.httpStatus,
                    message: settled.message,
                  }),
                },
              ],
            }),
          };
        }

        fingerprint = settled.fingerprint;
        paymentResponseMeta = { "x402/payment-response": settled.receipt };

        if (settled.idempotentReplay && settled.cachedOutput) {
          return {
            status: 200,
            payload: jsonRpcResult(id, {
              isError: false,
              content: [{ type: "text", text: JSON.stringify(settled.cachedOutput) }],
              structuredContent: settled.cachedOutput,
              _meta: { ...paymentResponseMeta, "x402/idempotent-replay": true },
            }),
          };
        }
      }

      try {
        const output =
          spec.toolName === "scc_playbook_fetch"
            ? await executePlaybookFetch(args, config)
            : spec.toolName === "scc_score_chalk"
              ? await executeScoreChalk(args, config)
              : spec.toolName === "scc_combo_flame"
                ? await executeComboFlame(args, config)
                : spec.toolName === "scc_credits_blitz"
                  ? executeCreditsBlitz(args, config)
                  : spec.toolName === "scc_marquee_march"
                    ? await executeMarqueeMarch(args, config)
                    : spec.toolName === "scc_victory_lap"
                      ? await executeVictoryLap(args, config)
                      : spec.toolName === "scc_attract_mode"
                        ? await executeAttractMode(args, config)
                        : spec.toolName === "scc_player_one"
                          ? await executePlayerOne(args, config)
                          : spec.toolName === "scc_player_two"
                            ? await executePlayerTwo(args, config)
                            : spec.toolName === "scc_tag_team"
                              ? await executeTagTeam(args, config)
                              : spec.toolName === "scc_team_clear"
                                ? await executeTeamClear(args, config)
                                : spec.toolName === "scc_split_quarter"
                                  ? await executeSplitQuarter(args, config)
                                  : spec.toolName === "scc_sync_coin"
                                    ? await executeSyncCoin(args, config)
                                    : spec.toolName === "scc_dual_prize"
                                      ? await executeDualPrize(args, config)
                                      : spec.toolName === "scc_twin_encore"
                                        ? await executeTwinEncore(args, config)
                                        : spec.toolName === "scc_all_nighter"
                                          ? await executeAllNighter(args, config)
                                          : executeTool(spec, args, config);
        if (fingerprint) {
          try {
            await cacheSettledOutput(fingerprint, output);
          } catch {
            /* output stays in response; ledger cache is retried via Idempotency-Key */
          }
        }
        return {
          status: 200,
          payload: jsonRpcResult(id, {
            isError: false,
            content: [{ type: "text", text: JSON.stringify(output) }],
            structuredContent: output,
            ...(paymentResponseMeta ? { _meta: paymentResponseMeta } : {}),
          }),
        };
      } catch (err) {
        return {
          status: 200,
          payload: jsonRpcResult(id, {
            isError: true,
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  error: "TOOL_EXECUTION_ERROR",
                  message: (err as Error).message,
                }),
              },
            ],
          }),
        };
      }
    }

    default:
      return {
        status: 200,
        payload: jsonRpcError(id, -32601, `Method not found: ${method}`),
      };
  }
}
