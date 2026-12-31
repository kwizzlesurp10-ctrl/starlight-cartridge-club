import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlayerTwo, parsePlayerTwoPick } from "../src/player-two.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("player-two", () => {
  it("bonus pick returns different P2 cabinet with 5-step sequence", async () => {
    const config = getConfig();
    const out = (await buildPlayerTwo(config, {
      tool_name: "scc_agent_card_lint",
      pick: "bonus",
    })) as {
      schema: string;
      player_one_cabinet: { tool_name: string };
      player_two_cabinet: { tool_name: string };
      second_coin_sequence: unknown[];
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/player-two/v1");
    assert.equal(out.player_one_cabinet.tool_name, "scc_agent_card_lint");
    assert.notEqual(out.player_two_cabinet.tool_name, "scc_agent_card_lint");
    assert.equal(out.second_coin_sequence.length, 5);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("requires P1 anchor", async () => {
    const config = getConfig();
    await assert.rejects(() => buildPlayerTwo(config, { pick: "bonus" }), /tool_name|call_id/);
  });

  it("rejects same cabinet as P2 explicit target", async () => {
    const config = getConfig();
    await assert.rejects(
      () =>
        buildPlayerTwo(config, {
          tool_name: "scc_agent_card_lint",
          next_tool_name: "scc_agent_card_lint",
        }),
      /differ/,
    );
  });

  it("rejects invalid pick strings", () => {
    assert.throws(() => parsePlayerTwoPick("bonusx"), /Invalid pick/);
  });
});