import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMarqueeMarch } from "../src/marquee-march.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("marquee-march", () => {
  it("returns march rows with chained insert URLs", async () => {
    const config = getConfig();
    const out = (await buildMarqueeMarch(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
    })) as {
      schema: string;
      march_rows: Array<{ march_sequence: number; insert_continue_url: string }>;
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/marquee-march/v1");
    assert.equal(out.march_rows.length, 2);
    assert.equal(out.march_rows[0]?.march_sequence, 1);
    assert.ok(out.march_rows[0]?.insert_continue_url.includes("insert-continue"));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("keeps blitz order when prefer_hot is false", async () => {
    const config = getConfig();
    const hotOff = (await buildMarqueeMarch(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
      prefer_hot: false,
    })) as {
      reorder_applied: boolean;
      march_rows: Array<{ tool_name: string; blitz_sequence_was: number }>;
    };
    assert.equal(hotOff.reorder_applied, false);
    assert.equal(hotOff.march_rows[0]?.blitz_sequence_was, 1);
    assert.equal(hotOff.march_rows[1]?.blitz_sequence_was, 2);
  });

  it("embeds credits blitz when requested", async () => {
    const config = getConfig();
    const out = (await buildMarqueeMarch(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 1,
      include_blitz: true,
    })) as {
      embedded_credits_blitz?: { schema: string };
    };
    assert.equal(out.embedded_credits_blitz?.schema, "starlight-cartridge-club/credits-blitz/v1");
  });

  it("forwards prefer_hot into embedded credits blitz", async () => {
    const config = getConfig();
    const out = (await buildMarqueeMarch(config, {
      tool_name: "scc_agent_card_lint",
      prefer_hot: false,
      include_blitz: true,
    })) as {
      embedded_credits_blitz?: { urls: { marquee_march: string } };
    };
    assert.match(out.embedded_credits_blitz?.urls?.marquee_march ?? "", /prefer_hot=0/);
  });

  it("preserves prefer_hot=0 in replay urls", async () => {
    const config = getConfig();
    const out = (await buildMarqueeMarch(config, {
      tool_name: "scc_agent_card_lint",
      prefer_hot: false,
    })) as { urls: { victory_lap: string; credits_blitz: string } };
    assert.match(out.urls.victory_lap, /prefer_hot=0/);
    assert.match(out.urls.credits_blitz, /prefer_hot=0/);
  });

  it("throws when cabinet missing", async () => {
    const config = getConfig();
    await assert.rejects(() => buildMarqueeMarch(config, {}), /tool_name/);
  });
});