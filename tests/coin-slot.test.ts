import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCoinSlot } from "../src/coin-slot.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("coin-slot", () => {
  it("returns HTTP recipe for scc_agent_card_lint", () => {
    const config = getConfig();
    const out = buildCoinSlot(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
    }) as {
      schema: string;
      pay_to: string;
      amount_micro_usd: string;
      recipes: { http?: { curl?: { quote: string } } };
    };
    assert.equal(out.schema, "starlight-cartridge-club/coin-slot/v1");
    assert.equal(out.pay_to.toLowerCase(), PAY_TO.toLowerCase());
    assert.equal(out.amount_micro_usd, "2000");
    assert.ok(out.recipes.http?.curl?.quote.includes("agent-card-lint"));
    assert.equal((out.recipes as { mcp?: unknown }).mcp, undefined);
  });

  it("resolves cabinets by call_id and returns all transports by default", () => {
    const config = getConfig();
    const out = buildCoinSlot(config, { call_id: "SCC-07" }) as {
      tool_name: string;
      recipes: Record<string, unknown>;
    };
    assert.equal(out.tool_name, "scc_prompt_injection_scan");
    assert.ok(out.recipes.http);
    assert.ok(out.recipes.mcp);
    assert.ok(out.recipes.a2a);
  });

  it("throws for unknown cabinet", () => {
    const config = getConfig();
    assert.throws(() => buildCoinSlot(config, { tool_name: "not_a_cabinet" }), /Unknown paid cabinet/);
  });
});