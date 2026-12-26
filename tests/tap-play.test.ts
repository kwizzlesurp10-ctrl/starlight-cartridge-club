import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTapPlay } from "../src/tap-play.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("tap-play", () => {
  it("returns fire-button blueprint with http tap template", () => {
    const config = getConfig();
    const out = buildTapPlay(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
      include_recipes: false,
    }) as {
      schema: string;
      tap_requests: { http?: { curl_template: string } };
      retry_matrix: unknown[];
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/tap-play/v1");
    assert.ok(out.tap_requests.http?.curl_template);
    assert.ok(out.retry_matrix.length >= 3);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.equal((out as { coin_slot_recipes?: unknown }).coin_slot_recipes, undefined);
  });

  it("embeds coin-slot recipes by default", () => {
    const config = getConfig();
    const out = buildTapPlay(config, { call_id: "SCC-01" }) as {
      coin_slot_recipes: { schema: string };
    };
    assert.equal(out.coin_slot_recipes.schema, "starlight-cartridge-club/coin-slot/v1");
  });

  it("throws for unknown cabinet", () => {
    const config = getConfig();
    assert.throws(() => buildTapPlay(config, { tool_name: "nope" }), /Unknown paid cabinet/);
  });
});