import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSyncCoin } from "../src/sync-coin.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("sync-coin", () => {
  it("returns dual sync_strike_rows and replay URL", async () => {
    const config = getConfig();
    const out = (await buildSyncCoin(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as {
      schema: string;
      sync_strike_rows: Array<{ strike_sequence: number; fire_steps: unknown[] }>;
      split_quarter_snapshot: { authorization_slots: unknown[] };
      pay_to: string;
      urls: { sync_coin: string; split_quarter: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/sync-coin/v1");
    assert.equal(out.sync_strike_rows.length, 2);
    assert.equal(out.sync_strike_rows[0]?.strike_sequence, 1);
    assert.equal(out.sync_strike_rows[1]?.strike_sequence, 2);
    assert.ok(out.sync_strike_rows[0]?.fire_steps.length >= 5);
    assert.equal(out.split_quarter_snapshot.authorization_slots.length, 2);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.match(out.urls.sync_coin, /sync-coin/);
    assert.match(out.urls.split_quarter, /split-quarter/);
  });

  it("uses per-slot prerequisites when only slot 2 preflight fails", async () => {
    const config = getConfig();
    const out = (await buildSyncCoin(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      transport: "http",
      p1_payment_payload: {
        payload: { authorization: { to: PAY_TO, value: "2000" } },
      },
      p2_payment_payload: {
        payload: { authorization: { to: PAY_TO, value: "999999" } },
      },
    })) as {
      sync_strike_rows: Array<{ prerequisite: string }>;
    };
    assert.match(out.sync_strike_rows[0]?.prerequisite, /Slot 1 preflight ready/i);
    assert.match(out.sync_strike_rows[1]?.prerequisite, /slot 2 preflight/i);
    assert.doesNotMatch(out.sync_strike_rows[1]?.prerequisite, /P1 live-settle completed/i);
  });

  it("uses transport-specific live-settle for MCP", async () => {
    const config = getConfig();
    const out = (await buildSyncCoin(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      transport: "mcp",
    })) as {
      sync_strike_rows: Array<{ fire_steps: Array<Record<string, unknown>> }>;
    };
    const settle = out.sync_strike_rows[0]?.fire_steps.find((s) => s.step === "live-settle");
    assert.equal(settle?.transport, "mcp");
    assert.equal(settle?.mcp_method, "tools/call");
    assert.ok(settle?.endpoint);
  });
});

describe("validateToolInput sync_coin", () => {
  it("rejects explicit p2 without next_tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_sync_coin")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});