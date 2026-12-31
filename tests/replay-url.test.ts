import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TOOL_BY_NAME } from "../src/catalog.ts";
import { buildPlayerOneReplayUrl, buildPlayerOne } from "../src/player-one.ts";
import { buildPlayerTwoReplayUrl } from "../src/player-two.ts";
import { getConfig } from "../src/config.ts";

describe("replay URL handoff", () => {
  it("player-two replay includes tool_name when call_id hint is wrong but tool_name resolves", () => {
    const p1 = TOOL_BY_NAME.get("scc_agent_card_lint")!;
    const p2 = TOOL_BY_NAME.get("scc_pass_attest")!;
    const base = getConfig().publicBaseUrl;
    const url = buildPlayerTwoReplayUrl(base, p1, p2, {
      tool_name: "scc_agent_card_lint",
      call_id: "SCC-UNKNOWN",
      pick: "bonus",
    });
    assert.match(url, /tool_name=scc_agent_card_lint/);
    assert.doesNotMatch(url, /call_id=SCC-UNKNOWN/);
    assert.match(url, /pick=bonus/);
    assert.doesNotMatch(url, /next_tool_name=/);
  });

  it("player-one replay preserves pick=hottest without bare endpoint", async () => {
    const config = getConfig();
    const out = (await buildPlayerOne(config, { pick: "hottest" })) as {
      urls: { player_one: string };
    };
    assert.match(out.urls.player_one, /pick=hottest/);
    assert.doesNotMatch(out.urls.player_one, /player-one$/);
  });

  it("player-one replay pins anchor tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_agent_card_lint")!;
    const base = getConfig().publicBaseUrl;
    const url = buildPlayerOneReplayUrl(
      base,
      { tool_name: "scc_agent_card_lint" },
      spec,
      { via: "tool_name", pick: "anchor" },
    );
    assert.match(url, /tool_name=scc_agent_card_lint/);
  });
});