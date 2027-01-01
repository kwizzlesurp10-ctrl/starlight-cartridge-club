import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { PAID_STARTER_TOOLS } from "../src/catalog.ts";
import { clearKeystoreCache } from "../src/keystore.ts";
import { handleRequest } from "../src/router.ts";
import { clearRateLimitStore } from "../src/ratelimit.ts";
import { clearSettlementFeed } from "../src/settlement-feed.ts";
import { clearReplayStore, encodeBase64Json } from "../src/x402.ts";

let server: Server;
let baseUrl: string;
let tempKeyDir: string;

before(async () => {
  tempKeyDir = mkdtempSync(path.join(process.cwd(), ".keystore-proto-"));
  process.env.SCC_KEYSTORE_DIR = tempKeyDir;
  process.env.SCC_DEMO_MODE = "true";
  process.env.SCC_DEMO_SECRET = "test-demo-secret";
  clearKeystoreCache();
  clearReplayStore();
  clearRateLimitStore();
  clearSettlementFeed();

  server = createServer((req, res) => {
    void handleRequest(req, res);
  });
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  clearKeystoreCache();
  clearReplayStore();
  clearRateLimitStore();
  clearSettlementFeed();
  delete process.env.SCC_KEYSTORE_DIR;
  delete process.env.SCC_DEMO_MODE;
  delete process.env.SCC_DEMO_SECRET;
  if (tempKeyDir) rmSync(tempKeyDir, { recursive: true, force: true });
});

function makeDemoPayment(nonce: string, amountMicroUsd: string, to?: string) {
  return encodeBase64Json({
    x402Version: 2,
    demoToken: "test-demo-secret",
    payload: {
      signature: `0xsig_${nonce}`,
      authorization: {
        from: "0x1111111111111111111111111111111111111111",
        to: to ?? "0x0d25A44f74868eCE53B305C97139CF4B62963410",
        value: amountMicroUsd,
        nonce,
      },
    },
  });
}

describe("Discovery, Health, Trust & Self-Lint Surfaces", () => {
  it("serves 200 OK across /, /health, /server.json, /.well-known/x402, agent-card, x402-trust, jwks", async () => {
    const htmlRes = await fetch(`${baseUrl}/`);
    assert.equal(htmlRes.status, 200);
    assert.match(await htmlRes.text(), /THE STARLIGHT CARTRIDGE CLUB/);

    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(health.ok, true);
    assert.equal(health.paid_tools_count, 10);
    assert.equal(health.tools_count, 39);

    // Verify Vercel rewrite path reconstruction (?__scc_path=...)
    const rewriteRes = await fetch(`${baseUrl}/api/index?__scc_path=/health`);
    assert.equal(rewriteRes.status, 200);
    const rewriteHealth = (await rewriteRes.json()) as Record<string, unknown>;
    assert.equal(rewriteHealth.ok, true);

    const rewriteDemo = await fetch(
      `${baseUrl}/api/index?__scc_path=/scc/demo&tool=scc_pass_attest`,
    );
    assert.equal(rewriteDemo.status, 200);
    const rewriteDemoJson = (await rewriteDemo.json()) as Record<string, unknown>;
    assert.equal(rewriteDemoJson.tool_name, "scc_pass_attest");

    const srvRes = await fetch(`${baseUrl}/server.json`);
    assert.equal(srvRes.status, 200);
    const srv = (await srvRes.json()) as Record<string, unknown>;
    assert.equal(
      srv.$schema,
      "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
    );
    assert.ok(String(srv.description).length <= 100);

    const x402Res = await fetch(`${baseUrl}/.well-known/x402`);
    assert.equal(x402Res.status, 200);
    const x402Manifest = (await x402Res.json()) as Record<string, unknown>;
    assert.equal(x402Manifest.x402Version, 2);
    assert.equal((x402Manifest.resources as unknown[]).length, 10);

    const trustRes = await fetch(`${baseUrl}/.well-known/x402-trust.txt`);
    assert.equal(trustRes.status, 200);
    assert.match(await trustRes.text(), /^x402-trust-verification=v1:/);

    const jwksRes = await fetch(`${baseUrl}/.well-known/jwks.json`);
    assert.equal(jwksRes.status, 200);
    const jwks = (await jwksRes.json()) as { keys: unknown[] };
    assert.equal(jwks.keys.length, 2);

    // Self-lint our own /.well-known/agent-card.json using SCC-01!
    const cardRes = await fetch(`${baseUrl}/.well-known/agent-card.json`);
    assert.equal(cardRes.status, 200);
    const card = (await cardRes.json()) as Record<string, unknown>;
    assert.equal((card.skills as unknown[]).length, 39);

    const lintRes = await fetch(`${baseUrl}/scc/agent-card-lint`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("self-lint-1", "2000"),
      },
      body: JSON.stringify({ agent_card: card, require_x402_extension: true }),
    });
    assert.equal(lintRes.status, 200);
    const lintOut = (await lintRes.json()) as Record<string, unknown>;
    assert.equal(lintOut.valid, true);
  });
});

