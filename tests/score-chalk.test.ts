import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildScoreChalk } from "../src/score-chalk.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("score-chalk", () => {
  it("returns lobby coach for a paid cabinet", async () => {
    const config = getConfig();
    const out = (await buildScoreChalk(config, {
      tool_name: "scc_agent_card_lint",
    })) as {
      schema: string;
      tool_name: string;
      live_lobby: { poll_url: string };
      chalk_steps: unknown[];
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/score-chalk/v1");
    assert.equal(out.tool_name, "scc_agent_card_lint");
    assert.ok(out.chalk_steps.length >= 4);
    assert.ok(out.live_lobby.poll_url.includes("high-score-board"));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.equal((out as { lobby_snapshot?: unknown }).lobby_snapshot, undefined);
  });

  it("throws when cabinet missing", async () => {
    const config = getConfig();
    await assert.rejects(() => buildScoreChalk(config, {}), /tool_name/);
  });
});