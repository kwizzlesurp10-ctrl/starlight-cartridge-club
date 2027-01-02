import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildPlayerOne, parsePlayerOnePick } from "../src/player-one.ts";
import { getConfig } from "../src/config.ts";
import { PAID_STARTER_TOOLS } from "../src/catalog.ts";

const PAY_TO = "0x0d25a44f74868ece53b305c97139cf4b62963410";

describe("player-one", () => {
  it("defaults to cheapest paid cabinet with 5-step sequence", async () => {
    const config = getConfig();
    const cheapest = [...PAID_STARTER_TOOLS].sort((a, b) =>
      Number(a.microUsd - b.microUsd),
    )[0]!;
    const out = (await buildPlayerOne(config, {})) as {
      schema: string;
      cabinet: { tool_name: string };
      first_coin_sequence: Array<{ sequence: number }>;
      pay_to: string;
    };
    assert.equal(out.schema, "starlight-cartridge-club/player-one/v1");
    assert.equal(out.cabinet.tool_name, cheapest.toolName);
    assert.equal(out.first_coin_sequence.length, 5);
    assert.equal(out.pay_to.toLowerCase(), PAY_TO);
  });

  it("matches intent when pick is intent", async () => {
    const config = getConfig();
    const out = (await buildPlayerOne(config, {
      intent: "dsse sign",
      pick: "intent",
    })) as { cabinet: { tool_name: string }; selection: { via: string } };
    assert.equal(out.selection.via, "intent_match");
    assert.equal(out.cabinet.tool_name, "scc_dsse_attestation_wrap");
  });

  it("rejects unknown tool_name anchor", async () => {
    const config = getConfig();
    await assert.rejects(
      () => buildPlayerOne(config, { tool_name: "scc_not_a_cabinet" }),
      /tool_name|call_id/,
    );
  });

  it("rejects tokenless intent", async () => {
    const config = getConfig();
    await assert.rejects(
      () => buildPlayerOne(config, { intent: "!", pick: "intent" }),
      /matchable tokens/,
    );
  });

  it("rejects invalid pick strings", () => {
    assert.throws(() => parsePlayerOnePick("hot"), /Invalid pick/);
  });

  it("pins cabinet when tool_name is set", async () => {
    const config = getConfig();
    const out = (await buildPlayerOne(config, {
      tool_name: "scc_pass_attest",
    })) as {
      cabinet: { tool_name: string };
      selection: { pick: string };
    };
    assert.equal(out.cabinet.tool_name, "scc_pass_attest");
    assert.equal(out.selection.pick, "anchor");
  });
});