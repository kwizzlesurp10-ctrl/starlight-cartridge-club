import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  clearReplayStore,
  getByFingerprint,
  ReplayStoreUnavailableError,
  saveSettled,
} from "../src/replay-store.ts";
import type { SettlementReceipt } from "../src/replay-store.ts";

const sampleReceipt = (): SettlementReceipt => ({
  success: true,
  network: "eip155:8453",
  transaction: "0xabc",
  payer: "0x1111111111111111111111111111111111111111",
  amount: "12000",
  payTo: "0x0d25A44f74868eCE53B305C97139CF4B62963410",
  settledAt: new Date().toISOString(),
  facilitator: "test",
});

describe("replay-store fail-closed Redis reads", () => {
  const originalFetch = globalThis.fetch;

  before(() => {
    clearReplayStore();
    process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
  });

  after(() => {
    globalThis.fetch = originalFetch;
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
  });

  it("throws ReplayStoreUnavailableError when Upstash GET fails", async () => {
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ error: "boom" }), { status: 503 });

    await assert.rejects(
      () => getByFingerprint("fp-deadbeef"),
      (err: unknown) => {
        assert.ok(err instanceof ReplayStoreUnavailableError);
        return true;
      },
    );
  });

  it("saveSettled rejects duplicate fingerprint or txKey in memory mode after claim", async () => {
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/set/") && url.includes("NX=true")) {
        return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
      }
      if (url.includes("/get/")) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      if (url.includes("/del/")) {
        return new Response(JSON.stringify({ result: 1 }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };

    const rec = {
      fingerprint: "fp-one",
      requestDigest: "digest-a",
      receipt: sampleReceipt(),
    };
    assert.equal(await saveSettled("fp-one", "tx-one", rec), "saved");
    assert.equal(await saveSettled("fp-one", "tx-two", rec), "duplicate");
  });
});