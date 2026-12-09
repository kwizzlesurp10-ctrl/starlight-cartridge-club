import { FREE_DISCOVERY_TOOLS, PAID_STARTER_TOOLS } from "./catalog.ts";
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
    paidPaths[t.samplePath] = {
      get: {
        operationId: `sample_${t.toolName}`,
        summary: `Beat-1 free demo — ${t.displayName}`,
        responses: {
          "200": {
            description: "Sandbox output (no payment)",
            content: { "application/json": { schema: t.outputSchema } },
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
        get: { summary: "MCP Streamable HTTP server card" },
        post: { summary: "MCP JSON-RPC (+ @x402/mcp on tools/call)" },
      },
      "/a2a": {
        get: { summary: "A2A Agent Card" },
        post: { summary: "A2A JSON-RPC (message/send + x402)" },
      },
      "/scc/directory": {
        get: {
          operationId: "scc_clubhouse_directory",
          summary: "Free clubhouse directory",
          responses: { "200": { description: "All cabinets with quotes" } },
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
      },
    },
    "x-starlight": {
      freeTools: FREE_DISCOVERY_TOOLS.map((t) => t.toolName),
      paidToolCount: PAID_STARTER_TOOLS.length,
      unitSystem: { sparkMicroUsd: 500, tokenSparks: 20 },
    },
  };
}