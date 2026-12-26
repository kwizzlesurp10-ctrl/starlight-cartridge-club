import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getConfig } from "../src/config.ts";
import { buildCabinetMatch } from "../src/cabinet-match.ts";

const PAY_TO = "0x0d25A44f74868eCE53B305C97139CF4B62963410";

describe("cabinet-match", () => {
  it("ranks prompt injection intent to scc_prompt_injection_scan", () => {
    const config = getConfig();
    const out = buildCabinetMatch(config, {
      intent: "scan tool descriptions for prompt injection attacks",
      max_results: 2,
    }) as { matches: Array<{ tool_name: string }>; pay_to: string };
    assert.equal(out.pay_to.toLowerCase(), PAY_TO.toLowerCase());
    assert.ok(out.matches.length >= 1);
    assert.equal(out.matches[0]!.tool_name, "scc_prompt_injection_scan");
  });

  it("returns default starter cabinets when intent is empty", () => {
    const config = getConfig();
    const out = buildCabinetMatch(config, { max_results: 3 }) as {
      matches: Array<{ tool_name: string; match_reasons: string[] }>;
    };
    assert.equal(out.matches.length, 3);
    assert.ok(out.matches[0]!.match_reasons.some((r) => r.includes("default")));
  });
});