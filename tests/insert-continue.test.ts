import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildInsertContinue } from "../src/insert-continue.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("insert-continue", () => {
  it("embeds play-runway for top bonus pick", () => {
    const config = getConfig();
    const out = buildInsertContinue(config, {
      tool_name: "scc_agent_card_lint",
      include_recipes: false,
    }) as {
      schema: string;
      cleared_cabinet: { tool_name: string };
      next_cabinet: { tool_name: string };
      next_play_runway: { schema: string; runway_steps: Array<{ phase: string }> };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/insert-continue/v1");
    assert.equal(out.cleared_cabinet.tool_name, "scc_agent_card_lint");
    assert.notEqual(out.next_cabinet.tool_name, "scc_agent_card_lint");
    assert.equal(out.next_play_runway.schema, "starlight-cartridge-club/play-runway/v1");
    assert.equal(out.next_play_runway.runway_steps.length, 26);
    assert.equal(out.next_play_runway.runway_steps[10]?.phase, "insert_continue");
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("honors next_tool_name override", () => {
    const config = getConfig();
    const out = buildInsertContinue(config, {
      tool_name: "scc_agent_card_lint",
      next_tool_name: "scc_dsse_attestation_wrap",
      include_runway: false,
    }) as { next_cabinet: { tool_name: string }; next_play_runway?: unknown };
    assert.equal(out.next_cabinet.tool_name, "scc_dsse_attestation_wrap");
    assert.equal(out.next_play_runway, undefined);
  });

  it("throws when cleared cabinet missing", () => {
    const config = getConfig();
    assert.throws(() => buildInsertContinue(config, {}), /Specify tool_name/);
  });
});