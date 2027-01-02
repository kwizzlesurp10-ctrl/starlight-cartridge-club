import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAllNighter } from "../src/all-nighter.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("all-nighter", () => {
  it("returns night_shift_frames and replay URL with blitz handoff", async () => {
    const config = getConfig();
    const out = (await buildAllNighter(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
      queue_depth: 2,
      transport: "a2a",
    })) as {
      schema: string;
      night_shift_frames: Array<{ url: string; mcp_hint: string }>;
      pay_to: string;
      player_one_cabinet: { tool_name: string };
      player_two_cabinet: { tool_name: string };
      urls: { all_nighter: string; twin_encore: string; player_one: string; tag_team: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/all-nighter/v1");
    assert.ok(out.night_shift_frames.length >= 7);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.match(out.urls.all_nighter, /all-nighter/);
    assert.match(out.urls.all_nighter, /transport=a2a/);
    assert.match(out.urls.all_nighter, /queue_depth=2/);
    assert.match(out.urls.twin_encore, /twin-encore/);
    assert.match(out.urls.player_one, /pick=cheapest/);
    assert.doesNotMatch(out.urls.player_one, /p1_pick|transport=/);
    assert.match(
      out.urls.tag_team,
      new RegExp(`tool_name=${encodeURIComponent(out.player_two_cabinet.tool_name)}`),
    );
    assert.doesNotMatch(
      out.urls.tag_team,
      new RegExp(`tool_name=${encodeURIComponent(out.player_one_cabinet.tool_name)}(?:&|$)`),
    );
  });

  it("agent_loop references shift prerequisite", async () => {
    const config = getConfig();
    const out = (await buildAllNighter(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as { shift_prerequisite: string; agent_loop: string[] };
    assert.match(out.shift_prerequisite, /twin-encore/i);
    assert.match(out.agent_loop.join(" "), /all-nighter/i);
  });
});

describe("validateToolInput all_nighter", () => {
  it("rejects explicit p2 without next_tool_name", () => {
    const spec = TOOL_BY_NAME.get("scc_all_nighter")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});