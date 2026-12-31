import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTeamClear } from "../src/team-clear.ts";
import { getConfig } from "../src/config.ts";
import { validateToolInput } from "../src/tools/index.ts";
import { TOOL_BY_NAME } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("team-clear", () => {
  it("composes tag-team with dual clear_rows and replay URL", async () => {
    const config = getConfig();
    const out = (await buildTeamClear(config, {
      p1_pick: "cheapest",
      p2_pick: "bonus",
    })) as {
      schema: string;
      clear_rows: Array<{ role: string; settle_checklist: unknown[] }>;
      session: { session_total_micro_usd: string };
      player_one_cabinet: { tool_name: string };
      player_two_cabinet: { tool_name: string };
      pay_to: string;
      urls: { team_clear: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/team-clear/v1");
    assert.equal(out.clear_rows.length, 2);
    assert.equal(out.clear_rows[0]?.role, "PLAYER 1");
    assert.equal(out.clear_rows[1]?.role, "PLAYER 2");
    assert.ok(out.clear_rows[0]?.settle_checklist.length >= 6);
    assert.notEqual(out.player_one_cabinet.tool_name, out.player_two_cabinet.tool_name);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
    assert.match(out.urls.team_clear, /p1_pick=cheapest/);
    assert.match(out.urls.team_clear, /team-clear/);
    assert.doesNotMatch(out.urls.team_clear, /tag-team\?/);
  });
});

describe("validateToolInput player-two anchor", () => {
  it("requires tool_name or call_id for scc_player_two", () => {
    const spec = TOOL_BY_NAME.get("scc_player_two")!;
    const result = validateToolInput(spec, { pick: "bonus" });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /tool_name|call_id/i);
  });

  it("rejects explicit pick without next_tool_name on tag_team", () => {
    const spec = TOOL_BY_NAME.get("scc_tag_team")!;
    const result = validateToolInput(spec, {
      tool_name: "scc_agent_card_lint",
      p2_pick: "explicit",
    });
    assert.equal(result.ok, false);
    assert.match(result.errors.join(" "), /explicit/i);
  });
});