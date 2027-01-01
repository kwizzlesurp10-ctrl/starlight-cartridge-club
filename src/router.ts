import type { IncomingMessage, ServerResponse } from "node:http";
import { handleA2aRpc, buildAgentCard } from "./a2a.ts";
import {
  ALL_TOOLS,
  PAID_STARTER_TOOLS,
  TOOL_BY_NAME,
  TOOL_BY_SLUG,
} from "./catalog.ts";
import {
  CANONICAL_BRANDING,
  getConfig,
  isRetiredPayTo,
  type RuntimeConfig,
} from "./config.ts";
import { getPersistedKey, room402KeysSource } from "./keystore.ts";
import { renderLandingHtml } from "./landing.ts";
import { buildAgentQuickstart } from "./agent-quickstart.ts";
import { parsePlayerOnePick } from "./player-one.ts";
import { parsePlayerTwoPick } from "./player-two.ts";
import { buildMcpServerCard, handleMcpRpc } from "./mcp.ts";
import { buildOpenApiDocument } from "./openapi.ts";
import { checkPaidRouteRateLimit, rateLimitBackend } from "./ratelimit.ts";
import { reconcileLedgerOutput } from "./ledger-reconcile.ts";
import { logObservability } from "./observability.ts";
import {
  LOBBY_POLL_INTERVAL_SECONDS,
  LOBBY_STREAM_INTERVAL_MS,
  LOBBY_STREAM_MAX_MS,
} from "./lobby-board.ts";
import { getSettlementFeed } from "./settlement-feed.ts";
import { canonicalJson, sha256Hex } from "./tools/canonical.ts";
import {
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
  executePlaybookFetch,
  executeScoreChalk,
  executeTool,
  validateToolInput,
} from "./tools/index.ts";
import {
  buildPaymentRequired,
  buildWellKnownX402,
  cacheSettledOutput,
  decodePaymentHeader,
  encodeBase64Json,
  getIdempotencyBindBackend,
  getReplayLedgerBackend,
  verifyAndSettlePayment,
} from "./x402.ts";

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Accept, Authorization, PAYMENT-SIGNATURE, X-PAYMENT, Idempotency-Key, Mcp-Session-Id",
  );
  res.setHeader(
    "Access-Control-Expose-Headers",
    "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-Payment-Idempotent-Replay",
  );
}

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  extraHeaders?: Record<string, string>,
): void {
  setCorsHeaders(res);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  if (extraHeaders) {
    for (const [k, v] of Object.entries(extraHeaders)) {
      res.setHeader(k, v);
    }
  }
  res.end(body === null ? "" : JSON.stringify(body));
}

function sendText(
  res: ServerResponse,
  status: number,
  body: string,
  contentType = "text/plain; charset=utf-8",
): void {
  setCorsHeaders(res);
  res.statusCode = status;
  res.setHeader("Content-Type", contentType);
  res.end(body);
}

async function readJsonBody(req: IncomingMessage): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  // Support pre-parsed req.body on Vercel / Express-like runtimes if present
  const preParsed = (req as IncomingMessage & { body?: unknown }).body;
  if (preParsed !== undefined && preParsed !== null) {
    if (typeof preParsed === "string") {
      if (!preParsed.trim()) return { ok: true, data: {} };
      try {
        return { ok: true, data: JSON.parse(preParsed) };
      } catch {
        return { ok: false, error: "Malformed JSON body." };
      }
    }
    return { ok: true, data: preParsed };
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const MAX_BYTES = 1_048_576; // 1 MiB safety limit
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BYTES) {
        resolve({ ok: false, error: "Request body exceeds 1 MiB limit." });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, error: "Malformed JSON body." });
      }
    });
    req.on("error", () => {
      resolve({ ok: false, error: "Error reading request stream." });
    });
  });
}

function getRequestOrigin(req: IncomingMessage): string | undefined {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!host || typeof host !== "string") return undefined;
  const protoHeader = req.headers["x-forwarded-proto"];
  const proto =
    typeof protoHeader === "string"
      ? protoHeader.split(",")[0].trim()
      : host.startsWith("localhost") || host.startsWith("127.0.0.1")
        ? "http"
        : "https";
  return `${proto}://${host}`;
}

function getHeader(req: IncomingMessage, name: string): string | undefined {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return typeof val === "string" ? val : undefined;
}

