import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildPlayRunway } from "../src/play-runway.ts";
import { getConfig } from "../src/config.ts";

const config = getConfig();

describe("play-runway", () => {
  it("returns ordered funnel for a named cabinet", () => {
    const out = buildPlayRunway(config, { tool_name: "scc_agent_card_lint" });
    assert.equal(out.schema, "starlight-cartridge-club/play-runway/v1");
    const steps = out.runway_steps as Array<Record<string, unknown>>;
    assert.equal(steps.length, 25);
    assert.equal(steps[0]?.phase, "beat_1_attract");
    assert.equal(steps[4]?.phase, "pay_gate");
    assert.equal(steps[5]?.phase, "replay_shield");
    assert.equal(steps[6]?.phase, "fire_button");
    assert.equal(steps[7]?.phase, "settle");
    assert.equal(steps[8]?.phase, "prize_ticket");
    assert.equal(steps[9]?.phase, "bonus_stage");
    assert.equal(steps[10]?.phase, "insert_continue");
    assert.equal(steps[11]?.phase, "score_chalk");
    assert.equal(steps[12]?.phase, "combo_flame");
    assert.equal(steps[13]?.phase, "credits_blitz");
    assert.equal(steps[14]?.phase, "marquee_march");
    assert.equal(steps[15]?.phase, "victory_lap");
    assert.equal(steps[16]?.phase, "attract_mode");
    assert.equal(steps[17]?.phase, "player_one");
    assert.equal(steps[18]?.phase, "player_two");
    assert.equal(steps[19]?.phase, "tag_team");
    assert.equal(steps[20]?.phase, "team_clear");
    assert.ok(out.payment_recipes);
  });

  it("selects via intent when tool_name omitted", () => {
    const out = buildPlayRunway(config, { intent: "dsse sign attestation" });
    const cabinet = out.cabinet as Record<string, unknown>;
    assert.equal(cabinet.tool_name, "scc_dsse_attestation_wrap");
    const selection = out.selection as Record<string, unknown>;
    assert.equal(selection.via, "intent_match");
  });

  it("omits recipes when include_recipes false", () => {
    const out = buildPlayRunway(config, {
      tool_name: "scc_agent_card_lint",
      include_recipes: false,
    });
    assert.equal(out.payment_recipes, undefined);
  });

  it("throws when cabinet cannot be resolved", () => {
    assert.throws(() => buildPlayRunway(config, {}), /Specify tool_name/);
  });
});