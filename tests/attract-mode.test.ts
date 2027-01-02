import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAttractMode } from "../src/attract-mode.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("attract-mode", () => {
  it("returns neon attract frames with lap snapshot", async () => {
    const config = getConfig();
    const out = (await buildAttractMode(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
    })) as {
      schema: string;
      attract_frames: Array<{ frame: number; url: string }>;
      lap_snapshot: { cabinets_in_lap: number };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/attract-mode/v1");
    assert.ok(out.attract_frames.length >= 7);
    assert.ok(out.lap_snapshot.cabinets_in_lap >= 1);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("preserves blitz handoff in replay urls", async () => {
    const config = getConfig();
    const out = (await buildAttractMode(config, {
      tool_name: "scc_dsse_attestation_wrap",
      queue_depth: 1,
      budget_micro_usd: "2500",
    })) as { urls: { credits_blitz: string; attract_mode: string } };
    assert.match(out.urls.credits_blitz, /budget_micro_usd=2500/);
    assert.match(out.urls.attract_mode, /queue_depth=1/);
  });

  it("embeds victory lap when requested", async () => {
    const config = getConfig();
    const out = (await buildAttractMode(config, {
      tool_name: "scc_agent_card_lint",
      include_lap: true,
    })) as {
      embedded_victory_lap?: { schema: string };
    };
    assert.equal(
      out.embedded_victory_lap?.schema,
      "starlight-cartridge-club/victory-lap/v1",
    );
  });
});