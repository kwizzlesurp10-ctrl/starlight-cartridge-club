import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPrizeTicket } from "../src/prize-ticket.ts";
import { getConfig } from "../src/config.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("prize-ticket", () => {
  it("returns post-settle playbook without payment_response", () => {
    const config = getConfig();
    const out = buildPrizeTicket(config, {
      tool_name: "scc_agent_card_lint",
      transport: "http",
    }) as {
      schema: string;
      mode: string;
      victory_artifacts: { http?: { receipt_header: string } };
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/prize-ticket/v1");
    assert.equal(out.mode, "playbook");
    assert.equal(out.victory_artifacts.http?.receipt_header, "PAYMENT-RESPONSE");
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("lints a matching SettlementReceipt", () => {
    const config = getConfig();
    const out = buildPrizeTicket(config, {
      tool_name: "scc_agent_card_lint",
      payment_response: {
        success: true,
        network: config.network,
        transaction: "0xabc",
        payer: "0xpayer",
        amount: "2000",
        payTo: config.payTo,
        settledAt: new Date().toISOString(),
        facilitator: "demo-local",
      },
    }) as { mode: string; valid: boolean; checks: Array<{ ok: boolean }> };
    assert.equal(out.mode, "lint");
    assert.equal(out.valid, true);
    assert.ok(out.checks.every((c) => c.ok));
  });

  it("flags wrong amount on lint", () => {
    const config = getConfig();
    const out = buildPrizeTicket(config, {
      call_id: "SCC-01",
      payment_response: {
        success: true,
        network: config.network,
        transaction: "0xabc",
        amount: "999",
        payTo: config.payTo,
        settledAt: new Date().toISOString(),
        facilitator: "demo-local",
      },
    }) as { valid: boolean };
    assert.equal(out.valid, false);
  });

  it("throws for unknown cabinet", () => {
    const config = getConfig();
    assert.throws(() => buildPrizeTicket(config, { tool_name: "nope" }), /Unknown paid cabinet/);
  });
});