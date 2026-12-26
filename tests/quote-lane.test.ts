import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildQuoteLane } from "../src/quote-lane.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("quote-lane", () => {
  it("returns HTTP quote with PAYMENT-REQUIRED payload", () => {
    const config = getConfig();
    const out = buildQuoteLane(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
    }) as {
      schema: string;
      pay_to: string;
      amount_micro_usd: string;
      quotes: {
        http?: {
          payment_required: { accepts: Array<{ amount: string; payTo: string }> };
          payment_required_header_base64: string;
        };
        mcp?: unknown;
      };
    };
    assert.equal(out.schema, "starlight-cartridge-club/quote-lane/v1");
    assert.equal(out.pay_to.toLowerCase(), PAY_TO.toLowerCase());
    assert.equal(out.amount_micro_usd, "2000");
    assert.equal(out.quotes.http?.payment_required.accepts[0]?.amount, "2000");
    assert.equal(
      out.quotes.http?.payment_required.accepts[0]?.payTo.toLowerCase(),
      PAY_TO.toLowerCase(),
    );
    assert.ok(out.quotes.http?.payment_required_header_base64.length > 20);
    assert.equal(out.quotes.mcp, undefined);
  });

  it("returns all transports by default", () => {
    const config = getConfig();
    const out = buildQuoteLane(config, { call_id: "SCC-44" }) as {
      tool_name: string;
      quotes: Record<string, unknown>;
    };
    assert.equal(out.tool_name, "scc_dsse_attestation_wrap");
    assert.ok(out.quotes.http);
    assert.ok(out.quotes.mcp);
    assert.ok(out.quotes.a2a);
  });

  it("throws for unknown cabinet", () => {
    const config = getConfig();
    assert.throws(() => buildQuoteLane(config, { tool_name: "not_a_cabinet" }), /Unknown paid cabinet/);
  });
});