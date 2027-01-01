import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TOOL_BY_NAME } from "../src/catalog.ts";
import { getConfig } from "../src/config.ts";
import { buildLiveSettleStep } from "../src/live-settle-step.ts";
import { buildSyncCoinReplayUrl } from "../src/sync-coin.ts";

describe("live-settle-step", () => {
  const spec = TOOL_BY_NAME.get("scc_agent_card_lint")!;
  const config = getConfig();

  it("HTTP settle includes JSON body", () => {
    const step = buildLiveSettleStep(config, spec, "http");
    assert.deepEqual(step.body, spec.inputExample);
    assert.equal(step.http_method, "POST");
  });

  it("A2A settle wraps input and advertises x402 payment", () => {
    const step = buildLiveSettleStep(config, spec, "a2a");
    const tpl = step.message_template as {
      params: {
        taskId: string;
        message: {
          taskId: string;
          parts: Array<{ text: string }>;
          metadata: Record<string, unknown>;
        };
      };
    };
    assert.ok(tpl.params.taskId);
    assert.ok(tpl.params.message.taskId);
    const parsed = JSON.parse(tpl.params.message.parts[0]!.text) as { input: unknown };
    assert.deepEqual(parsed.input, spec.inputExample);
    assert.equal(tpl.params.message.metadata.skillId, spec.a2aSkillId);
    assert.ok(tpl.params.message.metadata["x402.payment.payload"]);
  });
});

describe("co-op replay transport handoff", () => {
  it("preserves transport on sync-coin replay URL", () => {
    const config = getConfig();
    const p1 = TOOL_BY_NAME.get("scc_agent_card_lint")!;
    const p2 = TOOL_BY_NAME.get("scc_pass_attest")!;
    const url = buildSyncCoinReplayUrl(
      config.publicBaseUrl,
      { p1_pick: "cheapest", p2_pick: "bonus", transport: "mcp" },
      p1,
      p2,
    );
    assert.match(url, /transport=mcp/);
  });
});