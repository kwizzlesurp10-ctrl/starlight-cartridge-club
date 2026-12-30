import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildComboFlame } from "../src/combo-flame.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("combo-flame", () => {
  it("returns streak coach with bonus pick and armed insert-continue", async () => {
    const config = getConfig();
    const out = (await buildComboFlame(config, {
      tool_name: "scc_agent_card_lint",
    })) as {
      schema: string;
      tool_name: string;
      flame: { label: string; tier: number };
      bonus_pick: { tool_name: string };
      urls: { insert_continue_armed: string };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/combo-flame/v1");
    assert.equal(out.tool_name, "scc_agent_card_lint");
    assert.ok(out.flame.label.length > 0);
    assert.ok(out.bonus_pick.tool_name !== "scc_agent_card_lint");
    assert.ok(out.urls.insert_continue_armed.includes("insert-continue"));
    assert.ok(out.urls.insert_continue_armed.includes(out.bonus_pick.tool_name));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("throws when cabinet missing", async () => {
    const config = getConfig();
    await assert.rejects(() => buildComboFlame(config, {}), /tool_name/);
  });
});