import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reconcileLedgerOutput } from "../src/ledger-reconcile.ts";
import {
  clearReplayStore,
  memoryRecordSettled,
  type SettlementReceipt,
  type SettledRecord,
} from "../src/replay-store.ts";

describe("ledger reconcile", () => {
  it("attaches output when receipt exists without output", async () => {
    clearReplayStore();
    const receipt: SettlementReceipt = {
      success: true,
      network: "eip155:8453",
      transaction: "0xabc",
      payer: "0xp",
      amount: "500",
      payTo: "0x0d25A44f74868eCE53B305C97139CF4B62963410",
      settledAt: new Date().toISOString(),
      facilitator: "demo-local",
    };
    const rec: SettledRecord = {
      fingerprint: "fp-reconcile",
      requestDigest: "digest-1",
      receipt,
    };
    memoryRecordSettled("fp-reconcile", "tx-r", rec);

    const result = await reconcileLedgerOutput({
      fingerprint: "fp-reconcile",
      requestDigest: "digest-1",
      output: { ok: true, tool: "test" },
    });
    assert.equal(result.ok, true);

    const again = await reconcileLedgerOutput({
      fingerprint: "fp-reconcile",
      requestDigest: "digest-1",
      output: { ok: true },
    });
    assert.equal(again.ok, false);
    if (!again.ok) assert.equal(again.code, "OUTPUT_ALREADY_PRESENT");
  });

  it("rejects digest mismatch", async () => {
    clearReplayStore();
    memoryRecordSettled("fp-mismatch", "tx-m", {
      fingerprint: "fp-mismatch",
      requestDigest: "expected",
      receipt: {
        success: true,
        network: "eip155:8453",
        transaction: "0x1",
        payer: "0x",
        amount: "500",
        payTo: "0x0d25A44f74868eCE53B305C97139CF4B62963410",
        settledAt: new Date().toISOString(),
        facilitator: "demo",
      },
    });
    const bad = await reconcileLedgerOutput({
      fingerprint: "fp-mismatch",
      requestDigest: "wrong",
      output: { x: 1 },
    });
    assert.equal(bad.ok, false);
    if (!bad.ok) assert.equal(bad.code, "REQUEST_DIGEST_MISMATCH");
  });
});