describe("HTTP x402 v2 Wire, GET 402 Crawler, Validation, Replay 409 & Retired Payee 403", () => {
  it("serves free Beat-1 samples and GET+POST 402 challenges with Bazaar for all 10 paid tools", async () => {
    for (const tool of PAID_STARTER_TOOLS) {
      const sampleRes = await fetch(`${baseUrl}${tool.samplePath}`);
      assert.equal(sampleRes.status, 200, `sample failed for ${tool.toolName}`);
      const sampleJson = (await sampleRes.json()) as Record<string, unknown>;
      assert.equal(sampleJson.demo_mode, true);
      assert.equal(sampleJson.cost_sparks, 0);

      for (const method of ["GET", "POST"] as const) {
        const res = await fetch(`${baseUrl}${tool.httpPath}`, { method });
        assert.equal(res.status, 402, `${method} ${tool.httpPath} should be 402`);
        const header = res.headers.get("payment-required");
        assert.ok(header, "Missing PAYMENT-REQUIRED header");
        const decoded = JSON.parse(Buffer.from(header!, "base64").toString("utf8")) as {
          x402Version: number;
          accepts: Array<{ amount: string; network: string }>;
          extensions: { bazaar: unknown };
        };
        assert.equal(decoded.x402Version, 2);
        assert.equal(decoded.accepts[0].amount, String(tool.microUsd));
        assert.equal(decoded.accepts[0].network, "eip155:8453");
        assert.ok(decoded.extensions.bazaar);
      }
    }
  });

  it("enforces settle-after-validation (422), 409 replay rejection, idempotent replay, and 403 retired payee", async () => {
    // 1. Malformed input must return 422 WITHOUT burning the payment nonce
    const badRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
      },
      body: JSON.stringify({ wrong_field: true }),
    });
    assert.equal(badRes.status, 422);

    // 2. Same nonce now succeeds on valid input
    const payload = {
      payload_text: "Safe cabinet readout",
      source_surface: "mcp_tool_description",
    };
    const okRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
        "Idempotency-Key": "idem-1",
      },
      body: JSON.stringify(payload),
    });
    assert.equal(okRes.status, 200);
    assert.ok(okRes.headers.get("payment-response"));

    // 3. Replaying same nonce WITH Idempotency-Key and identical body -> 200 cached replay
    const idemRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
        "Idempotency-Key": "idem-1",
      },
      body: JSON.stringify(payload),
    });
    assert.equal(idemRes.status, 200);
    assert.equal(idemRes.headers.get("x-payment-idempotent-replay"), "1");

    const wrongIdemRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
        "Idempotency-Key": "idem-2",
      },
      body: JSON.stringify(payload),
    });
    assert.equal(wrongIdemRes.status, 409);
    const wrongIdemJson = (await wrongIdemRes.json()) as { error: string };
    assert.equal(wrongIdemJson.error, "IDEMPOTENCY_KEY_MISMATCH");

    // 3b. Same spent nonce, identical body, but NO Idempotency-Key -> 409 (no free re-run)
    const noIdemRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
      },
      body: JSON.stringify(payload),
    });
    assert.equal(noIdemRes.status, 409);

    // 4. Replaying same spent nonce on DIFFERENT payload -> 409 Conflict (TAP-CODE ALREADY PUNCHED)
    const replayRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-valid-after-422", "9000"),
      },
      body: JSON.stringify({
        payload_text: "Second attempt with spent tap-code",
        source_surface: "a2a_artifact",
      }),
    });
    assert.equal(replayRes.status, 409);

    // 5. Retired payee address -> 403 Forbidden
    const retiredRes = await fetch(`${baseUrl}/scc/prompt-injection-scan`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment(
          "nonce-retired",
          "9000",
          "0x000000000000000000000000000000000000dead",
        ),
      },
      body: JSON.stringify(payload),
    });
    assert.equal(retiredRes.status, 403);

    // 6. Wrong payTo on authorization -> 402 PAYTO_MISMATCH (defense in depth)
    const mismatchRes = await fetch(`${baseUrl}/scc/agent-card-lint`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment(
          "nonce-wrong-payto",
          "2000",
          "0x1111111111111111111111111111111111111111",
        ),
      },
      body: JSON.stringify({
        agent_card: { protocolVersion: "0.3.0", skills: [] },
        require_x402_extension: false,
      }),
    });
    assert.equal(mismatchRes.status, 402);
    const mismatchJson = (await mismatchRes.json()) as { error: string };
    assert.equal(mismatchJson.error, "PAYTO_MISMATCH");

    // 7. Insufficient authorization value -> 402 (before settlement)
    const lowPayRes = await fetch(`${baseUrl}/scc/agent-card-lint`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-low-amount", "1000"),
      },
      body: JSON.stringify({
        agent_card: { protocolVersion: "0.3.0", skills: [] },
        require_x402_extension: false,
      }),
    });
    assert.equal(lowPayRes.status, 402);
    const lowJson = (await lowPayRes.json()) as { error: string };
    assert.equal(lowJson.error, "INSUFFICIENT_PAYMENT_AMOUNT");
  });
});

