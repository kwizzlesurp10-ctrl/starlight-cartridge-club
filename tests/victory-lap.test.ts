import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getConfig } from "../src/config.ts";
import { buildVictoryLap } from "../src/victory-lap.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("victory-lap", () => {
  it("composes lap rows with settle checklists", async () => {
    const config = getConfig();
    const out = (await buildVictoryLap(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
    })) as {
      schema: string;
      lap_rows: Array<{ settle_checklist: Array<{ step: string }> }>;
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/victory-lap/v1");
    assert.ok(out.lap_rows.length >= 1);
    assert.ok(out.lap_rows[0]?.settle_checklist.some((s) => s.step === "tap-play"));
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("preserves budget handoff in replay urls", async () => {
    const config = getConfig();
    const out = (await buildVictoryLap(config, {
      tool_name: "scc_dsse_attestation_wrap",
      queue_depth: 1,
      budget_micro_usd: "2500",
    })) as { urls: { credits_blitz: string; marquee_march: string } };
    assert.match(out.urls.marquee_march, /budget_micro_usd=2500/);
    assert.match(out.urls.credits_blitz, /queue_depth=1/);
  });

  it("embeds marquee march when requested", async () => {
    const config = getConfig();
    const out = (await buildVictoryLap(config, {
      tool_name: "scc_agent_card_lint",
      include_march: true,
    })) as {
      embedded_marquee_march?: { schema: string };
    };
    assert.equal(
      out.embedded_marquee_march?.schema,
      "starlight-cartridge-club/marquee-march/v1",
    );
  });
});