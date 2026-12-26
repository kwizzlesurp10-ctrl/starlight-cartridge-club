import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildReplayShield } from "../src/replay-shield.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("replay-shield", () => {
  it("returns idempotency coach for a paid cabinet", () => {
    const config = getConfig();
    const out = buildReplayShield(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
    }) as {
      schema: string;
      tool_name: string;
      payment_retry_matrix: unknown[];
      funnel: { tap_play: string };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/replay-shield/v1");
    assert.equal(out.tool_name, "scc_agent_card_lint");
    assert.ok(out.payment_retry_matrix.length >= 4);
    assert.ok(out.funnel.tap_play.includes("tap-play"));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("throws when cabinet missing", () => {
    const config = getConfig();
    assert.throws(() => buildReplayShield(config, {}), /tool_name/);
  });
});