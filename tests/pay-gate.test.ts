import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPayGate } from "../src/pay-gate.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("pay-gate", () => {
  it("returns checklist mode without payment", () => {
    const config = getConfig();
    const out = buildPayGate(config, { tool_name: "scc_agent_card_lint" }) as {
      schema: string;
      mode: string;
      ready: null;
      quote_reference: { schema: string };
    };
    assert.equal(out.schema, "starlight-cartridge-club/pay-gate/v1");
    assert.equal(out.mode, "checklist");
    assert.equal(out.ready, null);
    assert.equal(out.quote_reference.schema, "starlight-cartridge-club/quote-lane/v1");
  });

  it("flags PAYTO_MISMATCH on bad authorization.to", () => {
    const config = getConfig();
    const out = buildPayGate(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
      payment_payload: {
        payload: {
          authorization: {
            to: "0x0000000000000000000000000000000000000001",
            value: "2000",
          },
        },
      },
    }) as {
      ready: boolean;
      checks: Array<{ id: string; pass: boolean; code?: string }>;
    };
    assert.equal(out.ready, false);
    const payToCheck = out.checks.find((c) => c.id === "auth_to");
    assert.equal(payToCheck?.pass, false);
    assert.equal(payToCheck?.code, "PAYTO_MISMATCH");
  });

  it("passes when payTo and amount match quote", () => {
    const config = getConfig();
    const out = buildPayGate(config, {
      call_id: "SCC-01",
      transport: "http",
      payment_payload: {
        payload: {
          authorization: {
            to: PAY_TO,
            value: "2000",
          },
        },
      },
    }) as { ready: boolean; fingerprint_prefix?: string };
    assert.equal(out.ready, true);
    assert.ok(out.fingerprint_prefix);
  });

  it("throws for unknown cabinet", () => {
    const config = getConfig();
    assert.throws(() => buildPayGate(config, { tool_name: "not_real" }), /Unknown paid cabinet/);
  });
});