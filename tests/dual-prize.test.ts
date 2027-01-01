import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDualPrize } from "../src/dual-prize.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("dual-prize", () => {
  it("returns twin prize_rows and replay URL", async () => {
    const config = getConfig();
    const out = (await buildDualPrize(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as {
      schema: string;
      prize_rows: Array<{
        prize_sequence: number;
        victory_steps: unknown[];
        sync_fire_steps: unknown[];
      }>;
      pay_to: string;
      urls: { dual_prize: string; sync_coin: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/dual-prize/v1");
    assert.equal(out.prize_rows.length, 2);
    assert.equal(out.prize_rows[0]?.prize_sequence, 1);
    assert.ok(out.prize_rows[0]?.victory_steps.length >= 5);
    assert.ok(out.prize_rows[0]?.sync_fire_steps.length >= 5);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.match(out.urls.dual_prize, /dual-prize/);
    assert.match(out.urls.sync_coin, /sync-coin/);
  });

  it("agent_loop requires P2 fire before P2 victory", async () => {
    const config = getConfig();
    const out = (await buildDualPrize(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as { agent_loop: string[]; prize_rows: Array<{ victory_prerequisite: string }> };
    assert.match(out.agent_loop.join(" "), /before any prize_rows\[1\] victory_steps/i);
    assert.match(out.prize_rows[1]?.victory_prerequisite, /BOTH sync_strike_rows/i);
  });
});

describe("validateToolInput dual_prize", () => {
  it("rejects explicit p2 without next_tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_dual_prize")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});