describe("Agent playbook (Pass 5)", () => {
  it("serves GET /scc/playbook with quickstart and directory slice", async () => {
    const res = await fetch(`${baseUrl}/scc/playbook`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      quickstart: { payTo: string; freeTools: string[] };
      directory: { total_paid_cabinets: number; cabinets: unknown[] };
      spark_meter?: { schema: string; cabinets: unknown[] };
    };
    assert.match(doc.schema, /playbook-fetch/);
    assert.ok(doc.spark_meter);
    assert.match(String(doc.spark_meter?.schema), /spark-meter/);
    assert.equal(doc.spark_meter?.cabinets.length, 10);
    assert.equal(doc.quickstart.payTo.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
    assert.ok(doc.quickstart.freeTools?.includes("scc_playbook_fetch"));
    assert.equal(doc.directory.total_paid_cabinets, 10);
    assert.equal(doc.directory.cabinets.length, 10);
    const lobby = (doc as { live_lobby?: { stream_url?: string; poll_url?: string } }).live_lobby;
    assert.ok(lobby?.stream_url?.includes("/high-score-board/stream"));
    assert.ok(lobby?.poll_url?.includes("/high-score-board"));
  });

  it("playbook include_live_lobby embeds board snapshot", async () => {
    const res = await fetch(`${baseUrl}/scc/playbook?include_live_lobby=1`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      live_lobby_snapshot?: { entries: unknown[]; aggregates: unknown };
    };
    assert.ok(doc.live_lobby_snapshot);
    assert.ok(Array.isArray(doc.live_lobby_snapshot.entries));
    assert.ok(doc.live_lobby_snapshot.aggregates);
  });

  it("playbook quickstart discovery URLs match the request host", async () => {
    const res = await fetch(`${baseUrl}/scc/playbook`);
    const doc = (await res.json()) as {
      http_playbook_url?: string;
      agent_quickstart_url?: string;
      quickstart: { discovery: { playbook: string } };
    };
    const host = new URL(baseUrl).origin;
    assert.ok(doc.http_playbook_url?.startsWith(host));
    assert.ok(doc.agent_quickstart_url?.startsWith(host));
    assert.ok(doc.quickstart.discovery.playbook.startsWith(host));
  });

  it("MCP scc_playbook_fetch returns same schema", async () => {
    const res = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "scc_playbook_fetch", arguments: {} },
      }),
    });
    assert.equal(res.status, 200);
    const rpc = (await res.json()) as {
      result?: { content?: Array<{ text?: string }> };
    };
    const text = rpc.result?.content?.[0]?.text;
    assert.ok(text);
    const parsed = JSON.parse(text!) as {
      schema: string;
      live_lobby?: { stream_url: string };
    };
    assert.match(parsed.schema, /playbook-fetch/);
    assert.match(parsed.live_lobby?.stream_url || "", /high-score-board\/stream/);
  });

  it("serves GET /scc/cabinet-match with ranked matches", async () => {
    const res = await fetch(
      `${baseUrl}/scc/cabinet-match?intent=merkle%20receipt&max_results=1`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      matches: Array<{ tool_name: string }>;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/cabinet-match/v1");
    assert.equal(doc.matches[0]?.tool_name, "scc_receipt_merkle_batch");
  });

  it("serves GET /scc/coin-slot with payment recipes", async () => {
    const res = await fetch(
      `${baseUrl}/scc/coin-slot?tool_name=scc_agent_card_lint&transport=http`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      recipes: { http?: { amount_micro_usd: string } };
      pay_to: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/coin-slot/v1");
    assert.equal(doc.recipes.http?.amount_micro_usd, "2000");
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/quote-lane with PAYMENT-REQUIRED preview", async () => {
    const res = await fetch(
      `${baseUrl}/scc/quote-lane?tool_name=scc_agent_card_lint&transport=http`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      quotes: { http?: { amount_micro_usd: string; payment_required_header_base64: string } };
      pay_to: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/quote-lane/v1");
    assert.equal(doc.quotes.http?.amount_micro_usd, "2000");
    assert.ok(doc.quotes.http?.payment_required_header_base64);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/play-runway with Continue Screen steps", async () => {
    const res = await fetch(
      `${baseUrl}/scc/play-runway?tool_name=scc_agent_card_lint&include_recipes=0`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      runway_steps: Array<{ phase: string }>;
      cabinet: { tool_name: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/play-runway/v1");
    assert.equal(doc.cabinet.tool_name, "scc_agent_card_lint");
    assert.equal(doc.runway_steps.length, 26);
    assert.equal(doc.runway_steps[0]?.phase, "beat_1_attract");
    assert.equal(doc.runway_steps[4]?.phase, "pay_gate");
    assert.equal(doc.runway_steps[5]?.phase, "replay_shield");
    assert.equal(doc.runway_steps[6]?.phase, "fire_button");
    assert.equal(doc.runway_steps[8]?.phase, "prize_ticket");
    assert.equal(doc.runway_steps[9]?.phase, "bonus_stage");
    assert.equal(doc.runway_steps[10]?.phase, "insert_continue");
    assert.equal(doc.runway_steps[11]?.phase, "score_chalk");
    assert.equal(doc.runway_steps[12]?.phase, "combo_flame");
    assert.equal(doc.runway_steps[13]?.phase, "credits_blitz");
    assert.equal(doc.runway_steps[14]?.phase, "marquee_march");
    assert.equal(doc.runway_steps[15]?.phase, "victory_lap");
    assert.equal(doc.runway_steps[16]?.phase, "attract_mode");
    assert.equal(doc.runway_steps[17]?.phase, "player_one");
    assert.equal(doc.runway_steps[18]?.phase, "player_two");
    assert.equal(doc.runway_steps[19]?.phase, "tag_team");
    assert.equal(doc.runway_steps[20]?.phase, "team_clear");
    assert.equal(doc.runway_steps[21]?.phase, "split_quarter");
    assert.equal(doc.runway_steps[22]?.phase, "sync_coin");
    assert.equal(doc.runway_steps[23]?.phase, "dual_prize");
    assert.equal(doc.runway_steps[24]?.phase, "twin_encore");
    assert.equal(doc.runway_steps[25]?.phase, "all_nighter");
  });

  it("serves GET /scc/attract-mode idle loop", async () => {
    const res = await fetch(
      `${baseUrl}/scc/attract-mode?tool_name=scc_agent_card_lint&queue_depth=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      attract_frames: Array<{ url: string }>;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/attract-mode/v1");
    assert.ok(doc.attract_frames.length >= 9);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("returns 400 for invalid player-one pick", async () => {
    const res = await fetch(`${baseUrl}/scc/player-one?pick=hot`);
    assert.equal(res.status, 400);
    const doc = (await res.json()) as { error: string };
    assert.equal(doc.error, "PLAYER_ONE_BAD_REQUEST");
  });

  it("serves GET /scc/player-one cold start", async () => {
    const res = await fetch(`${baseUrl}/scc/player-one?pick=cheapest`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      first_coin_sequence: unknown[];
      cabinet: { tool_name: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/player-one/v1");
    assert.equal(doc.first_coin_sequence.length, 5);
    assert.ok(doc.cabinet.tool_name);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("returns 400 for invalid player-two pick", async () => {
    const res = await fetch(
      `${baseUrl}/scc/player-two?tool_name=scc_agent_card_lint&pick=bonusx`,
    );
    assert.equal(res.status, 400);
    const doc = (await res.json()) as { error: string };
    assert.equal(doc.error, "PLAYER_TWO_BAD_REQUEST");
  });

  it("serves GET /scc/player-two co-op path", async () => {
    const res = await fetch(
      `${baseUrl}/scc/player-two?tool_name=scc_agent_card_lint&pick=bonus`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      second_coin_sequence: unknown[];
      player_two_cabinet: { tool_name: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/player-two/v1");
    assert.equal(doc.second_coin_sequence.length, 5);
    assert.notEqual(doc.player_two_cabinet.tool_name, "scc_agent_card_lint");
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/tag-team dual mission with transport handoff", async () => {
    const res = await fetch(
      `${baseUrl}/scc/tag-team?p1_pick=cheapest&p2_pick=bonus&transport=a2a`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      session: { session_total_micro_usd: string };
      player_one_cabinet: { tool_name: string; amount_micro_usd: string };
      player_two_cabinet: { tool_name: string; amount_micro_usd: string };
      urls: { tag_team: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/tag-team/v1");
    assert.notEqual(doc.player_one_cabinet.tool_name, doc.player_two_cabinet.tool_name);
    assert.equal(
      doc.session.session_total_micro_usd,
      String(
        BigInt(doc.player_one_cabinet.amount_micro_usd) +
          BigInt(doc.player_two_cabinet.amount_micro_usd),
      ),
    );
    assert.match(doc.urls.tag_team, /transport=a2a/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/split-quarter dual authorization slots", async () => {
    const res = await fetch(`${baseUrl}/scc/split-quarter?p1_pick=cheapest&p2_pick=bonus`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      authorization_slots: Array<{ slot: number }>;
      urls: { split_quarter: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/split-quarter/v1");
    assert.equal(doc.authorization_slots.length, 2);
    assert.match(doc.urls.split_quarter, /split-quarter/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/sync-coin sequenced dual fire", async () => {
    const res = await fetch(`${baseUrl}/scc/sync-coin?p1_pick=cheapest&p2_pick=bonus`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      sync_strike_rows: Array<{ strike_sequence: number }>;
      urls: { sync_coin: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/sync-coin/v1");
    assert.equal(doc.sync_strike_rows.length, 2);
    assert.match(doc.urls.sync_coin, /sync-coin/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/dual-prize twin victory funnels", async () => {
    const res = await fetch(`${baseUrl}/scc/dual-prize?p1_pick=cheapest&p2_pick=bonus`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      prize_rows: Array<{ prize_sequence: number; victory_steps: unknown[] }>;
      urls: { dual_prize: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/dual-prize/v1");
    assert.equal(doc.prize_rows.length, 2);
    assert.ok(doc.prize_rows[0]?.victory_steps.length >= 5);
    assert.match(doc.urls.dual_prize, /dual-prize/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/twin-encore loop-back frames", async () => {
    const res = await fetch(
      `${baseUrl}/scc/twin-encore?p1_pick=cheapest&p2_pick=bonus&queue_depth=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      encore_frames: unknown[];
      urls: { twin_encore: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/twin-encore/v1");
    assert.ok(doc.encore_frames.length >= 6);
    assert.match(doc.urls.twin_encore, /twin-encore/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/all-nighter shift frames", async () => {
    const res = await fetch(
      `${baseUrl}/scc/all-nighter?p1_pick=cheapest&p2_pick=bonus&queue_depth=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      night_shift_frames: unknown[];
      urls: { all_nighter: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/all-nighter/v1");
    assert.ok(doc.night_shift_frames.length >= 7);
    assert.match(doc.urls.all_nighter, /all-nighter/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("POST /scc/split-quarter reads p1_pick and p2_pick from JSON body", async () => {
    const res = await fetch(`${baseUrl}/scc/split-quarter`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ p1_pick: "cheapest", p2_pick: "bonus" }),
    });
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      urls: { split_quarter: string };
      player_one_cabinet: { tool_name: string };
      player_two_cabinet: { tool_name: string };
    };
    assert.match(doc.urls.split_quarter, /p1_pick=cheapest/);
    assert.match(doc.urls.split_quarter, /p2_pick=bonus/);
    assert.notEqual(
      doc.player_one_cabinet.tool_name,
      doc.player_two_cabinet.tool_name,
    );
  });

  it("serves GET /scc/team-clear dual checklists", async () => {
    const res = await fetch(`${baseUrl}/scc/team-clear?p1_pick=cheapest&p2_pick=bonus`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      clear_rows: Array<{ settle_checklist: unknown[] }>;
      urls: { team_clear: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/team-clear/v1");
    assert.equal(doc.clear_rows.length, 2);
    assert.ok(doc.clear_rows[0]?.settle_checklist.length >= 6);
    assert.match(doc.urls.team_clear, /team-clear/);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/marquee-march hot reorder march", async () => {
    const res = await fetch(
      `${baseUrl}/scc/marquee-march?tool_name=scc_agent_card_lint&queue_depth=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      march_rows: Array<{ insert_continue_url: string }>;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/marquee-march/v1");
    assert.ok(doc.march_rows.length >= 1);
    assert.ok(doc.march_rows[0]?.insert_continue_url);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/victory-lap session finale", async () => {
    const res = await fetch(
      `${baseUrl}/scc/victory-lap?tool_name=scc_agent_card_lint&queue_depth=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      lap_rows: Array<{ settle_checklist: unknown[] }>;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/victory-lap/v1");
    assert.ok(doc.lap_rows.length >= 1);
    assert.ok(doc.lap_rows[0]?.settle_checklist.length >= 4);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/combo-flame streak coach", async () => {
    const res = await fetch(
      `${baseUrl}/scc/combo-flame?tool_name=scc_agent_card_lint`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      bonus_pick: { tool_name: string };
      urls: { insert_continue_armed: string };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/combo-flame/v1");
    assert.ok(doc.bonus_pick.tool_name);
    assert.ok(doc.urls.insert_continue_armed);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/score-chalk lobby coach", async () => {
    const res = await fetch(
      `${baseUrl}/scc/score-chalk?tool_name=scc_agent_card_lint`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      live_lobby: { stream_url: string };
      chalk_steps: unknown[];
    };
    assert.equal(doc.schema, "starlight-cartridge-club/score-chalk/v1");
    assert.ok(doc.chalk_steps.length >= 4);
    assert.ok(doc.live_lobby.stream_url.includes("stream"));
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/replay-shield idempotency coach", async () => {
    const res = await fetch(
      `${baseUrl}/scc/replay-shield?tool_name=scc_agent_card_lint&transport=http`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      pay_to: string;
      payment_retry_matrix: unknown[];
      idempotency_bind: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/replay-shield/v1");
    assert.ok(doc.payment_retry_matrix.length >= 4);
    assert.ok(doc.idempotency_bind);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/prize-ticket victory screen", async () => {
    const res = await fetch(
      `${baseUrl}/scc/prize-ticket?tool_name=scc_agent_card_lint&transport=http`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      mode: string;
      pay_to: string;
      victory_artifacts: { http?: unknown };
    };
    assert.equal(doc.schema, "starlight-cartridge-club/prize-ticket/v1");
    assert.equal(doc.mode, "playbook");
    assert.ok(doc.victory_artifacts.http);
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/bonus-stage cross-sell", async () => {
    const res = await fetch(
      `${baseUrl}/scc/bonus-stage?tool_name=scc_agent_card_lint&max_results=2`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      bonus_cabinets: Array<{ tool_name: string }>;
      pay_to: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/bonus-stage/v1");
    assert.ok(doc.bonus_cabinets.length >= 1);
    assert.ok(doc.bonus_cabinets.every((c) => c.tool_name !== "scc_agent_card_lint"));
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/tap-play fire-button blueprint", async () => {
    const res = await fetch(
      `${baseUrl}/scc/tap-play?tool_name=scc_agent_card_lint&include_recipes=0`,
    );
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      tap_requests: { http?: { method: string } };
      pay_to: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/tap-play/v1");
    assert.equal(doc.tap_requests.http?.method, "POST");
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/pay-gate checklist", async () => {
    const res = await fetch(`${baseUrl}/scc/pay-gate?tool_name=scc_agent_card_lint`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      mode: string;
      pay_to: string;
    };
    assert.equal(doc.schema, "starlight-cartridge-club/pay-gate/v1");
    assert.equal(doc.mode, "checklist");
    assert.equal(doc.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
  });

  it("serves GET /scc/spark-meter with micro-USD quotes", async () => {
    const res = await fetch(`${baseUrl}/scc/spark-meter`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      cabinets: Array<{ amount_micro_usd: string; tool_name: string }>;
      totals: { paid_cabinets: number };
    };
    assert.match(doc.schema, /spark-meter/);
    assert.equal(doc.totals.paid_cabinets, 10);
    assert.ok(doc.cabinets.some((c) => c.tool_name === "scc_agent_card_lint"));
    assert.equal(doc.cabinets.find((c) => c.tool_name === "scc_agent_card_lint")?.amount_micro_usd, "2000");
  });
});

describe("Agent quickstart (Pass 4)", () => {
  it("serves /.well-known/agent-quickstart.json with payTo and cabinet list", async () => {
    const res = await fetch(`${baseUrl}/.well-known/agent-quickstart.json`);
    assert.equal(res.status, 200);
    const doc = (await res.json()) as {
      schema: string;
      payTo: string;
      cabinets: Array<{ toolName: string }>;
    };
    assert.match(doc.schema, /agent-quickstart/);
    assert.equal(doc.payTo.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
    assert.equal(doc.cabinets.length, 10);
  });
});

describe("OpenAPI & enhanced health", () => {
  it("serves /.well-known/openapi.json with paid paths and room402_keys_source on /health", async () => {
    const oaRes = await fetch(`${baseUrl}/.well-known/openapi.json`);
    assert.equal(oaRes.status, 200);
    const oa = (await oaRes.json()) as {
      openapi: string;
      paths: Record<string, { post?: Record<string, unknown> }>;
    };
    assert.equal(oa.openapi, "3.1.0");
    assert.ok(oa.paths["/scc/agent-card-lint"]);
    const mcpPost = oa.paths["/mcp"]?.post as Record<string, unknown> | undefined;
    assert.ok(mcpPost?.["x-x402"]);
    const a2aPost = oa.paths["/a2a"]?.post as Record<string, unknown> | undefined;
    assert.ok(a2aPost?.["x-x402"]);
    assert.ok(oa.paths["/scc/high-score-board"]);
    assert.ok(oa.paths["/scc/high-score-board/stream"]);
    assert.ok(oa.paths["/scc/spark-meter"]);
    assert.ok(oa.paths["/scc/ledger-reconcile"]);

    const healthRes = await fetch(`${baseUrl}/health`);
    const health = (await healthRes.json()) as {
      replay_ledger: string;
      room402_keys_source: string;
      upstash_replay_configured: boolean;
      rate_limit_backend: string;
    };
    assert.equal(health.replay_ledger, "memory");
    assert.equal(health.upstash_replay_configured, false);
    assert.equal(health.rate_limit_backend, "memory");
    assert.ok(["env", "disk", "tmp"].includes(health.room402_keys_source));
  });
});

describe("High-score board & settlement feed (Pass 3)", () => {
  it("records privacy-safe entries after paid HTTP settlement", async () => {
    const payRes = await fetch(`${baseUrl}/scc/agent-card-lint`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "PAYMENT-SIGNATURE": makeDemoPayment("nonce-hs-board-1", "2000"),
      },
      body: JSON.stringify({
        agent_card: { protocolVersion: "0.3.0", skills: [] },
        require_x402_extension: false,
      }),
    });
    assert.equal(payRes.status, 200);

    const boardRes = await fetch(`${baseUrl}/scc/high-score-board`);
    assert.equal(boardRes.status, 200);
    const board = (await boardRes.json()) as {
      entries: Array<{ toolName: string; displayName: string; transport: string }>;
      aggregates: { sampleCount: number };
    };
    assert.ok(board.entries.length >= 1);
    assert.equal(board.entries[0].toolName, "scc_agent_card_lint");
    assert.equal(board.entries[0].transport, "http");
    assert.ok(board.aggregates.sampleCount >= 1);
    assert.equal((board as { pollIntervalSeconds?: number }).pollIntervalSeconds, 45);
    assert.match((board as { streamUrl?: string }).streamUrl || "", /high-score-board\/stream/);
    assert.equal(
      JSON.stringify(board).includes("0x1111"),
      false,
      "feed must not expose payer addresses",
    );
  });

  it("serves SSE score board when Accept is text/event-stream", async () => {
    const res = await fetch(`${baseUrl}/scc/high-score-board/stream`, {
      headers: { Accept: "text/event-stream" },
    });
    assert.equal(res.status, 200);
    const reader = res.body?.getReader();
    assert.ok(reader);
    const { value } = await reader.read();
    await reader.cancel();
    const chunk = new TextDecoder().decode(value);
    assert.match(chunk, /event: board/);
    assert.match(chunk, /data: \{/);
  });
});

describe("Ledger reconcile (operator)", () => {
  it("rejects without token when disabled", async () => {
    const res = await fetch(`${baseUrl}/scc/ledger-reconcile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fingerprint: "x", requestDigest: "y", output: {} }),
    });
    assert.equal(res.status, 404);
  });

  it("attaches output when Bearer token is configured", async () => {
    const { memoryRecordSettled, getByFingerprint } = await import("../src/replay-store.ts");
    memoryRecordSettled("fp-http-reconcile", "tx-http-reconcile", {
      fingerprint: "fp-http-reconcile",
      requestDigest: "digest-http-reconcile",
      receipt: {
        success: true,
        network: "eip155:8453",
        transaction: "0xhttprec",
        payer: "0x",
        amount: "2000",
        payTo: "0x0d25A44f74868eCE53B305C97139CF4B62963410",
        settledAt: new Date().toISOString(),
        facilitator: "demo-local",
      },
    });

    process.env.SCC_LEDGER_RECONCILE_TOKEN = "test-reconcile-token";
    const recRes = await fetch(`${baseUrl}/scc/ledger-reconcile`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer test-reconcile-token",
      },
      body: JSON.stringify({
        fingerprint: "fp-http-reconcile",
        requestDigest: "digest-http-reconcile",
        output: { reconciled: true },
      }),
    });
    delete process.env.SCC_LEDGER_RECONCILE_TOKEN;
    assert.equal(recRes.status, 200);
    const stored = await getByFingerprint("fp-http-reconcile");
    assert.equal((stored?.output as { reconciled?: boolean })?.reconciled, true);
  });
});

describe("Crawler discovery (sitemap & health pay_to)", () => {
  it("serves sitemap.xml with paid routes and exposes pay_to on /health", async () => {
    const siteRes = await fetch(`${baseUrl}/sitemap.xml`);
    assert.equal(siteRes.status, 200);
    const xml = await siteRes.text();
    assert.match(xml, /<urlset/);
    assert.match(xml, /\/scc\/agent-card-lint\/sample/);
    assert.match(xml, /\/\.well-known\/x402/);

    const healthRes = await fetch(`${baseUrl}/health`);
    const health = (await healthRes.json()) as { pay_to: string };
    assert.equal(
      health.pay_to.toLowerCase(),
      "0x0d25a44f74868ece53b305c97139cf4b62963410",
    );
  });
});

describe("Streamable HTTP MCP (/mcp & /mcp/) + @x402/mcp Loop", () => {
  it("returns 200 JSON Server Card on browser GET /mcp and /mcp/, lists 39 tools, and runs unpaid->paid call", async () => {
    for (const p of ["/mcp", "/mcp/"]) {
      const getRes = await fetch(`${baseUrl}${p}`);
      assert.equal(getRes.status, 200);
      const card = (await getRes.json()) as Record<string, unknown>;
      assert.equal((card.tools as unknown[]).length, 39);
    }

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
    });
    assert.equal(listRes.status, 200);
    const listJson = (await listRes.json()) as {
      result: { tools: Array<{ inputSchema: unknown; outputSchema: unknown; annotations: unknown }> };
    };
    assert.equal(listJson.result.tools.length, 39);
    for (const t of listJson.result.tools) {
      assert.ok(t.inputSchema);
      assert.ok(t.outputSchema);
      assert.ok(t.annotations);
    }

    // Unpaid MCP tools/call -> isError: true + structuredContent challenge
    const unpaidRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: "scc_dsse_attestation_wrap",
          arguments: {
            payloadObject: { hello: "room402" },
            payloadType: "application/vnd.a2a.artifact+json",
          },
        },
      }),
    });
    const unpaidJson = (await unpaidRes.json()) as {
      result: { isError: boolean; structuredContent: { x402Version: number; accepts: Array<{ amount: string }> } };
    };
    assert.equal(unpaidJson.result.isError, true);
    assert.equal(unpaidJson.result.structuredContent.x402Version, 2);
    assert.equal(unpaidJson.result.structuredContent.accepts[0].amount, "160000");

    // Paid MCP tools/call -> isError: false + structuredContent + _meta["x402/payment-response"]
    const paidRes = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 3,
        method: "tools/call",
        params: {
          name: "scc_dsse_attestation_wrap",
          arguments: {
            payloadObject: { hello: "room402" },
            payloadType: "application/vnd.a2a.artifact+json",
          },
          _meta: {
            "x402/payment": {
              x402Version: 2,
              demoToken: "test-demo-secret",
              payload: {
                signature: "0xmcp_sig_1",
                authorization: {
                  from: "0x2222222222222222222222222222222222222222",
                  value: "160000",
                  nonce: "mcp-dsse-1",
                },
              },
            },
          },
        },
      }),
    });
    const paidJson = (await paidRes.json()) as {
      result: {
        isError: boolean;
        structuredContent: { selfVerified: boolean; keyId: string };
        _meta: { "x402/payment-response": { success: boolean } };
      };
    };
    assert.equal(paidJson.result.isError, false);
    assert.equal(paidJson.result.structuredContent.selfVerified, true);
    assert.equal(paidJson.result._meta["x402/payment-response"].success, true);
  });
});

