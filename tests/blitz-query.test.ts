import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { appendBlitzHandoffParams } from "../src/blitz-query.ts";

describe("blitz-query", () => {
  it("appends prefer_hot=0 when hot reorder disabled", () => {
    const url = appendBlitzHandoffParams(
      "https://example.com/scc/marquee-march?tool_name=scc_agent_card_lint",
      { prefer_hot: false },
    );
    assert.match(url, /prefer_hot=0/);
  });
});