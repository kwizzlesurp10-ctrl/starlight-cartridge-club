import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTwinEncore } from "../src/twin-encore.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("twin-encore", () => {
  it("returns encore_frames and replay URL with blitz handoff", async () => {
    const config = getConfig();
    const out = (await buildTwinEncore(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      queue_depth: 2,
      transport: "mcp",
    })) as {
      schema: string;
      encore_frames: unknown[];
      pay_to: string;
      urls: { twin_encore: string; dual_prize: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/twin-encore/v1");
    assert.ok(out.encore_frames.length >= 6);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.match(out.urls.twin_encore, /twin-encore/);
    assert.match(out.urls.twin_encore, /transport=mcp/);
    assert.match(out.urls.twin_encore, /queue_depth=2/);
    assert.match(out.urls.dual_prize, /dual-prize/);
  });

  it("agent_loop references encore prerequisite", async () => {
    const config = getConfig();
    const out = (await buildTwinEncore(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as { encore_prerequisite: string; agent_loop: string[] };
    assert.match(out.encore_prerequisite, /prize_rows/i);
    assert.match(out.agent_loop.join(" "), /twin-encore/i);
  });
});

describe("validateToolInput twin_encore", () => {
  it("rejects explicit p2 without next_tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_twin_encore")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});