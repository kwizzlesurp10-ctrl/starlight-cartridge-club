import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSplitQuarter } from "../src/split-quarter.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("split-quarter", () => {
  it("resolves dual cabinets with authorization_slots and replay URL", async () => {
    const config = getConfig();
    const out = (await buildSplitQuarter(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as {
      schema: string;
      authorization_slots: Array<{ slot: number; role: string; mode: string }>;
      session_total_micro_usd: string;
      player_one_cabinet: { tool_name: string; amount_micro_usd: string };
      player_two_cabinet: { tool_name: string; amount_micro_usd: string };
      pay_to: string;
      mode: string;
      urls: { split_quarter: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/split-quarter/v1");
    assert.equal(out.authorization_slots.length, 2);
    assert.equal(out.authorization_slots[0]?.slot, 1);
    assert.equal(out.authorization_slots[1]?.slot, 2);
    assert.equal(out.authorization_slots[0]?.mode, "checklist");
    assert.notEqual(
      out.player_one_cabinet.tool_name,
      out.player_two_cabinet.tool_name,
    );
    const sum = BigInt(out.player_one_cabinet.amount_micro_usd) +
      BigInt(out.player_two_cabinet.amount_micro_usd);
    assert.equal(out.session_total_micro_usd, String(sum));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.equal(out.mode, "checklist");
    assert.match(out.urls.split_quarter, /split-quarter/);
    assert.match(out.urls.split_quarter, /p1_pick=cheapest/);
  });

  it("rejects overfunded authorization.value in preflight (exact amount policy)", async () => {
    const config = getConfig();
    const out = (await buildSplitQuarter(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      transport: "http",
      p1_payment_payload: {
        payload: {
          authorization: {
            to: PAY_TO,
            value: "999999",
          },
        },
      },
    })) as {
      authorization_slots: Array<{ slot: number; ready: boolean; checks: Array<{ code?: string }> }>;
      ready: boolean;
    };
    assert.equal(out.authorization_slots[0]?.ready, false);
    assert.equal(out.authorization_slots[1]?.ready, null);
    assert.equal(out.ready, false);
    const excess = out.authorization_slots[0]?.checks.find((c) => c.code === "EXCESS_PAYMENT_AMOUNT");
    assert.ok(excess);
  });
});

describe("validateToolInput split_quarter", () => {
  it("rejects explicit p2 without next_tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_split_quarter")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});