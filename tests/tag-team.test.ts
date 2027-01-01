import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTagTeam } from "../src/tag-team.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("tag-team", () => {
  it("composes P1+P2 with session total and replay URL", async () => {
    const config = getConfig();
    const out = (await buildTagTeam(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as {
      schema: string;
      session: { session_total_micro_usd: string };
      player_one_cabinet: { tool_name: string; amount_micro_usd: string };
      player_two_cabinet: { tool_name: string; amount_micro_usd: string };
      first_coin_sequence: unknown[];
      second_coin_sequence: unknown[];
      pay_to: string;
      urls: { tag_team: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/tag-team/v1");
    assert.notEqual(out.player_one_cabinet.tool_name, out.player_two_cabinet.tool_name);
    assert.equal(out.first_coin_sequence.length, 5);
    assert.equal(out.second_coin_sequence.length, 5);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    const expectedTotal = String(
      BigInt(out.player_one_cabinet.amount_micro_usd) +
        BigInt(out.player_two_cabinet.amount_micro_usd),
    );
    assert.equal(out.session.session_total_micro_usd, expectedTotal);
    assert.match(out.urls.tag_team, /p1_pick=cheapest/);
    assert.match(out.urls.tag_team, /p2_pick=bonus/);
    assert.doesNotMatch(out.urls.tag_team, /next_tool_name=/);
    assert.doesNotMatch(out.urls.tag_team, /tag-team$/);
  });

  it("preserves transport on replay URL", async () => {
    const config = getConfig();
    const out = (await buildTagTeam(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      transport: "mcp",
    })) as { urls: { tag_team: string } };
    assert.match(out.urls.tag_team, /transport=mcp/);
  });

  it("anchors P1 with tool_name and preserves replay params", async () => {
    const config = getConfig();
    const out = (await buildTagTeam(config, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "bonus",
    })) as { urls: { tag_team: string } };
    assert.match(out.urls.tag_team, /tool_name=scc_agent_card_lint/);
    assert.match(out.urls.tag_team, /p2_pick=bonus/);
    assert.doesNotMatch(out.urls.tag_team, /next_tool_name=/);
  });
});