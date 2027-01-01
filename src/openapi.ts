import { FREE_DISCOVERY_TOOLS, PAID_STARTER_TOOLS, TOOL_BY_NAME } from "./catalog.ts";
import type { RuntimeConfig } from "./config.ts";

export function buildOpenApiDocument(config: RuntimeConfig): Record<string, unknown> {
  const paidPaths: Record<string, unknown> = {};

  for (const t of PAID_STARTER_TOOLS) {
    paidPaths[t.httpPath] = {
      get: {
        operationId: `get402_${t.toolName}`,
        summary: `${t.displayName} — x402 quote (HTTP 402)`,
        description: t.description,
        tags: [t.zone.replace(/^Zone \d+: /, "")],
        responses: {
          "402": {
            description: "Payment required — PAYMENT-REQUIRED header contains x402 v2 challenge",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/PaymentRequired" },
              },
            },
          },
        },
      },
      post: {
        operationId: `post_${t.toolName}`,
        summary: t.displayName,
        description: `${t.description} Settled on ${config.network} USDC via x402 v2.`,
        tags: [t.zone.replace(/^Zone \d+: /, "")],
        parameters: [
          {
            name: "PAYMENT-SIGNATURE",
            in: "header",
            required: true,
            schema: { type: "string" },
            description: "Base64-encoded x402 v2 PaymentPayload (alias: X-PAYMENT)",
          },
          {
            name: "Idempotency-Key",
            in: "header",
            required: false,
            schema: { type: "string" },
          },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: t.inputSchema,
              example: t.inputExample,
            },
          },
        },
        responses: {
          "200": {
            description: "Tool output — PAYMENT-RESPONSE header contains settlement receipt",
            content: {
              "application/json": {
                schema: t.outputSchema,
                example: t.outputExample,
              },
            },
          },
          "402": { description: "Payment invalid or insufficient" },
          "409": { description: "TAP_CODE_ALREADY_PUNCHED — duplicate authorization" },
          "422": { description: "INVALID_INPUT — payment not settled" },
          "429": { description: "RATE_LIMIT — too many paid plays from this IP" },
        },
        "x-x402": {
          amountMicroUsd: String(t.microUsd),
          priceUsdc: (t.microUsd / 1_000_000).toFixed(6),
          payTo: config.payTo,
          network: config.network,
          asset: config.asset,
          sampleUrl: `${config.publicBaseUrl}${t.samplePath}`,
        },
      },
    };
    const demoSchema = TOOL_BY_NAME.get("scc_free_demo")!.outputSchema;
    paidPaths[t.samplePath] = {
      get: {
        operationId: `sample_${t.toolName}`,
        summary: `Beat-1 free demo — ${t.displayName}`,
        responses: {
          "200": {
            description: "scc_free_demo envelope with sample_output (no payment)",
            content: {
              "application/json": {
                schema: demoSchema,
                example: {
                  demo_mode: true,
                  tool_name: t.toolName,
                  cost_sparks: 0,
                  sample_input: t.inputExample,
                  sample_output: t.outputExample,
                },
              },
            },
          },
        },
      },
    };
  }

  return {
    openapi: "3.1.0",
    info: {
      title: config.serviceName,
      version: config.version,
      description:
        "HTTP x402 v2 routes for The Starlight Cartridge Club — 10 paid agent cabinets on Base USDC, plus free discovery.",
      contact: { name: "Keith S.", url: "https://kwizzlesurp.com" },
    },
    servers: [{ url: config.publicBaseUrl }],
    paths: {
      "/.well-known/x402": {
        get: {
          operationId: "discovery_x402",
          summary: "x402 v2 discovery manifest",
          responses: { "200": { description: "Full catalog" } },
        },
      },
      "/health": {
        get: {
          operationId: "health",
          summary: "Service health & payTo verification",
          responses: { "200": { description: "JSON health payload" } },
        },
      },
      "/mcp": {
        get: {
          operationId: "mcp_server_card",
          summary: "MCP Streamable HTTP server card (200 JSON)",
          responses: { "200": { description: "Server card with tools[] and x402 capabilities" } },
        },
        post: {
          operationId: "mcp_jsonrpc",
          summary: "MCP JSON-RPC (tools/list, tools/call, initialize)",
          description:
            "Paid tools require `params._meta[\"x402/payment\"]` with a base64 or object PaymentPayload on `tools/call`. " +
            "Unpaid paid-tool calls return JSON-RPC result with `isError: true` and `structuredContent` PAYMENT_REQUIRED. " +
            "Successful settlement returns `result._meta[\"x402/payment-response\"]` (SettlementReceipt).",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/McpJsonRpcRequest" },
                examples: {
                  toolsList: {
                    summary: "tools/list",
                    value: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} },
                  },
                  unpaidCall: {
                    summary: "tools/call without payment (challenge)",
                    value: {
                      jsonrpc: "2.0",
                      id: 2,
                      method: "tools/call",
                      params: { name: "scc_agent_card_lint", arguments: { agent_card: {}, require_x402_extension: false } },
                    },
                  },
                  paidCall: {
                    summary: "tools/call with @x402/mcp payment meta",
                    value: {
                      jsonrpc: "2.0",
                      id: 3,
                      method: "tools/call",
                      params: {
                        name: "scc_agent_card_lint",
                        arguments: { agent_card: { protocolVersion: "0.3.0", skills: [] }, require_x402_extension: false },
                        _meta: {
                          "x402/payment": { $ref: "#/components/schemas/PaymentPayloadExample" },
                          idempotencyKey: "optional-client-key",
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "JSON-RPC 2.0 response (payment challenges use HTTP 200 + isError)",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/McpJsonRpcResponse" } },
              },
            },
          },
          "x-x402": {
            paymentMetaKey: "x402/payment",
            receiptMetaKey: "x402/payment-response",
            transport: "mcp-streamable-http",
            network: config.network,
            payTo: config.payTo,
          },
        },
      },
      "/a2a": {
        get: {
          operationId: "a2a_agent_card",
          summary: "A2A Agent Card (same as /.well-known/agent-card.json)",
          responses: { "200": { description: "Agent card v0.3 with 12 skills" } },
        },
        post: {
          operationId: "a2a_jsonrpc",
          summary: "A2A JSON-RPC — message/send / SendMessage with a2a-x402 v0.2",
          description:
            "Unpaid skill invocation returns a Task in `input-required` with `status.message.metadata[\"x402.payment.status\"]=payment-required` " +
            "and embedded PAYMENT-REQUIRED in metadata. Continuation supplies `metadata[\"x402.payment.payload\"]` (PaymentPayload) and " +
            "`metadata[\"x402.payment.status\"]=payment-submitted`. Completed tasks include `metadata[\"x402.payment.receipts\"][]`.",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/A2aJsonRpcRequest" },
                examples: {
                  unpaidSend: {
                    summary: "message/send — unpaid (input-required)",
                    value: {
                      jsonrpc: "2.0",
                      id: 10,
                      method: "message/send",
                      params: {
                        message: {
                          kind: "message",
                          role: "user",
                          parts: [
                            {
                              kind: "data",
                              data: { skill: "scc-agent-card-lint", input: { agent_card: {}, require_x402_extension: false } },
                            },
                          ],
                        },
                      },
                    },
                  },
                  paidContinuation: {
                    summary: "SendMessage with payment on existing taskId",
                    value: {
                      jsonrpc: "2.0",
                      id: 11,
                      method: "SendMessage",
                      params: {
                        message: {
                          kind: "message",
                          role: "user",
                          taskId: "<task-id-from-input-required>",
                          parts: [{ kind: "text", text: "Payment attached" }],
                          metadata: {
                            "x402.payment.status": "payment-submitted",
                            "x402.payment.payload": { $ref: "#/components/schemas/PaymentPayloadExample" },
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          responses: {
            "200": {
              description: "JSON-RPC Task or error",
              content: {
                "application/json": { schema: { $ref: "#/components/schemas/A2aJsonRpcResponse" } },
              },
            },
          },
          "x-x402": {
            extension: "https://github.com/google-agentic-commerce/a2a-x402/blob/main/spec/v0.2",
            statusMetaKey: "x402.payment.status",
            payloadMetaKey: "x402.payment.payload",
            receiptsMetaKey: "x402.payment.receipts",
            network: config.network,
            payTo: config.payTo,
          },
        },
      },
      "/scc/high-score-board": {
        get: {
          operationId: "scc_high_score_board",
          summary: "Privacy-safe recent settlement sample for lobby UI",
          responses: {
            "200": {
              description: "Recent tool settlements without payer addresses or tx hashes",
            },
          },
        },
      },
      "/scc/high-score-board/stream": {
        get: {
          operationId: "scc_high_score_board_stream",
          summary: "SSE stream of privacy-safe score board updates (reconnect before serverless timeout)",
          parameters: [
            {
              name: "Accept",
              in: "header",
              required: true,
              schema: { type: "string", const: "text/event-stream" },
            },
          ],
          responses: {
            "200": { description: "text/event-stream board events (~20s interval, ~28s max)" },
          },
        },
      },
      "/scc/ledger-reconcile": {
        post: {
          operationId: "scc_ledger_reconcile",
          summary: "Operator-only attach tool output to a settled fingerprint (when Redis was down)",
          description:
            "Enabled only when SCC_LEDGER_RECONCILE_TOKEN is set. Bearer auth required. Use when a payment settled but durable output never persisted fleet-wide.",
          security: [{ ledgerReconcileBearer: [] }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["fingerprint", "requestDigest", "output"],
                  properties: {
                    fingerprint: { type: "string" },
                    requestDigest: { type: "string" },
                    output: { type: "object" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "Output attached" },
            "401": { description: "Missing or invalid Bearer token" },
            "404": { description: "Reconcile disabled or fingerprint unknown" },
          },
        },
      },
      "/scc/directory": {
        get: {
          operationId: "scc_clubhouse_directory",
          summary: "Free clubhouse directory",
          responses: { "200": { description: "All cabinets with quotes" } },
        },
      },
      "/scc/spark-meter": {
        get: {
          operationId: "scc_spark_meter",
          summary: "Free spark / micro-USDC price board",
          description:
            "Compact paid-cabinet quotes for x402 authorization.value budgeting. MCP tool scc_spark_meter.",
          responses: { "200": { description: "spark-meter v1 JSON" } },
        },
      },
      "/scc/cabinet-match": {
        get: {
          operationId: "scc_cabinet_match",
          summary: "Free intent-based cabinet router",
          description:
            "Ranks paid cabinets by intent/tags with quotes and next-step URLs. MCP tool scc_cabinet_match.",
          parameters: [
            {
              name: "intent",
              in: "query",
              schema: { type: "string" },
              description: "Natural-language goal for matching",
            },
            {
              name: "tags",
              in: "query",
              schema: { type: "string" },
              description: "Comma-separated tag hints",
            },
            {
              name: "max_results",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 10, default: 3 },
            },
          ],
          responses: { "200": { description: "cabinet-match v1 JSON" } },
        },
      },
      "/scc/coin-slot": {
        get: {
          operationId: "scc_coin_slot",
          summary: "Free per-cabinet x402 payment recipe",
          description:
            "HTTP/MCP/A2A step lists, headers, and curl hints for one paid cabinet. MCP tool scc_coin_slot.",
          parameters: [
            {
              name: "tool_name",
              in: "query",
              schema: { type: "string" },
              description: "Paid tool name or route slug (e.g. scc_agent_card_lint)",
            },
            {
              name: "call_id",
              in: "query",
              schema: { type: "string" },
              description: "Cabinet call id (e.g. SCC-01) — alternative to tool_name",
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
          ],
          responses: {
            "200": { description: "coin-slot v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/quote-lane": {
        get: {
          operationId: "scc_quote_lane",
          summary: "Free x402 PAYMENT-REQUIRED preview for one cabinet",
          description:
            "Offline x402 v2 quote identical to live 402 challenges for HTTP, MCP, and A2A. MCP tool scc_quote_lane.",
          parameters: [
            {
              name: "tool_name",
              in: "query",
              schema: { type: "string" },
              description: "Paid tool name (e.g. scc_agent_card_lint)",
            },
            {
              name: "call_id",
              in: "query",
              schema: { type: "string" },
              description: "Cabinet call id (e.g. SCC-01)",
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
          ],
          responses: {
            "200": { description: "quote-lane v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/pay-gate": {
        get: {
          operationId: "scc_pay_gate_get",
          summary: "Free pay-gate checklist for one cabinet",
          description:
            "GET returns checklist mode; POST (or GET with payment_base64) lints PaymentPayload offline. MCP tool scc_pay_gate.",
          parameters: [
            {
              name: "tool_name",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "call_id",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            {
              name: "payment_base64",
              in: "query",
              schema: { type: "string" },
              description: "Optional base64 PaymentPayload for preflight lint",
            },
          ],
          responses: {
            "200": { description: "pay-gate v1 JSON" },
            "400": { description: "Invalid cabinet or payment" },
          },
        },
        post: {
          operationId: "scc_pay_gate",
          summary: "Lint PaymentPayload before settle",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    payment_payload: { type: "object" },
                    payment_base64: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "pay-gate preflight JSON with ready boolean" },
            "400": { description: "Invalid request" },
          },
        },
      },
      "/scc/tap-play": {
        get: {
          operationId: "scc_tap_play",
          summary: "Free fire-button settle blueprint for one cabinet",
          description:
            "HTTP/MCP/A2A tap request templates, retry matrix, optional coin-slot recipes. Use after pay-gate reports ready. MCP tool scc_tap_play.",
          parameters: [
            {
              name: "tool_name",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "call_id",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
            {
              name: "include_recipes",
              in: "query",
              schema: { type: "boolean" },
            },
          ],
          responses: {
            "200": { description: "tap-play v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/prize-ticket": {
        get: {
          operationId: "scc_prize_ticket_get",
          summary: "Free victory screen — post-settle receipt playbook",
          description:
            "SettlementReceipt schema, PAYMENT-RESPONSE decode guide, 502 recovery. MCP tool scc_prize_ticket.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
          ],
          responses: {
            "200": { description: "prize-ticket v1 playbook JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
        post: {
          operationId: "scc_prize_ticket_post",
          summary: "Offline lint SettlementReceipt after settle",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    transport: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
                    payment_response: { $ref: "#/components/schemas/SettlementReceipt" },
                    payment_response_base64: { type: "string" },
                  },
                },
              },
            },
          },
          responses: {
            "200": { description: "prize-ticket lint JSON with valid + checks" },
            "400": { description: "Invalid request" },
          },
        },
      },
      "/scc/bonus-stage": {
        get: {
          operationId: "scc_bonus_stage",
          summary: "Free BONUS STAGE — related cabinet cross-sell after a win",
          description:
            "Ranks related paid cabinets (tags, zone, keyword families) with play-runway URLs for the next x402 play. MCP tool scc_bonus_stage.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "max_results",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 5, default: 3 },
            },
          ],
          responses: {
            "200": { description: "bonus-stage v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/score-chalk": {
        get: {
          operationId: "scc_score_chalk",
          summary: "Free HIGH SCORE CHALK — lobby visibility coach after settle",
          description:
            "Per-cabinet high-score board poll/SSE URLs, privacy notes, and optional include_snapshot feed slice. MCP tool scc_score_chalk.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "include_snapshot",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed privacy-safe settlement feed sample.",
            },
          ],
          responses: {
            "200": { description: "score-chalk v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/combo-flame": {
        get: {
          operationId: "scc_combo_flame",
          summary: "Free COMBO FLAME — post-chalk streak coach for the next paid play",
          description:
            "Bonus pick, urgency copy, armed insert-continue URL, optional include_hot_snapshot sparkline rank. MCP tool scc_combo_flame (play-runway step 13).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "include_hot_snapshot",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed privacy-safe hot-rank snapshot.",
            },
            {
              name: "bonus_rank",
              in: "query",
              schema: { type: "integer" },
              description: "Which bonus-stage pick to flame (1-based, default 1).",
            },
          ],
          responses: {
            "200": { description: "combo-flame v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/credits-blitz": {
        get: {
          operationId: "scc_credits_blitz",
          summary: "Free CREDITS BLITZ — multi-cabinet paid session planner",
          description:
            "Queue 1–3 bonus picks with total micro-USDC, optional budget cap, chained insert-continue URLs. MCP tool scc_credits_blitz (play-runway step 14).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "queue_depth",
              in: "query",
              schema: { type: "integer" },
              description: "Bonus cabinets to queue (1–3, default 2).",
            },
            {
              name: "budget_micro_usd",
              in: "query",
              schema: { type: "string" },
              description: "Optional spend cap in micro-USDC.",
            },
            {
              name: "prefer_hot",
              in: "query",
              schema: { type: "boolean" },
              description:
                "When false (prefer_hot=0), replay URLs to march/lap/attract disable hot reorder.",
            },
            {
              name: "include_runways",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full play-runway per queued cabinet.",
            },
          ],
          responses: {
            "200": { description: "credits-blitz v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/marquee-march": {
        get: {
          operationId: "scc_marquee_march",
          summary: "Free MARQUEE MARCH — hot-lobby blitz execution order",
          description:
            "Reorder credits-blitz queue by settlement-feed hot cabinets; march_rows with chained insert-continue URLs. MCP tool scc_marquee_march (play-runway step 15).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "queue_depth",
              in: "query",
              schema: { type: "integer" },
              description: "Forwarded to credits-blitz (1–3, default 2).",
            },
            {
              name: "budget_micro_usd",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "prefer_hot",
              in: "query",
              schema: { type: "boolean" },
              description: "Reorder by lobby hot rank (default true).",
            },
            {
              name: "include_blitz",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full credits-blitz JSON.",
            },
          ],
          responses: {
            "200": { description: "marquee-march v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/victory-lap": {
        get: {
          operationId: "scc_victory_lap",
          summary: "Free VICTORY LAP — post-march session finale",
          description:
            "Composes marquee-march and expands lap_rows with per-cabinet settle checklists. MCP tool scc_victory_lap (play-runway step 16). Preserves queue_depth and budget_micro_usd handoff.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "queue_depth",
              in: "query",
              schema: { type: "integer" },
              description: "Forwarded to credits-blitz via marquee-march (1–3, default 2).",
            },
            {
              name: "budget_micro_usd",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "prefer_hot",
              in: "query",
              schema: { type: "boolean" },
              description: "Reorder by lobby hot rank (default true).",
            },
            {
              name: "include_march",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full marquee-march JSON.",
            },
          ],
          responses: {
            "200": { description: "victory-lap v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/tag-team": {
        get: {
          operationId: "scc_tag_team",
          summary: "Free TAG TEAM — dual P1+P2 co-op mission planner",
          description:
            "Composes player-one + player-two in one call: P1 cabinet pick, P2 bonus/alternate, summed session micro-USDC, both 5-step sequences. MCP tool scc_tag_team (play-runway step 20).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "include_player_one",
              in: "query",
              schema: { type: "boolean" },
            },
            {
              name: "include_player_two",
              in: "query",
              schema: { type: "boolean" },
            },
          ],
          responses: {
            "200": { description: "tag-team v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
      },
      "/scc/split-quarter": {
        get: {
          operationId: "scc_split_quarter_get",
          summary: "Free SPLIT QUARTER — dual-wallet PaymentPayload lint",
          description:
            "Resolves tag-team cabinets then offline-lints separate x402 PaymentPayloads for P1 and P2. MCP tool scc_split_quarter (play-runway step 22).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            { name: "p1_payment_base64", in: "query", schema: { type: "string" } },
            { name: "p2_payment_base64", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "split-quarter v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
        post: {
          operationId: "scc_split_quarter",
          summary: "Free SPLIT QUARTER — POST dual PaymentPayload preflight",
          description:
            "Offline dual lint with exact authorization.value per cabinet. Query params select P1/P2 cabinets; body carries payloads and may override picks.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            { name: "p1_payment_base64", in: "query", schema: { type: "string" } },
            { name: "p2_payment_base64", in: "query", schema: { type: "string" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    intent: { type: "string" },
                    p1_pick: {
                      type: "string",
                      enum: ["cheapest", "hottest", "intent", "anchor"],
                    },
                    next_tool_name: { type: "string" },
                    next_call_id: { type: "string" },
                    p2_pick: {
                      type: "string",
                      enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
                    },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    p1_payment_payload: {
                      type: "object",
                      description: "x402 v2 PaymentPayload for P1 wallet slot",
                    },
                    p2_payment_payload: {
                      type: "object",
                      description: "x402 v2 PaymentPayload for P2 wallet slot",
                    },
                    p1_payment_base64: { type: "string" },
                    p2_payment_base64: { type: "string" },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            "200": { description: "split-quarter v1 JSON with preflight slots" },
            "400": { description: "Invalid payload or cabinet resolution failed" },
          },
        },
      },
      "/scc/sync-coin": {
        get: {
          operationId: "scc_sync_coin_get",
          summary: "Free SYNC COIN — sequenced dual-wallet fire coach",
          description:
            "Composes split-quarter exact dual lint then returns sync_strike_rows (P1 fire then P2). MCP tool scc_sync_coin (play-runway step 23).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            {
              name: "include_split_quarter",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full split-quarter JSON.",
            },
          ],
          responses: {
            "200": { description: "sync-coin v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
        post: {
          operationId: "scc_sync_coin",
          summary: "Free SYNC COIN — POST with optional dual PaymentPayload lint",
          description:
            "Same handoff as split-quarter POST; returns sync_strike_rows for ordered co-op settles.",
          parameters: [
            { name: "include_split_quarter", in: "query", schema: { type: "boolean" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    intent: { type: "string" },
                    p1_pick: {
                      type: "string",
                      enum: ["cheapest", "hottest", "intent", "anchor"],
                    },
                    next_tool_name: { type: "string" },
                    next_call_id: { type: "string" },
                    p2_pick: {
                      type: "string",
                      enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
                    },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    p1_payment_payload: { type: "object" },
                    p2_payment_payload: { type: "object" },
                    p1_payment_base64: { type: "string" },
                    p2_payment_base64: { type: "string" },
                    include_split_quarter: { type: "boolean" },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            "200": { description: "sync-coin v1 JSON" },
            "400": { description: "Invalid payload or cabinet resolution failed" },
          },
        },
      },
      "/scc/dual-prize": {
        get: {
          operationId: "scc_dual_prize_get",
          summary: "Free DUAL PRIZE — twin victory funnels after sync-coin",
          description:
            "Composes sync-coin then expands prize_rows with per-wallet victory_steps. MCP tool scc_dual_prize (play-runway step 24).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            {
              name: "include_sync_coin",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full sync-coin JSON.",
            },
          ],
          responses: {
            "200": { description: "dual-prize v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
        post: {
          operationId: "scc_dual_prize",
          summary: "Free DUAL PRIZE — POST with optional dual PaymentPayload lint",
          description:
            "Same co-op handoff as sync-coin POST; returns prize_rows victory funnels per P1/P2 wallet.",
          parameters: [
            { name: "include_sync_coin", in: "query", schema: { type: "boolean" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    intent: { type: "string" },
                    p1_pick: {
                      type: "string",
                      enum: ["cheapest", "hottest", "intent", "anchor"],
                    },
                    next_tool_name: { type: "string" },
                    next_call_id: { type: "string" },
                    p2_pick: {
                      type: "string",
                      enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
                    },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    p1_payment_payload: { type: "object" },
                    p2_payment_payload: { type: "object" },
                    p1_payment_base64: { type: "string" },
                    p2_payment_base64: { type: "string" },
                    include_sync_coin: { type: "boolean" },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            "200": { description: "dual-prize v1 JSON" },
            "400": { description: "Invalid payload or cabinet resolution failed" },
          },
        },
      },
      "/scc/twin-encore": {
        get: {
          operationId: "scc_twin_encore_get",
          summary: "Free TWIN ENCORE — loop-back after dual-prize",
          description:
            "Composes dual-prize then returns encore_frames for credits-blitz, attract-mode, and tag-team rematch. MCP tool scc_twin_encore (play-runway step 25).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            { name: "queue_depth", in: "query", schema: { type: "integer" } },
            { name: "budget_micro_usd", in: "query", schema: { type: "string" } },
            {
              name: "include_dual_prize",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full dual-prize JSON.",
            },
          ],
          responses: {
            "200": { description: "twin-encore v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
        post: {
          operationId: "scc_twin_encore",
          summary: "Free TWIN ENCORE — POST with co-op handoff and blitz caps",
          description:
            "Same co-op handoff as dual-prize POST; returns encore_frames with optional queue_depth and budget_micro_usd.",
          parameters: [
            { name: "include_dual_prize", in: "query", schema: { type: "boolean" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    intent: { type: "string" },
                    p1_pick: {
                      type: "string",
                      enum: ["cheapest", "hottest", "intent", "anchor"],
                    },
                    next_tool_name: { type: "string" },
                    next_call_id: { type: "string" },
                    p2_pick: {
                      type: "string",
                      enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
                    },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    queue_depth: { type: "integer" },
                    budget_micro_usd: { type: "string" },
                    include_dual_prize: { type: "boolean" },
                    p1_payment_payload: { type: "object" },
                    p2_payment_payload: { type: "object" },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            "200": { description: "twin-encore v1 JSON" },
            "400": { description: "Invalid payload or cabinet resolution failed" },
          },
        },
      },
      "/scc/all-nighter": {
        get: {
          operationId: "scc_all_nighter_get",
          summary: "Free ALL NIGHTER — sustained shift after twin-encore",
          description:
            "Composes twin-encore then returns night_shift_frames for scouts, co-op briefings, and overnight blitz stacks. MCP tool scc_all_nighter (play-runway step 26).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a"] },
            },
            { name: "queue_depth", in: "query", schema: { type: "integer" } },
            { name: "budget_micro_usd", in: "query", schema: { type: "string" } },
            {
              name: "include_twin_encore",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full twin-encore JSON.",
            },
          ],
          responses: {
            "200": { description: "all-nighter v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
        post: {
          operationId: "scc_all_nighter",
          summary: "Free ALL NIGHTER — POST with co-op handoff",
          description:
            "Same co-op handoff as twin-encore POST; returns night_shift_frames with optional queue_depth and budget_micro_usd.",
          parameters: [
            { name: "include_twin_encore", in: "query", schema: { type: "boolean" } },
          ],
          requestBody: {
            required: false,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    tool_name: { type: "string" },
                    call_id: { type: "string" },
                    intent: { type: "string" },
                    p1_pick: {
                      type: "string",
                      enum: ["cheapest", "hottest", "intent", "anchor"],
                    },
                    next_tool_name: { type: "string" },
                    next_call_id: { type: "string" },
                    p2_pick: {
                      type: "string",
                      enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
                    },
                    transport: { type: "string", enum: ["http", "mcp", "a2a"] },
                    queue_depth: { type: "integer" },
                    budget_micro_usd: { type: "string" },
                    include_twin_encore: { type: "boolean" },
                    include_dual_prize: { type: "boolean" },
                    p1_payment_payload: { type: "object" },
                    p2_payment_payload: { type: "object" },
                  },
                  additionalProperties: false,
                },
              },
            },
          },
          responses: {
            "200": { description: "all-nighter v1 JSON" },
            "400": { description: "Invalid payload or cabinet resolution failed" },
          },
        },
      },
      "/scc/team-clear": {
        get: {
          operationId: "scc_team_clear",
          summary: "Free TEAM CLEAR — dual-cabinet settle checklists after tag-team",
          description:
            "Composes tag-team then expands clear_rows with per-cabinet settle_checklist (shield through score-chalk) for P1 and P2 wallets. MCP tool scc_team_clear (play-runway step 21).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "p1_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "p2_pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "include_tag_team",
              in: "query",
              schema: { type: "boolean" },
            },
          ],
          responses: {
            "200": { description: "team-clear v1 JSON" },
            "400": { description: "Invalid pick or cabinet resolution failed" },
          },
        },
      },
      "/scc/player-two": {
        get: {
          operationId: "scc_player_two",
          summary: "Free PLAYER 2 — co-op second coin after P1 clears a cabinet",
          description:
            "Requires P1 tool_name/call_id; picks a different paid cabinet (bonus, cheapest_other, hottest_other, or explicit next_tool_name) and returns the 5-step second-settle sequence. MCP tool scc_player_two (play-runway step 19).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["bonus", "cheapest_other", "hottest_other", "explicit"],
              },
            },
            {
              name: "include_player_one",
              in: "query",
              schema: { type: "boolean" },
            },
          ],
          responses: {
            "200": { description: "player-two v1 JSON" },
            "400": { description: "Missing P1 anchor or invalid pick" },
          },
        },
      },
      "/scc/player-one": {
        get: {
          operationId: "scc_player_one",
          summary: "Free PLAYER 1 — cold-start shortest path to first paid settle",
          description:
            "Picks a paid cabinet (cheapest, hottest lobby, intent match, or anchor) and returns a 5-step sample→quote→shield→tap→POST sequence. MCP tool scc_player_one (play-runway step 18).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            {
              name: "pick",
              in: "query",
              schema: {
                type: "string",
                enum: ["cheapest", "hottest", "intent", "anchor"],
              },
            },
          ],
          responses: {
            "200": { description: "player-one v1 JSON" },
            "400": { description: "Invalid pick or intent" },
          },
        },
      },
      "/scc/attract-mode": {
        get: {
          operationId: "scc_attract_mode",
          summary: "Free ATTRACT MODE — post-victory-lap idle revenue loop",
          description:
            "Composes victory-lap snapshot and returns neon attract_frames that preserve blitz handoff. MCP tool scc_attract_mode (play-runway step 17).",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "queue_depth",
              in: "query",
              schema: { type: "integer" },
              description: "Forwarded through victory-lap / blitz handoff (1–3, default 2).",
            },
            {
              name: "budget_micro_usd",
              in: "query",
              schema: { type: "string" },
            },
            {
              name: "prefer_hot",
              in: "query",
              schema: { type: "boolean" },
              description: "Reorder by lobby hot rank (default true).",
            },
            {
              name: "include_march",
              in: "query",
              schema: { type: "boolean" },
            },
            {
              name: "include_lap",
              in: "query",
              schema: { type: "boolean" },
              description: "Embed full victory-lap JSON.",
            },
          ],
          responses: {
            "200": { description: "attract-mode v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/replay-shield": {
        get: {
          operationId: "scc_replay_shield",
          summary: "Free REPLAY SHIELD — idempotency coach before tap-play",
          description:
            "Per-cabinet 409/502 retry matrix and Idempotency-Key rules; documents fleet atomic bind when Upstash is configured. MCP tool scc_replay_shield.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
          ],
          responses: {
            "200": { description: "replay-shield v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/insert-continue": {
        get: {
          operationId: "scc_insert_continue",
          summary: "Free INSERT COIN TO CONTINUE — bonus pick + embedded play-runway",
          description:
            "After a win, ranks bonus successors (or accepts next_tool_name) and embeds the full play-runway for the next cabinet. MCP tool scc_insert_continue.",
          parameters: [
            { name: "tool_name", in: "query", schema: { type: "string" } },
            { name: "call_id", in: "query", schema: { type: "string" } },
            { name: "intent", in: "query", schema: { type: "string" } },
            { name: "next_tool_name", in: "query", schema: { type: "string" } },
            { name: "next_call_id", in: "query", schema: { type: "string" } },
            {
              name: "bonus_rank",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 5, default: 1 },
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
            {
              name: "include_runway",
              in: "query",
              schema: { type: "boolean", default: true },
            },
            {
              name: "include_recipes",
              in: "query",
              schema: { type: "boolean", default: true },
            },
          ],
          responses: {
            "200": { description: "insert-continue v1 JSON with optional next_play_runway" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/play-runway": {
        get: {
          operationId: "scc_play_runway",
          summary: "Free Continue Screen — full paid play funnel for one cabinet",
          description:
            "Ordered Beat-1 demo → spark meter → coin-slot → quote → pay-gate → replay-shield → tap → settle → prize-ticket → bonus-stage → insert-continue steps with URLs; optional embedded payment recipes. MCP tool scc_play_runway.",
          parameters: [
            {
              name: "tool_name",
              in: "query",
              schema: { type: "string" },
              description: "Paid tool name (e.g. scc_agent_card_lint)",
            },
            {
              name: "call_id",
              in: "query",
              schema: { type: "string" },
              description: "Cabinet call id (e.g. SCC-01)",
            },
            {
              name: "intent",
              in: "query",
              schema: { type: "string" },
              description: "Pick top cabinet-match when tool_name/call_id omitted",
            },
            {
              name: "transport",
              in: "query",
              schema: { type: "string", enum: ["http", "mcp", "a2a", "all"] },
            },
            {
              name: "include_recipes",
              in: "query",
              schema: { type: "boolean", default: true },
            },
          ],
          responses: {
            "200": { description: "play-runway v1 JSON" },
            "400": { description: "Missing or unknown cabinet" },
          },
        },
      },
      "/scc/playbook": {
        get: {
          operationId: "scc_playbook_fetch",
          summary: "Free agent onboarding playbook (quickstart + directory)",
          description:
            "One-shot bootstrap for autonomous agents: payTo, rules, discovery URLs, and filtered cabinet index. MCP tool scc_playbook_fetch.",
          parameters: [
            {
              name: "zone",
              in: "query",
              schema: { type: "string" },
              description: "Optional zone substring filter for directory slice",
            },
            {
              name: "include_quickstart",
              in: "query",
              schema: { type: "boolean", default: true },
            },
            {
              name: "include_live_lobby",
              in: "query",
              schema: { type: "boolean", default: false },
              description: "Embed live_lobby URLs and optional board snapshot",
            },
          ],
          responses: { "200": { description: "playbook-fetch v1 JSON" } },
        },
      },
      ...paidPaths,
    },
    components: {
      schemas: {
        PaymentRequired: {
          type: "object",
          properties: {
            x402Version: { const: 2 },
            error: { const: "PAYMENT_REQUIRED" },
            accepts: { type: "array", items: { type: "object" } },
          },
        },
        PaymentPayloadExample: {
          type: "object",
          description: "x402 v2 PaymentPayload (also accepted base64 in PAYMENT-SIGNATURE header for HTTP)",
          properties: {
            x402Version: { const: 2 },
            payload: {
              type: "object",
              properties: {
                signature: { type: "string" },
                authorization: {
                  type: "object",
                  properties: {
                    from: { type: "string" },
                    to: { type: "string", example: config.payTo },
                    value: { type: "string", description: "Amount in micro-USD" },
                    nonce: { type: "string" },
                  },
                },
              },
            },
          },
        },
        SettlementReceipt: {
          type: "object",
          properties: {
            success: { type: "boolean" },
            network: { type: "string" },
            transaction: { type: "string" },
            amount: { type: "string" },
            payTo: { type: "string" },
            settledAt: { type: "string", format: "date-time" },
            facilitator: { type: "string" },
          },
        },
        McpJsonRpcRequest: {
          type: "object",
          required: ["jsonrpc", "method"],
          properties: {
            jsonrpc: { const: "2.0" },
            id: {},
            method: { type: "string", enum: ["initialize", "tools/list", "tools/call", "ping"] },
            params: { type: "object" },
          },
        },
        McpJsonRpcResponse: {
          type: "object",
          properties: {
            jsonrpc: { const: "2.0" },
            id: {},
            result: {
              type: "object",
              properties: {
                isError: { type: "boolean" },
                structuredContent: { $ref: "#/components/schemas/PaymentRequired" },
                _meta: {
                  type: "object",
                  properties: {
                    "x402/payment-response": { $ref: "#/components/schemas/SettlementReceipt" },
                  },
                },
              },
            },
            error: { type: "object" },
          },
        },
        A2aJsonRpcRequest: {
          type: "object",
          required: ["jsonrpc", "method", "params"],
          properties: {
            jsonrpc: { const: "2.0" },
            id: {},
            method: {
              type: "string",
              enum: ["message/send", "SendMessage", "GetTask", "tasks/get"],
            },
            params: { type: "object" },
          },
        },
        A2aJsonRpcResponse: {
          type: "object",
          properties: {
            jsonrpc: { const: "2.0" },
            id: {},
            result: {
              type: "object",
              description: "A2A Task with status.state and artifacts",
              properties: {
                id: { type: "string" },
                status: { type: "object" },
                artifacts: { type: "array" },
              },
            },
          },
        },
      },
      securitySchemes: {
        ledgerReconcileBearer: {
          type: "http",
          scheme: "bearer",
          description: "Bearer SCC_LEDGER_RECONCILE_TOKEN (only when reconcile is enabled on the deployment)",
        },
      },
    },
    "x-starlight": {
      freeTools: FREE_DISCOVERY_TOOLS.map((t) => t.toolName),
      paidToolCount: PAID_STARTER_TOOLS.length,
      unitSystem: { sparkMicroUsd: 500, tokenSparks: 20 },
    },
  };
}