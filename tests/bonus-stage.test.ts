import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildBonusStage } from "../src/bonus-stage.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("bonus-stage", () => {
  it("ranks related cabinets excluding the cleared tool", () => {
    const config = getConfig();
    const out = buildBonusStage(config, {
      tool_name: "scc_agent_card_lint",
      max_results: 3,
    }) as {
      schema: string;
      cleared_cabinet: { tool_name: string };
      bonus_cabinets: Array<{ tool_name: string; play_runway_url: string }>;
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/bonus-stage/v1");
    assert.equal(out.cleared_cabinet.tool_name, "scc_agent_card_lint");
    assert.ok(out.bonus_cabinets.length >= 1);
    assert.ok(out.bonus_cabinets.length <= 3);
    assert.ok(
      out.bonus_cabinets.every((c) => c.tool_name !== "scc_agent_card_lint"),
    );
    assert.ok(out.bonus_cabinets[0]?.play_runway_url.includes("play-runway"));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("throws when cabinet cannot be resolved", () => {
    const config = getConfig();
    assert.throws(() => buildBonusStage(config, {}), /Specify tool_name/);
  });
});