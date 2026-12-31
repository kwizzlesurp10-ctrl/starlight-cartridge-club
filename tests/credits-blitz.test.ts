import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCreditsBlitz } from "../src/credits-blitz.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("credits-blitz", () => {
  it("queues bonus cabinets with total micro-USD", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
    }) as {
      schema: string;
      queue: Array<{ tool_name: string; sequence: number }>;
      totals: { cabinets_queued: number; total_micro_usd: string };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/credits-blitz/v1");
    assert.equal(out.queue.length, 2);
    assert.equal(out.queue[0]?.sequence, 1);
    assert.ok(out.queue[0]?.tool_name !== "scc_agent_card_lint");
    assert.ok(BigInt(out.totals.total_micro_usd) > 0n);
    assert.equal(out.totals.cabinets_queued, 2);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("respects budget_micro_usd cap", () => {
    const config = getConfig();
    const one = buildCreditsBlitz(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 1,
    }) as {
      queue: Array<{ amount_micro_usd: string }>;
    };
    const firstMicro = one.queue[0]?.amount_micro_usd;
    assert.ok(firstMicro);
    const capped = buildCreditsBlitz(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 3,
      budget_micro_usd: firstMicro,
    }) as {
      queue: Array<unknown>;
      totals: { budget_exhausted_before_full_depth: boolean };
    };
    assert.equal(capped.queue.length, 1);
    assert.equal(capped.totals.budget_exhausted_before_full_depth, true);
  });

  it("does not set budget exhausted when skips still fill queue_depth", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_dsse_attestation_wrap",
      queue_depth: 2,
      budget_micro_usd: "5000",
    }) as {
      queue: unknown[];
      totals: { budget_exhausted_before_full_depth: boolean };
    };
    assert.equal(out.queue.length, 2);
    assert.equal(out.totals.budget_exhausted_before_full_depth, false);
  });

  it("embeds play runways when requested", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 1,
      include_runways: true,
    }) as {
      queue: Array<{ embedded_play_runway?: { runway_steps: unknown[] } }>;
    };
    const runway = out.queue[0]?.embedded_play_runway;
    assert.ok(runway?.runway_steps && runway.runway_steps.length >= 23);
  });

  it("skips over-budget bonus picks and queues later affordable cabinets", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_dsse_attestation_wrap",
      queue_depth: 1,
      budget_micro_usd: "2500",
    }) as {
      queue: Array<{ tool_name: string; amount_micro_usd: string }>;
      totals: { total_micro_usd: string; budget_exhausted_before_full_depth: boolean };
    };
    assert.equal(out.queue.length, 1);
    assert.equal(out.queue[0]?.tool_name, "scc_agent_card_lint");
    assert.equal(out.queue[0]?.amount_micro_usd, "2000");
    assert.equal(out.totals.total_micro_usd, "2000");
    assert.equal(out.totals.budget_exhausted_before_full_depth, false);
  });

  it("forwards prefer_hot=0 on replay urls when disabled", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_agent_card_lint",
      queue_depth: 2,
      prefer_hot: false,
    }) as { urls: { marquee_march: string; credits_blitz: string; attract_mode: string } };
    assert.match(out.urls.marquee_march, /prefer_hot=0/);
    assert.match(out.urls.credits_blitz, /prefer_hot=0/);
    assert.match(out.urls.attract_mode, /prefer_hot=0/);
  });

  it("preserves blitz handoff params in marquee-march url", () => {
    const config = getConfig();
    const out = buildCreditsBlitz(config, {
      tool_name: "scc_dsse_attestation_wrap",
      queue_depth: 1,
      budget_micro_usd: "2500",
    }) as { urls: { marquee_march: string; victory_lap: string } };
    assert.match(out.urls.marquee_march, /queue_depth=1/);
    assert.match(out.urls.marquee_march, /budget_micro_usd=2500/);
    assert.match(out.urls.victory_lap, /queue_depth=1/);
    assert.match(out.urls.victory_lap, /budget_micro_usd=2500/);
  });

  it("throws when cabinet missing", () => {
    const config = getConfig();
    assert.throws(() => buildCreditsBlitz(config, {}), /tool_name/);
  });
});