describe("A2A JSON-RPC (/a2a) v0.3 & v1.0 + a2a-x402 v0.2 Flow", () => {
  it("returns failed task (not HTTP 500) when scc-player-two lacks P1 anchor", async () => {
    const res = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 501,
        method: "message/send",
        params: {
          message: {
            kind: "message",
            role: "user",
            parts: [
              {
                kind: "data",
                data: { skill: "scc-player-two", input: { pick: "bonus" } },
              },
            ],
          },
        },
      }),
    });
    assert.equal(res.status, 200);
    const rpc = (await res.json()) as {
      result?: { status?: { state: string; message?: { parts?: Array<{ text?: string }> } } };
      error?: unknown;
    };
    assert.equal(rpc.result?.status?.state, "failed");
    assert.ok(
      rpc.result?.status?.message?.parts?.[0]?.text?.includes("tool_name") ||
        rpc.result?.status?.message?.parts?.[0]?.text?.includes("call_id"),
    );
    assert.equal(rpc.error, undefined);
  });

  it("returns failed task when player-two references unknown P1 cabinet", async () => {
    const res = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 502,
        method: "message/send",
        params: {
          message: {
            kind: "message",
            role: "user",
            parts: [
              {
                kind: "data",
                data: {
                  skill: "scc-player-two",
                  input: { tool_name: "scc_not_a_real_tool", pick: "bonus" },
                },
              },
            ],
          },
        },
      }),
    });
    assert.equal(res.status, 200);
    const rpc = (await res.json()) as {
      result?: { status?: { state: string; message?: { parts?: Array<{ text?: string }> } } };
    };
    assert.equal(rpc.result?.status?.state, "failed");
    assert.match(rpc.result?.status?.message?.parts?.[0]?.text || "", /Execution failed/i);
  });

  it("completes free scc-playbook-fetch skill via executePlaybookFetch", async () => {
    const res = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 5,
        method: "message/send",
        params: {
          message: {
            kind: "message",
            role: "user",
            parts: [
              {
                kind: "data",
                data: { skill: "scc-playbook-fetch", input: {} },
              },
            ],
          },
        },
      }),
    });
    assert.equal(res.status, 200);
    const rpc = (await res.json()) as {
      result?: {
        status?: { state: string };
        artifacts?: Array<{ parts: Array<{ data?: { schema?: string } }> }>;
      };
    };
    assert.equal(rpc.result?.status?.state, "completed");
    const data = rpc.result?.artifacts?.[0]?.parts?.[0]?.data;
    assert.match(data?.schema || "", /playbook-fetch/);
  });

  it("transitions unpaid message/send from input-required to completed with Artifact + receipt", async () => {
    const unpaid = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
                data: {
                  skill: "scc-quorum-adjudicate",
                  input: {
                    candidateArtifacts: [
                      { agentId: "a1", artifactPayload: { ok: true }, weight: 1 },
                      { agentId: "a2", artifactPayload: { ok: true }, weight: 1 },
                    ],
                    consensusRule: "unanimous",
                  },
                },
              },
            ],
          },
        },
      }),
    });
    const unpaidJson = (await unpaid.json()) as {
      result: {
        id: string;
        status: {
          state: string;
          message: { metadata: Record<string, unknown> };
        };
      };
    };
    assert.equal(unpaidJson.result.status.state, "input-required");
    assert.equal(
      unpaidJson.result.status.message.metadata["x402.payment.status"],
      "payment-required",
    );

    const taskId = unpaidJson.result.id;

    // Paid continuation using A2A v1.0 alias SendMessage
    const paid = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 11,
        method: "SendMessage",
        params: {
          message: {
            kind: "message",
            role: "user",
            taskId,
            parts: [{ kind: "text", text: "Payment attached" }],
            metadata: {
              "x402.payment.status": "payment-submitted",
              "x402.payment.payload": {
                x402Version: 2,
                demoToken: "test-demo-secret",
                payload: {
                  signature: "0xa2a_sig_1",
                  authorization: {
                    from: "0x3333333333333333333333333333333333333333",
                    value: "100000",
                    nonce: "a2a-quorum-1",
                  },
                },
              },
            },
          },
        },
      }),
    });
    const paidJson = (await paid.json()) as {
      result: {
        status: {
          state: string;
          message: { metadata: { "x402.payment.receipts": unknown[] } };
        };
        artifacts: Array<{ parts: Array<{ kind: string; data?: { quorumReached: boolean } }> }>;
      };
    };
    assert.equal(paidJson.result.status.state, "completed");
    assert.equal(paidJson.result.status.message.metadata["x402.payment.receipts"].length, 1);
    assert.equal(paidJson.result.artifacts[0].parts[0].data?.quorumReached, true);

    // Fetch task using v1.0 GetTask alias
    const getRes = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 12,
        method: "GetTask",
        params: { id: taskId },
      }),
    });
    const getJson = (await getRes.json()) as { result: { status: { state: string } } };
    assert.equal(getJson.result.status.state, "completed");

    const dupRes = await fetch(`${baseUrl}/a2a`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 13,
        method: "message/send",
        params: {
          message: {
            kind: "message",
            role: "user",
            taskId,
            parts: [{ kind: "text", text: "Retry without new payment" }],
          },
        },
      }),
    });
    const dupJson = (await dupRes.json()) as { result: { status: { state: string } } };
    assert.equal(dupJson.result.status.state, "completed");
  });
});