function getClientIp(req: IncomingMessage): string {
  const trustProxy =
    process.env.SCC_TRUST_PROXY === "true" || Boolean(process.env.VERCEL);
  if (trustProxy) {
    const forwarded = getHeader(req, "x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }
  const socket = req.socket as { remoteAddress?: string };
  return socket.remoteAddress || "unknown";
}

function buildServerJson(config: RuntimeConfig): Record<string, unknown> {
  return {
    $schema: "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    name: "io.github.kwizzlesurp10-ctrl/starlight-cartridge-club",
    description:
      "Starlight Cartridge Club x402 MCP on Base USDC: 10 A2A safety, lint, DAG, quorum & DSSE tools.",
    version: config.version,
    repository: {
      url: "https://github.com/kwizzlesurp10-ctrl/starlight-cartridge-club",
      source: "github",
    },
    remotes: [
      {
        type: "streamable-http",
        url: `${config.publicBaseUrl}/mcp`,
      },
    ],
  };
}

export async function handleRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const method = (req.method || "GET").toUpperCase();
  const origin = getRequestOrigin(req);
  const config = getConfig(origin);
  const url = new URL(req.url || "/", config.publicBaseUrl);
  const rewrittenPath = url.searchParams.get("__scc_path");
  if (rewrittenPath !== null) {
    url.searchParams.delete("__scc_path");
  }
  const pathname = rewrittenPath
    ? rewrittenPath.startsWith("/")
      ? rewrittenPath
      : `/${rewrittenPath}`
    : url.pathname;

  if (method === "OPTIONS") {
    setCorsHeaders(res);
    res.statusCode = 204;
    res.end();
    return;
  }

  // 1. Landing Page (HTML for browsers, JSON for API clients)
  if (pathname === "/" && method === "GET") {
    const accept = getHeader(req, "accept") || "";
    if (accept.includes("application/json") && !accept.includes("text/html")) {
      sendJson(res, 200, {
        service: config.serviceName,
        slug: config.slug,
        version: config.version,
        author: CANONICAL_BRANDING.author,
        organization: CANONICAL_BRANDING.organization,
        endpoints: {
          health: `${config.publicBaseUrl}/health`,
          x402: `${config.publicBaseUrl}/.well-known/x402`,
          agentCard: `${config.publicBaseUrl}/.well-known/agent-card.json`,
          mcp: `${config.publicBaseUrl}/mcp`,
          a2a: `${config.publicBaseUrl}/a2a`,
          serverJson: `${config.publicBaseUrl}/server.json`,
          jwks: `${config.publicBaseUrl}/.well-known/jwks.json`,
        },
        paidTools: PAID_STARTER_TOOLS.length,
        totalTools: ALL_TOOLS.length,
      });
      return;
    }
    sendText(res, 200, renderLandingHtml(config), "text/html; charset=utf-8");
    return;
  }

  // 2. Health endpoint
  if ((pathname === "/health" || pathname === "/api/health") && method === "GET") {
    const edKey = getPersistedKey("ed25519");
    const p256Key = getPersistedKey("ecdsa_p256");
    const edSource = room402KeysSource(edKey);
    const p256Source = room402KeysSource(p256Key);
    sendJson(res, 200, {
      status: "ok",
      ok: true,
      service: config.serviceName,
      slug: config.slug,
      version: config.version,
      network: config.network,
      asset: config.asset,
      pay_to_configured: Boolean(config.payTo),
      pay_to: config.payTo,
      wallet_configured: false,
      facilitator_kind: config.facilitatorKind,
      facilitator_url: config.facilitatorUrl,
      demo_mode: config.demoMode,
      replay_ledger: getReplayLedgerBackend(),
      idempotency_bind: getIdempotencyBindBackend(),
      tools_count: ALL_TOOLS.length,
      paid_tools_count: PAID_STARTER_TOOLS.length,
      room402_ed25519_key_id: edKey.keyId,
      room402_p256_key_id: p256Key.keyId,
      room402_keystore_source: edKey.source,
      room402_keys_source: edSource,
      room402_ed25519_keys_source: edSource,
      room402_p256_keys_source: p256Source,
      room402_keys_production_ready: edSource === "env" && p256Source === "env",
      upstash_replay_configured: Boolean(
        process.env.SCC_UPSTASH_REDIS_REST_URL?.trim() &&
          process.env.SCC_UPSTASH_REDIS_REST_TOKEN?.trim(),
      ),
      rate_limit_backend: rateLimitBackend(),
      post_settle_recovery:
        "Retry paid POST with the same Idempotency-Key after 502 ledger errors (do not re-sign).",
      ledger_reconcile_enabled: Boolean(config.ledgerReconcileToken),
      ledger_reconcile_path: config.ledgerReconcileToken
        ? `${config.publicBaseUrl}/scc/ledger-reconcile`
        : undefined,
    });
    return;
  }

  // 3. Official MCP Registry server.json
  if (pathname === "/server.json" && method === "GET") {
    sendJson(res, 200, buildServerJson(config));
    return;
  }

  // 4. Discovery & Trust Surfaces
  if (pathname === "/.well-known/x402" && method === "GET") {
    sendJson(res, 200, buildWellKnownX402(config));
    return;
  }

  if (pathname === "/.well-known/openapi.json" && method === "GET") {
    sendJson(res, 200, buildOpenApiDocument(config));
    return;
  }

  if (pathname === "/.well-known/agent-quickstart.json" && method === "GET") {
    sendJson(res, 200, buildAgentQuickstart(config));
    return;
  }

  if (
    (pathname === "/.well-known/agent-card.json" || pathname === "/.well-known/agent.json") &&
    method === "GET"
  ) {
    sendJson(res, 200, buildAgentCard(config));
    return;
  }

  if (pathname === "/.well-known/x402-trust.txt" && method === "GET") {
    sendText(res, 200, `${config.x402TrustVerification}\n`);
    return;
  }

  if (pathname === "/robots.txt" && method === "GET") {
    sendText(
      res,
      200,
      `User-agent: *\nAllow: /\nSitemap: ${config.publicBaseUrl}/sitemap.xml\n# x402 Discovery: ${config.publicBaseUrl}/.well-known/x402\n# A2A AgentCard: ${config.publicBaseUrl}/.well-known/agent-card.json\n# MCP Server Card: ${config.publicBaseUrl}/mcp\n`,
    );
    return;
  }

  if (pathname === "/sitemap.xml" && method === "GET") {
    const staticUrls = [
      "/",
      "/health",
      "/mcp",
      "/a2a",
      "/server.json",
      "/.well-known/x402",
      "/.well-known/agent-card.json",
      "/.well-known/jwks.json",
      "/.well-known/x402-trust.txt",
      "/.well-known/openapi.json",
      "/.well-known/agent-quickstart.json",
      "/scc/directory",
      "/scc/playbook",
      "/scc/spark-meter",
      "/scc/cabinet-match",
      "/scc/coin-slot",
      "/scc/play-runway",
      "/scc/quote-lane",
      "/scc/pay-gate",
      "/scc/tap-play",
      "/scc/prize-ticket",
      "/scc/bonus-stage",
      "/scc/insert-continue",
      "/scc/replay-shield",
      "/scc/score-chalk",
      "/scc/combo-flame",
      "/scc/credits-blitz",
      "/scc/marquee-march",
      "/scc/victory-lap",
      "/scc/attract-mode",
      "/scc/player-one",
      "/scc/player-two",
      "/scc/tag-team",
      "/scc/team-clear",
      "/scc/split-quarter",
      "/scc/sync-coin",
      "/scc/dual-prize",
      "/scc/twin-encore",
      "/scc/all-nighter",
      "/scc/high-score-board",
    ];
    const toolUrls = PAID_STARTER_TOOLS.flatMap((t) => [
      t.httpPath,
      t.samplePath,
    ]);
    const allPaths = [...staticUrls, ...toolUrls];
    const urls = allPaths
      .map(
        (p) =>
          `  <url><loc>${config.publicBaseUrl}${p}</loc><changefreq>weekly</changefreq></url>`,
      )
      .join("\n");
    sendText(
      res,
      200,
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      "application/xml; charset=utf-8",
    );
    return;
  }

  if (pathname === "/.well-known/sealkeeper-claim.txt" && method === "GET") {
    if (!config.sealkeeperClaimToken) {
      sendText(res, 404, "SealKeeper claim token not yet configured.\n");
      return;
    }
    sendText(res, 200, `${config.sealkeeperClaimToken}\n`);
    return;
  }

  if (pathname === "/.well-known/jwks.json" && method === "GET") {
    const ed = getPersistedKey("ed25519");
    const p256 = getPersistedKey("ecdsa_p256");
    sendJson(res, 200, {
      issuer: config.publicBaseUrl,
      keys: [
        {
          keyId: ed.keyId,
          algorithm: "ed25519",
          use: "sig",
          publicKeyPem: ed.publicKeyPem,
        },
        {
          keyId: p256.keyId,
          algorithm: "ecdsa_p256",
          use: "sig",
          publicKeyPem: p256.publicKeyPem,
        },
      ],
    });
    return;
  }

  // 5. Streamable HTTP MCP (/mcp and /mcp/)
  if (pathname === "/mcp" || pathname === "/mcp/") {
    if (method === "GET") {
      const accept = getHeader(req, "accept") || "";
      if (accept.includes("text/event-stream") && !accept.includes("application/json")) {
        sendJson(
          res,
          405,
          { error: "SSE streaming not enabled on stateless serverless transport; use POST /mcp." },
          { Allow: "GET, POST" },
        );
        return;
      }
      sendJson(res, 200, buildMcpServerCard(config));
      return;
    }
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: parsed.error },
        });
        return;
      }
      const rpc = await handleMcpRpc(parsed.data, config);
      sendJson(res, rpc.status, rpc.payload);
      return;
    }
    sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: "GET, POST" });
    return;
  }

  // 6. A2A JSON-RPC (/a2a)
  if (pathname === "/a2a" || pathname === "/a2a/") {
    if (method === "GET") {
      sendJson(res, 200, buildAgentCard(config));
      return;
    }
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: parsed.error },
        });
        return;
      }
      const rpc = await handleA2aRpc(parsed.data, config);
      sendJson(res, rpc.status, rpc.payload);
      return;
    }
    sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: "GET, POST" });
    return;
  }

  // 7. Free Discovery & Attract Mode Routes (/scc/directory, /scc/demo, /scc/<slug>/sample)
  if (pathname === "/scc/high-score-board/stream" && method === "GET") {
    const accept = getHeader(req, "accept") || "";
    if (!accept.includes("text/event-stream")) {
      sendJson(
        res,
        406,
        {
          error: "NOT_ACCEPTABLE",
          message: "Use Accept: text/event-stream for the live score board feed.",
          jsonPollUrl: `${config.publicBaseUrl}/scc/high-score-board`,
        },
        { Allow: "GET" },
      );
      return;
    }
    setCorsHeaders(res);
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");

    const streamIntervalMs = LOBBY_STREAM_INTERVAL_MS;
    const maxStreamMs = LOBBY_STREAM_MAX_MS;

    const pushBoard = async (): Promise<void> => {
      const feed = await getSettlementFeed(12);
      const payload = JSON.stringify({
        title: "Recent settlements (privacy-safe sample)",
        streamIntervalSeconds: streamIntervalMs / 1000,
        reconnectHintSeconds: maxStreamMs / 1000,
        ...feed,
      });
      res.write(`event: board\ndata: ${payload}\n\n`);
    };

    await pushBoard();
    const timer = setInterval(() => {
      void pushBoard().catch(() => undefined);
    }, streamIntervalMs);
    const endTimer = setTimeout(() => {
      clearInterval(timer);
      res.end();
    }, maxStreamMs);
    res.on("close", () => {
      clearInterval(timer);
      clearTimeout(endTimer);
    });
    return;
  }

  if (pathname === "/scc/high-score-board" && method === "GET") {
    const feed = await getSettlementFeed(12);
    sendJson(res, 200, {
      title: "Recent settlements (privacy-safe sample)",
      disclaimer:
        "No wallet addresses or transaction hashes. Sample from this instance / optional Upstash feed.",
      pollIntervalSeconds: LOBBY_POLL_INTERVAL_SECONDS,
      streamUrl: `${config.publicBaseUrl}/scc/high-score-board/stream`,
      ...feed,
    });
    return;
  }

  if (pathname === "/scc/ledger-reconcile" && method === "POST") {
    if (!config.ledgerReconcileToken) {
      sendJson(res, 404, {
        error: "NOT_FOUND",
        message: "Ledger reconcile is not enabled on this deployment.",
      });
      return;
    }
    const auth = getHeader(req, "authorization");
    const expected = `Bearer ${config.ledgerReconcileToken}`;
    if (auth !== expected) {
      sendJson(res, 401, {
        error: "UNAUTHORIZED",
        message: "Bearer SCC_LEDGER_RECONCILE_TOKEN required.",
      });
      return;
    }
    const parsed = await readJsonBody(req);
    if (!parsed.ok) {
      sendJson(res, 400, { error: "INVALID_JSON", message: parsed.error });
      return;
    }
    const body = parsed.data as Record<string, unknown>;
    const result = await reconcileLedgerOutput({
      fingerprint: String(body.fingerprint ?? ""),
      requestDigest: String(body.requestDigest ?? ""),
      output: body.output as Record<string, unknown>,
    });
    if (!result.ok) {
      sendJson(res, result.httpStatus, {
        error: result.code,
        message: result.message,
      });
      return;
    }
    logObservability({
      event: "ledger_reconcile_success",
      fingerprintPrefix: result.fingerprint.slice(0, 12),
    });
    sendJson(res, 200, {
      ok: true,
      fingerprint: result.fingerprint,
      message: "Ledger output attached — idempotent retries may now return cached output.",
    });
    return;
  }

  if (pathname === "/scc/directory" && (method === "GET" || method === "POST")) {
    const dirSpec = TOOL_BY_NAME.get("scc_clubhouse_directory")!;
    const out = executeTool(dirSpec, {
      zone_filter: url.searchParams.get("zone") || undefined,
      affinity_filter: url.searchParams.get("affinity") || undefined,
    });
    sendJson(res, 200, out);
    return;
  }

  if (pathname === "/scc/spark-meter" && (method === "GET" || method === "POST")) {
    const meterSpec = TOOL_BY_NAME.get("scc_spark_meter")!;
    const out = executeTool(meterSpec, {}, config);
    sendJson(res, 200, out);
    return;
  }

  if (pathname === "/scc/cabinet-match" && (method === "GET" || method === "POST")) {
    const matchSpec = TOOL_BY_NAME.get("scc_cabinet_match")!;
    const tagParam = url.searchParams.get("tags");
    const tags = tagParam
      ? tagParam
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
      : undefined;
    const maxRaw = url.searchParams.get("max_results");
    const maxParsed = maxRaw ? Number.parseInt(maxRaw, 10) : undefined;
    const out = executeTool(
      matchSpec,
      {
        intent: url.searchParams.get("intent") || undefined,
        tags,
        max_results: Number.isFinite(maxParsed) ? maxParsed : undefined,
      },
      config,
    );
    sendJson(res, 200, out);
    return;
  }

  if (pathname === "/scc/coin-slot" && (method === "GET" || method === "POST")) {
    const slotSpec = TOOL_BY_NAME.get("scc_coin_slot")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    try {
      const out = executeTool(
        slotSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          transport,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "COIN_SLOT_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid coin-slot request.",
      });
    }
    return;
  }

  if (pathname === "/scc/play-runway" && (method === "GET" || method === "POST")) {
    const runwaySpec = TOOL_BY_NAME.get("scc_play_runway")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    const includeRecipesParam = url.searchParams.get("include_recipes");
    try {
      const out = executeTool(
        runwaySpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          transport,
          include_recipes:
            includeRecipesParam === "0" || includeRecipesParam === "false" ? false : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "PLAY_RUNWAY_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid play-runway request.",
      });
    }
    return;
  }

  if (pathname === "/scc/quote-lane" && (method === "GET" || method === "POST")) {
    const laneSpec = TOOL_BY_NAME.get("scc_quote_lane")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    try {
      const out = executeTool(
        laneSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          transport,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "QUOTE_LANE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid quote-lane request.",
      });
    }
    return;
  }

  if (pathname === "/scc/pay-gate" && (method === "GET" || method === "POST")) {
    const gateSpec = TOOL_BY_NAME.get("scc_pay_gate")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" || transportParam === "mcp" || transportParam === "a2a"
        ? transportParam
        : undefined;
    let bodyData: Record<string, unknown> = {};
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          error: "PAY_GATE_BAD_REQUEST",
          message: parsed.error,
        });
        return;
      }
      if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
        bodyData = parsed.data as Record<string, unknown>;
      }
    }
    try {
      const out = executeTool(
        gateSpec,
        {
          tool_name:
            (typeof bodyData.tool_name === "string" ? bodyData.tool_name : undefined) ||
            url.searchParams.get("tool_name") ||
            undefined,
          call_id:
            (typeof bodyData.call_id === "string" ? bodyData.call_id : undefined) ||
            url.searchParams.get("call_id") ||
            undefined,
          transport:
            bodyData.transport === "http" ||
            bodyData.transport === "mcp" ||
            bodyData.transport === "a2a"
              ? bodyData.transport
              : transport,
          payment_payload: bodyData.payment_payload,
          payment_base64:
            (typeof bodyData.payment_base64 === "string" ? bodyData.payment_base64 : undefined) ||
            url.searchParams.get("payment_base64") ||
            undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "PAY_GATE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pay-gate request.",
      });
    }
    return;
  }

  if (pathname === "/scc/tap-play" && (method === "GET" || method === "POST")) {
    const tapSpec = TOOL_BY_NAME.get("scc_tap_play")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    const includeRecipesParam = url.searchParams.get("include_recipes");
    try {
      const out = executeTool(
        tapSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          transport,
          include_recipes:
            includeRecipesParam === "0" || includeRecipesParam === "false" ? false : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "TAP_PLAY_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid tap-play request.",
      });
    }
    return;
  }

  if (pathname === "/scc/prize-ticket" && (method === "GET" || method === "POST")) {
    const prizeSpec = TOOL_BY_NAME.get("scc_prize_ticket")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    let bodyData: Record<string, unknown> = {};
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          error: "PRIZE_TICKET_BAD_REQUEST",
          message: parsed.error,
        });
        return;
      }
      if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
        bodyData = parsed.data as Record<string, unknown>;
      }
    }
    try {
      const out = executeTool(
        prizeSpec,
        {
          tool_name:
            (typeof bodyData.tool_name === "string" ? bodyData.tool_name : undefined) ||
            url.searchParams.get("tool_name") ||
            undefined,
          call_id:
            (typeof bodyData.call_id === "string" ? bodyData.call_id : undefined) ||
            url.searchParams.get("call_id") ||
            undefined,
          transport:
            bodyData.transport === "http" ||
            bodyData.transport === "mcp" ||
            bodyData.transport === "a2a" ||
            bodyData.transport === "all"
              ? bodyData.transport
              : transport,
          payment_response: bodyData.payment_response,
          payment_response_base64:
            (typeof bodyData.payment_response_base64 === "string"
              ? bodyData.payment_response_base64
              : undefined) ||
            url.searchParams.get("payment_response_base64") ||
            undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "PRIZE_TICKET_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid prize-ticket request.",
      });
    }
    return;
  }

  if (pathname === "/scc/bonus-stage" && (method === "GET" || method === "POST")) {
    const bonusSpec = TOOL_BY_NAME.get("scc_bonus_stage")!;
    const maxParam = url.searchParams.get("max_results");
    const maxParsed = maxParam ? Number.parseInt(maxParam, 10) : undefined;
    try {
      const out = executeTool(
        bonusSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          max_results:
            maxParsed !== undefined && Number.isFinite(maxParsed) ? maxParsed : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "BONUS_STAGE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid bonus-stage request.",
      });
    }
    return;
  }

  if (pathname === "/scc/replay-shield" && (method === "GET" || method === "POST")) {
    const shieldSpec = TOOL_BY_NAME.get("scc_replay_shield")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    try {
      const out = executeTool(
        shieldSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          transport,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "REPLAY_SHIELD_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid replay-shield request.",
      });
    }
    return;
  }

  if (pathname === "/scc/score-chalk" && (method === "GET" || method === "POST")) {
    const chalkSpec = TOOL_BY_NAME.get("scc_score_chalk")!;
    const snapParam = url.searchParams.get("include_snapshot");
    try {
      const out = await executeScoreChalk(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          include_snapshot: snapParam === "1" || snapParam === "true" ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "SCORE_CHALK_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid score-chalk request.",
      });
    }
    return;
  }

  if (pathname === "/scc/combo-flame" && (method === "GET" || method === "POST")) {
    const hotParam = url.searchParams.get("include_hot_snapshot");
    const bonusRankParam = url.searchParams.get("bonus_rank");
    const bonusRankParsed =
      bonusRankParam !== null ? Number.parseInt(bonusRankParam, 10) : undefined;
    try {
      const out = await executeComboFlame(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          include_hot_snapshot: hotParam === "1" || hotParam === "true" ? true : undefined,
          bonus_rank: Number.isFinite(bonusRankParsed) ? bonusRankParsed : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "COMBO_FLAME_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid combo-flame request.",
      });
    }
    return;
  }

  if (pathname === "/scc/credits-blitz" && (method === "GET" || method === "POST")) {
    const runwaysParam = url.searchParams.get("include_runways");
    const hotParam = url.searchParams.get("prefer_hot");
    const depthParam = url.searchParams.get("queue_depth");
    const depthParsed = depthParam !== null ? Number.parseInt(depthParam, 10) : undefined;
    try {
      const out = executeCreditsBlitz(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          queue_depth: Number.isFinite(depthParsed) ? depthParsed : undefined,
          budget_micro_usd: url.searchParams.get("budget_micro_usd") || undefined,
          prefer_hot:
            hotParam === "0" || hotParam === "false" ? false : hotParam === null ? undefined : true,
          include_runways: runwaysParam === "1" || runwaysParam === "true" ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "CREDITS_BLITZ_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid credits-blitz request.",
      });
    }
    return;
  }

  if (pathname === "/scc/marquee-march" && (method === "GET" || method === "POST")) {
    const hotParam = url.searchParams.get("prefer_hot");
    const blitzParam = url.searchParams.get("include_blitz");
    const depthParam = url.searchParams.get("queue_depth");
    const depthParsed = depthParam !== null ? Number.parseInt(depthParam, 10) : undefined;
    try {
      const out = await executeMarqueeMarch(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          queue_depth: Number.isFinite(depthParsed) ? depthParsed : undefined,
          budget_micro_usd: url.searchParams.get("budget_micro_usd") || undefined,
          prefer_hot:
            hotParam === "0" || hotParam === "false" ? false : hotParam === null ? undefined : true,
          include_blitz: blitzParam === "1" || blitzParam === "true" ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "MARQUEE_MARCH_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid marquee-march request.",
      });
    }
    return;
  }

  if (pathname === "/scc/victory-lap" && (method === "GET" || method === "POST")) {
    const marchParam = url.searchParams.get("include_march");
    const hotParam = url.searchParams.get("prefer_hot");
    const depthParam = url.searchParams.get("queue_depth");
    const depthParsed = depthParam !== null ? Number.parseInt(depthParam, 10) : undefined;
    try {
      const out = await executeVictoryLap(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          queue_depth: Number.isFinite(depthParsed) ? depthParsed : undefined,
          budget_micro_usd: url.searchParams.get("budget_micro_usd") || undefined,
          prefer_hot:
            hotParam === "0" || hotParam === "false" ? false : hotParam === null ? undefined : true,
          include_march: marchParam === "1" || marchParam === "true" ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "VICTORY_LAP_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid victory-lap request.",
      });
    }
    return;
  }

  if (pathname === "/scc/attract-mode" && (method === "GET" || method === "POST")) {
    const lapParam = url.searchParams.get("include_lap");
    const marchParam = url.searchParams.get("include_march");
    const hotParam = url.searchParams.get("prefer_hot");
    const depthParam = url.searchParams.get("queue_depth");
    const depthParsed = depthParam !== null ? Number.parseInt(depthParam, 10) : undefined;
    try {
      const out = await executeAttractMode(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          queue_depth: Number.isFinite(depthParsed) ? depthParsed : undefined,
          budget_micro_usd: url.searchParams.get("budget_micro_usd") || undefined,
          prefer_hot:
            hotParam === "0" || hotParam === "false" ? false : hotParam === null ? undefined : true,
          include_march: marchParam === "1" || marchParam === "true" ? true : undefined,
          include_lap: lapParam === "1" || lapParam === "true" ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "ATTRACT_MODE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid attract-mode request.",
      });
    }
    return;
  }

  if (pathname === "/scc/player-one" && (method === "GET" || method === "POST")) {
    const pickParam = url.searchParams.get("pick");
    let pick: ReturnType<typeof parsePlayerOnePick>;
    try {
      pick = pickParam === null ? undefined : parsePlayerOnePick(pickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: "PLAYER_ONE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    try {
      const out = await executePlayerOne(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          pick,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "PLAYER_ONE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid player-one request.",
      });
    }
    return;
  }

  if (pathname === "/scc/player-two" && (method === "GET" || method === "POST")) {
    const pickParam = url.searchParams.get("pick");
    let pick: ReturnType<typeof parsePlayerTwoPick>;
    try {
      pick = pickParam === null ? undefined : parsePlayerTwoPick(pickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: "PLAYER_TWO_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    const includeP1 =
      url.searchParams.get("include_player_one") === "1" ||
      url.searchParams.get("include_player_one") === "true";
    try {
      const out = await executePlayerTwo(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          next_tool_name: url.searchParams.get("next_tool_name") || undefined,
          next_call_id: url.searchParams.get("next_call_id") || undefined,
          pick,
          include_player_one: includeP1 ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "PLAYER_TWO_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid player-two request.",
      });
    }
    return;
  }

  if (pathname === "/scc/tag-team" && (method === "GET" || method === "POST")) {
    const p1PickParam = url.searchParams.get("p1_pick");
    const p2PickParam = url.searchParams.get("p2_pick");
    let p1_pick: ReturnType<typeof parsePlayerOnePick>;
    let p2_pick: ReturnType<typeof parsePlayerTwoPick>;
    try {
      p1_pick = p1PickParam === null ? undefined : parsePlayerOnePick(p1PickParam);
      p2_pick = p2PickParam === null ? undefined : parsePlayerTwoPick(p2PickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: "TAG_TEAM_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    const includeP1 =
      url.searchParams.get("include_player_one") === "1" ||
      url.searchParams.get("include_player_one") === "true";
    const includeP2 =
      url.searchParams.get("include_player_two") === "1" ||
      url.searchParams.get("include_player_two") === "true";
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" || transportParam === "mcp" || transportParam === "a2a"
        ? transportParam
        : undefined;
    try {
      const out = await executeTagTeam(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          p1_pick,
          next_tool_name: url.searchParams.get("next_tool_name") || undefined,
          next_call_id: url.searchParams.get("next_call_id") || undefined,
          p2_pick,
          include_player_one: includeP1 ? true : undefined,
          include_player_two: includeP2 ? true : undefined,
          transport,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "TAG_TEAM_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid tag-team request.",
      });
    }
    return;
  }

  if (pathname === "/scc/team-clear" && (method === "GET" || method === "POST")) {
    const p1PickParam = url.searchParams.get("p1_pick");
    const p2PickParam = url.searchParams.get("p2_pick");
    let p1_pick: ReturnType<typeof parsePlayerOnePick>;
    let p2_pick: ReturnType<typeof parsePlayerTwoPick>;
    try {
      p1_pick = p1PickParam === null ? undefined : parsePlayerOnePick(p1PickParam);
      p2_pick = p2PickParam === null ? undefined : parsePlayerTwoPick(p2PickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: "TEAM_CLEAR_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    const includeP1 =
      url.searchParams.get("include_player_one") === "1" ||
      url.searchParams.get("include_player_one") === "true";
    const includeP2 =
      url.searchParams.get("include_player_two") === "1" ||
      url.searchParams.get("include_player_two") === "true";
    const includeTagTeam =
      url.searchParams.get("include_tag_team") === "1" ||
      url.searchParams.get("include_tag_team") === "true";
    try {
      const out = await executeTeamClear(
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          p1_pick,
          next_tool_name: url.searchParams.get("next_tool_name") || undefined,
          next_call_id: url.searchParams.get("next_call_id") || undefined,
          p2_pick,
          include_player_one: includeP1 ? true : undefined,
          include_player_two: includeP2 ? true : undefined,
          include_tag_team: includeTagTeam ? true : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "TEAM_CLEAR_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid team-clear request.",
      });
    }
    return;
  }

  if (pathname === "/scc/split-quarter" && (method === "GET" || method === "POST")) {
    let bodyData: Record<string, unknown> = {};
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          error: "SPLIT_QUARTER_BAD_REQUEST",
          message: parsed.error,
        });
        return;
      }
      if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
        bodyData = parsed.data as Record<string, unknown>;
      }
    }
    const pickFromBodyOrQuery = (key: "p1_pick" | "p2_pick"): string | null => {
      const fromBody = bodyData[key];
      if (typeof fromBody === "string" && fromBody.trim()) return fromBody.trim();
      return url.searchParams.get(key);
    };
    const p1PickParam = pickFromBodyOrQuery("p1_pick");
    const p2PickParam = pickFromBodyOrQuery("p2_pick");
    let p1_pick: ReturnType<typeof parsePlayerOnePick>;
    let p2_pick: ReturnType<typeof parsePlayerTwoPick>;
    try {
      p1_pick = p1PickParam === null ? undefined : parsePlayerOnePick(p1PickParam);
      p2_pick = p2PickParam === null ? undefined : parsePlayerTwoPick(p2PickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: "SPLIT_QUARTER_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" || transportParam === "mcp" || transportParam === "a2a"
        ? transportParam
        : undefined;
    try {
      const out = await executeSplitQuarter(
        {
          tool_name:
            (typeof bodyData.tool_name === "string" ? bodyData.tool_name : undefined) ||
            url.searchParams.get("tool_name") ||
            undefined,
          call_id:
            (typeof bodyData.call_id === "string" ? bodyData.call_id : undefined) ||
            url.searchParams.get("call_id") ||
            undefined,
          intent:
            (typeof bodyData.intent === "string" ? bodyData.intent : undefined) ||
            url.searchParams.get("intent") ||
            undefined,
          p1_pick,
          next_tool_name:
            (typeof bodyData.next_tool_name === "string"
              ? bodyData.next_tool_name
              : undefined) ||
            url.searchParams.get("next_tool_name") ||
            undefined,
          next_call_id:
            (typeof bodyData.next_call_id === "string" ? bodyData.next_call_id : undefined) ||
            url.searchParams.get("next_call_id") ||
            undefined,
          p2_pick,
          transport:
            bodyData.transport === "http" ||
            bodyData.transport === "mcp" ||
            bodyData.transport === "a2a"
              ? bodyData.transport
              : transport,
          p1_payment_payload: bodyData.p1_payment_payload,
          p2_payment_payload: bodyData.p2_payment_payload,
          p1_payment_base64:
            (typeof bodyData.p1_payment_base64 === "string"
              ? bodyData.p1_payment_base64
              : undefined) ||
            url.searchParams.get("p1_payment_base64") ||
            undefined,
          p2_payment_base64:
            (typeof bodyData.p2_payment_base64 === "string"
              ? bodyData.p2_payment_base64
              : undefined) ||
            url.searchParams.get("p2_payment_base64") ||
            undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "SPLIT_QUARTER_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid split-quarter request.",
      });
    }
    return;
  }

  if (
    (pathname === "/scc/sync-coin" ||
      pathname === "/scc/dual-prize" ||
      pathname === "/scc/twin-encore" ||
      pathname === "/scc/all-nighter") &&
    (method === "GET" || method === "POST")
  ) {
    const isAllNighter = pathname === "/scc/all-nighter";
    const isTwinEncore = pathname === "/scc/twin-encore";
    const isDualPrize = pathname === "/scc/dual-prize";
    const badRequestCode = isAllNighter
      ? "ALL_NIGHTER_BAD_REQUEST"
      : isTwinEncore
        ? "TWIN_ENCORE_BAD_REQUEST"
        : isDualPrize
          ? "DUAL_PRIZE_BAD_REQUEST"
          : "SYNC_COIN_BAD_REQUEST";
    let bodyData: Record<string, unknown> = {};
    if (method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        sendJson(res, 400, {
          error: badRequestCode,
          message: parsed.error,
        });
        return;
      }
      if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
        bodyData = parsed.data as Record<string, unknown>;
      }
    }
    const pickFromBodyOrQuery = (key: "p1_pick" | "p2_pick"): string | null => {
      const fromBody = bodyData[key];
      if (typeof fromBody === "string" && fromBody.trim()) return fromBody.trim();
      return url.searchParams.get(key);
    };
    const p1PickParam = pickFromBodyOrQuery("p1_pick");
    const p2PickParam = pickFromBodyOrQuery("p2_pick");
    let p1_pick: ReturnType<typeof parsePlayerOnePick>;
    let p2_pick: ReturnType<typeof parsePlayerTwoPick>;
    try {
      p1_pick = p1PickParam === null ? undefined : parsePlayerOnePick(p1PickParam);
      p2_pick = p2PickParam === null ? undefined : parsePlayerTwoPick(p2PickParam);
    } catch (err) {
      sendJson(res, 400, {
        error: badRequestCode,
        message: err instanceof Error ? err.message : "Invalid pick.",
      });
      return;
    }
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" || transportParam === "mcp" || transportParam === "a2a"
        ? transportParam
        : undefined;
    const includeSplit =
      bodyData.include_split_quarter === true ||
      url.searchParams.get("include_split_quarter") === "1" ||
      url.searchParams.get("include_split_quarter") === "true";
    const includeSyncCoin =
      bodyData.include_sync_coin === true ||
      url.searchParams.get("include_sync_coin") === "1" ||
      url.searchParams.get("include_sync_coin") === "true";
    const includeDualPrize =
      bodyData.include_dual_prize === true ||
      url.searchParams.get("include_dual_prize") === "1" ||
      url.searchParams.get("include_dual_prize") === "true";
    const includeTwinEncore =
      bodyData.include_twin_encore === true ||
      url.searchParams.get("include_twin_encore") === "1" ||
      url.searchParams.get("include_twin_encore") === "true";
    const queueDepthParam =
      bodyData.queue_depth ?? url.searchParams.get("queue_depth");
    const queue_depth =
      typeof queueDepthParam === "number" && Number.isFinite(queueDepthParam)
        ? Math.trunc(queueDepthParam)
        : typeof queueDepthParam === "string" && queueDepthParam.trim()
          ? Math.trunc(Number(queueDepthParam))
          : undefined;
    const budget_micro_usd =
      (typeof bodyData.budget_micro_usd === "string"
        ? bodyData.budget_micro_usd
        : undefined) ||
      url.searchParams.get("budget_micro_usd") ||
      undefined;
    const prefer_hot =
      bodyData.prefer_hot === false ||
      url.searchParams.get("prefer_hot") === "0" ||
      url.searchParams.get("prefer_hot") === "false"
        ? false
        : undefined;
    const coOpArgs = {
          tool_name:
            (typeof bodyData.tool_name === "string" ? bodyData.tool_name : undefined) ||
            url.searchParams.get("tool_name") ||
            undefined,
          call_id:
            (typeof bodyData.call_id === "string" ? bodyData.call_id : undefined) ||
            url.searchParams.get("call_id") ||
            undefined,
          intent:
            (typeof bodyData.intent === "string" ? bodyData.intent : undefined) ||
            url.searchParams.get("intent") ||
            undefined,
          p1_pick,
          next_tool_name:
            (typeof bodyData.next_tool_name === "string"
              ? bodyData.next_tool_name
              : undefined) ||
            url.searchParams.get("next_tool_name") ||
            undefined,
          next_call_id:
            (typeof bodyData.next_call_id === "string" ? bodyData.next_call_id : undefined) ||
            url.searchParams.get("next_call_id") ||
            undefined,
          p2_pick,
          transport:
            bodyData.transport === "http" ||
            bodyData.transport === "mcp" ||
            bodyData.transport === "a2a"
              ? bodyData.transport
              : transport,
          p1_payment_payload: bodyData.p1_payment_payload,
          p2_payment_payload: bodyData.p2_payment_payload,
          p1_payment_base64:
            (typeof bodyData.p1_payment_base64 === "string"
              ? bodyData.p1_payment_base64
              : undefined) ||
            url.searchParams.get("p1_payment_base64") ||
            undefined,
          p2_payment_base64:
            (typeof bodyData.p2_payment_base64 === "string"
              ? bodyData.p2_payment_base64
              : undefined) ||
            url.searchParams.get("p2_payment_base64") ||
            undefined,
      include_split_quarter: includeSplit ? true : undefined,
      ...(isDualPrize && includeSyncCoin ? { include_sync_coin: true } : {}),
      ...(isTwinEncore && includeDualPrize ? { include_dual_prize: true } : {}),
      ...(isAllNighter && includeTwinEncore ? { include_twin_encore: true } : {}),
      ...(isAllNighter && includeDualPrize ? { include_dual_prize: true } : {}),
      ...(isTwinEncore && includeSyncCoin ? { include_sync_coin: true } : {}),
      ...(isAllNighter && includeSyncCoin ? { include_sync_coin: true } : {}),
      ...((isTwinEncore || isAllNighter) &&
      queue_depth !== undefined &&
      !Number.isNaN(queue_depth)
        ? { queue_depth }
        : {}),
      ...((isTwinEncore || isAllNighter) && budget_micro_usd ? { budget_micro_usd } : {}),
      ...((isTwinEncore || isAllNighter) && prefer_hot === false ? { prefer_hot: false } : {}),
    };
    try {
      const out = isAllNighter
        ? await executeAllNighter(coOpArgs, config)
        : isTwinEncore
          ? await executeTwinEncore(coOpArgs, config)
          : isDualPrize
            ? await executeDualPrize(coOpArgs, config)
            : await executeSyncCoin(coOpArgs, config);
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: badRequestCode,
        message: err instanceof Error
          ? err.message
          : isAllNighter
            ? "Invalid all-nighter request."
            : isTwinEncore
              ? "Invalid twin-encore request."
              : isDualPrize
                ? "Invalid dual-prize request."
                : "Invalid sync-coin request.",
      });
    }
    return;
  }

  if (pathname === "/scc/insert-continue" && (method === "GET" || method === "POST")) {
    const continueSpec = TOOL_BY_NAME.get("scc_insert_continue")!;
    const transportParam = url.searchParams.get("transport");
    const transport =
      transportParam === "http" ||
      transportParam === "mcp" ||
      transportParam === "a2a" ||
      transportParam === "all"
        ? transportParam
        : undefined;
    const rankParam = url.searchParams.get("bonus_rank");
    const rankParsed = rankParam ? Number.parseInt(rankParam, 10) : undefined;
    const includeRunwayParam = url.searchParams.get("include_runway");
    const includeRecipesParam = url.searchParams.get("include_recipes");
    try {
      const out = executeTool(
        continueSpec,
        {
          tool_name: url.searchParams.get("tool_name") || undefined,
          call_id: url.searchParams.get("call_id") || undefined,
          intent: url.searchParams.get("intent") || undefined,
          next_tool_name: url.searchParams.get("next_tool_name") || undefined,
          next_call_id: url.searchParams.get("next_call_id") || undefined,
          bonus_rank:
            rankParsed !== undefined && Number.isFinite(rankParsed) ? rankParsed : undefined,
          transport,
          include_runway:
            includeRunwayParam === "0" || includeRunwayParam === "false" ? false : undefined,
          include_recipes:
            includeRecipesParam === "0" || includeRecipesParam === "false" ? false : undefined,
        },
        config,
      );
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 400, {
        error: "INSERT_CONTINUE_BAD_REQUEST",
        message: err instanceof Error ? err.message : "Invalid insert-continue request.",
      });
    }
    return;
  }

  if (pathname === "/scc/playbook" && (method === "GET" || method === "POST")) {
    const includeParam = url.searchParams.get("include_quickstart");
    const liveParam = url.searchParams.get("include_live_lobby");
    const sparkParam = url.searchParams.get("include_spark_meter");
    const out = await executePlaybookFetch(
      {
        zone_filter: url.searchParams.get("zone") || undefined,
        affinity_filter: url.searchParams.get("affinity") || undefined,
        include_quickstart:
          includeParam === "0" || includeParam === "false" ? false : undefined,
        include_spark_meter:
          sparkParam === "0" || sparkParam === "false" ? false : undefined,
        include_live_lobby: liveParam === "1" || liveParam === "true" ? true : undefined,
      },
      config,
    );
    sendJson(res, 200, out);
    return;
  }

  if (pathname === "/scc/demo" && method === "GET") {
    const toolParam = url.searchParams.get("tool") || "scc_agent_card_lint";
    const demoSpec = TOOL_BY_NAME.get("scc_free_demo")!;
    try {
      const out = executeTool(demoSpec, { tool_name: toolParam });
      sendJson(res, 200, out);
    } catch (err) {
      sendJson(res, 404, { error: "UNKNOWN_TOOL", message: (err as Error).message });
    }
    return;
  }

  const sampleMatch = pathname.match(/^\/scc\/([a-z0-9-]+)\/sample$/);
  if (sampleMatch && method === "GET") {
    const slug = sampleMatch[1];
    const spec = TOOL_BY_SLUG.get(slug);
    if (!spec || !spec.paid) {
      sendJson(res, 404, { error: "NOT_FOUND", message: `Unknown cabinet sample: ${slug}` });
      return;
    }
    const demoSpec = TOOL_BY_NAME.get("scc_free_demo")!;
    const out = executeTool(demoSpec, { tool_name: spec.toolName });
    sendJson(res, 200, out);
    return;
  }

  // 8. Paid x402 v2 Cabinet Routes (GET 402 crawler-compatible + POST /scc/<slug>)
  const sccMatch = pathname.match(/^\/scc\/([a-z0-9-]+)$/);
  if (sccMatch) {
    const slug = sccMatch[1];
    const spec = TOOL_BY_SLUG.get(slug);
    if (!spec || !spec.paid) {
      sendJson(res, 404, { error: "NOT_FOUND", message: `Unknown Starlight cabinet: ${slug}` });
      return;
    }

    // Server-side retired payee guard (HTTP 403)
    if (isRetiredPayTo(config.payTo, config)) {
      sendJson(res, 403, {
        error: "BOOTH_RETIRED",
        message: "BOOTH RETIRED — ACCESS REFUSED.",
      });
      return;
    }

    const rawPaymentHeader =
      getHeader(req, "payment-signature") || getHeader(req, "x-payment");

    // Both unauthenticated GET (for Bazaar/x402scan crawlers) and unpaid POST return HTTP 402
    if (method === "GET" || !rawPaymentHeader) {
      const challenge = buildPaymentRequired({
        config,
        tool: spec,
        transport: "http",
      });
      sendJson(res, 402, challenge, {
        "PAYMENT-REQUIRED": encodeBase64Json(challenge),
      });
      return;
    }

    if (method !== "POST") {
      sendJson(res, 405, { error: "Method Not Allowed" }, { Allow: "GET, POST" });
      return;
    }

    const rate = await checkPaidRouteRateLimit(getClientIp(req));
    if (!rate.ok) {
      sendJson(
        res,
        429,
        {
          error: "RATE_LIMIT",
          message: "Too many paid cabinet plays from this IP — wait and retry.",
        },
        { "Retry-After": String(rate.retryAfterSec) },
      );
      return;
    }

    // Parse and validate JSON body BEFORE settling payment (never charge on malformed input!)
    const parsedBody = await readJsonBody(req);
    if (!parsedBody.ok) {
      sendJson(res, 400, { error: "INVALID_JSON", message: parsedBody.error });
      return;
    }

    const validation = validateToolInput(spec, parsedBody.data);
    if (!validation.ok) {
      sendJson(res, 422, {
        error: "INVALID_INPUT",
        message: "Input failed schema validation; payment was NOT settled.",
        errors: validation.errors,
      });
      return;
    }

    const decodedPayment = decodePaymentHeader(rawPaymentHeader);
    if (!decodedPayment) {
      const challenge = buildPaymentRequired({
        config,
        tool: spec,
        transport: "http",
      });
      sendJson(
        res,
        402,
        { ...challenge, error: "INVALID_PAYMENT_SIGNATURE_HEADER" },
        { "PAYMENT-REQUIRED": encodeBase64Json(challenge) },
      );
      return;
    }

    const args = parsedBody.data as Record<string, unknown>;
    const reqDigest = sha256Hex(canonicalJson({ route: spec.httpPath, args }));
    const idempotencyKey = getHeader(req, "idempotency-key");

    const settled = await verifyAndSettlePayment({
      config,
      tool: spec,
      payment: decodedPayment,
      requestDigest: reqDigest,
      idempotencyKey,
      transport: "http",
    });

    if (settled.kind === "error") {
      const extraHeaders: Record<string, string> = {};
      if (settled.httpStatus === 402) {
        const challenge = buildPaymentRequired({ config, tool: spec, transport: "http" });
        extraHeaders["PAYMENT-REQUIRED"] = encodeBase64Json(challenge);
      }
      sendJson(
        res,
        settled.httpStatus,
        { error: settled.code, message: settled.message },
        extraHeaders,
      );
      return;
    }

    const receiptHeader = encodeBase64Json(settled.receipt);

    if (settled.idempotentReplay && settled.cachedOutput) {
      sendJson(res, 200, settled.cachedOutput, {
        "PAYMENT-RESPONSE": receiptHeader,
        "X-Payment-Idempotent-Replay": "1",
      });
      return;
    }

    try {
      const output = executeTool(spec, args, config);
      try {
        await cacheSettledOutput(settled.fingerprint, output);
      } catch {
        /* client still gets output; retry with Idempotency-Key caches ledger */
      }
      sendJson(res, 200, output, {
        "PAYMENT-RESPONSE": receiptHeader,
      });
    } catch (err) {
      sendJson(res, 500, {
        error: "EXECUTION_ERROR",
        message: (err as Error).message,
      });
    }
    return;
  }

  sendJson(res, 404, {
    error: "NOT_FOUND",
    message: `Route ${method} ${pathname} not found at The Starlight Cartridge Club.`,
    directory: `${config.publicBaseUrl}/scc/directory`,
  });
}
