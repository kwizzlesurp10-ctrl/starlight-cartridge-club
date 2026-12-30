import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import {
  bindIdempotencyKeyIfUnset,
  claimSettlementFingerprint,
  clearReplayStore,
  getByFingerprint,
  memoryRecordSettled,
  releaseSettlementClaim,
  ReplayStoreUnavailableError,
  saveSettled,
  upsertSettledReceipt,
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

  it("memoryRecordSettled is visible even when Upstash env is configured", async () => {
    clearReplayStore();
    globalThis.fetch = async () =>
      new Response(JSON.stringify({ result: null }), { status: 200 });
    const rec = {
      fingerprint: "fp-mem-redis",
      requestDigest: "digest-r",
      receipt: sampleReceipt(),
    };
    memoryRecordSettled("fp-mem-redis", "tx-mem-r", rec);
    const found = await getByFingerprint("fp-mem-redis");
    assert.ok(found);
    assert.equal(found?.receipt.transaction, "0xabc");
    assert.equal(found?.output, undefined);
  });

  it("releaseSettlementClaim only drops lock when claim token matches", async () => {
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
    try {
      const claim = await claimSettlementFingerprint("fp-lock", "digest-lock");
      assert.equal(claim.status, "claimed");
      if (claim.status !== "claimed") return;
      await releaseSettlementClaim("fp-lock", "wrong-token");
      const again = await claimSettlementFingerprint("fp-lock", "digest-lock");
      assert.equal(again.status, "in_flight");
      await releaseSettlementClaim("fp-lock", claim.claimToken);
      const third = await claimSettlementFingerprint("fp-lock", "digest-lock");
      assert.equal(third.status, "claimed");
    } finally {
      process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
      clearReplayStore();
    }
  });

  it("releases Redis lock when fingerprint recheck fails after SET NX", async () => {
    clearReplayStore();
    let failFingerprintReadOnce = true;
    globalThis.fetch = async (input, init) => {
      if (init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as string[];
        if (body[0] === "EVAL") {
          return new Response(JSON.stringify({ result: 1 }), { status: 200 });
        }
      }
      const url = String(input);
      if (url.includes("/set/") && url.includes("lock") && url.includes("NX=true")) {
        return new Response(JSON.stringify({ result: "OK" }), { status: 200 });
      }
      if (
        failFingerprintReadOnce &&
        url.includes("/get/") &&
        !url.includes("lock")
      ) {
        failFingerprintReadOnce = false;
        return new Response(JSON.stringify({ error: "boom" }), { status: 503 });
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };

    await assert.rejects(
      () => claimSettlementFingerprint("fp-race-read-fail", "digest-x"),
      (err: unknown) => err instanceof ReplayStoreUnavailableError,
    );
    const retry = await claimSettlementFingerprint("fp-race-read-fail", "digest-x");
    assert.equal(retry.status, "claimed");
  });

  it("does not poison memory when Redis bind returns mismatch", async () => {
    clearReplayStore();
    memoryRecordSettled("fp-redis-mismatch", "tx-rm", {
      fingerprint: "fp-redis-mismatch",
      requestDigest: "digest-rm",
      receipt: sampleReceipt(),
    });

    let evalKey = "";
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/get/")) {
        return new Response(JSON.stringify({ result: null }), { status: 200 });
      }
      if (init?.body && typeof init.body === "string") {
        const body = JSON.parse(init.body) as string[];
        if (body[0] === "EVAL") {
          evalKey = body[5] ?? "";
          if (evalKey === "key-b") {
            return new Response(JSON.stringify({ result: [2, ""] }), { status: 200 });
          }
          if (evalKey === "key-a") {
            return new Response(JSON.stringify({ result: [0, "{}"] }), { status: 200 });
          }
        }
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };

    assert.equal(await bindIdempotencyKeyIfUnset("fp-redis-mismatch", "key-b"), "mismatch");
    const afterReject = await getByFingerprint("fp-redis-mismatch");
    assert.equal(afterReject?.idempotencyKey, undefined);

    assert.equal(await bindIdempotencyKeyIfUnset("fp-redis-mismatch", "key-a"), "bound");
    const afterBind = await getByFingerprint("fp-redis-mismatch");
    assert.equal(afterBind?.idempotencyKey, "key-a");
  });

  it("refresh merge keeps in-memory output when redis row is receipt-only", async () => {
    clearReplayStore();
    try {
    const fp = "fp-refresh-output";
    memoryRecordSettled(fp, "tx-ro", {
      fingerprint: fp,
      requestDigest: "digest-ro",
      receipt: sampleReceipt(),
      output: { cached: true },
      idempotencyKey: "key-wrong",
    });
    process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
    const redisWinner = JSON.stringify({
      fingerprint: fp,
      requestDigest: "digest-ro",
      receipt: sampleReceipt(),
      idempotencyKey: "key-a",
    });
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("/get/") && !url.includes("lock")) {
        return new Response(JSON.stringify({ result: redisWinner }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };
    const { refreshSettledRecordForIdempotency } = await import("../src/replay-store.ts");
    const merged = await refreshSettledRecordForIdempotency(fp);
    assert.equal(merged?.idempotencyKey, "key-a");
    assert.deepEqual(merged?.output, { cached: true });
  } finally {
    clearReplayStore();
    process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
  }
  });

  it("refreshes memory from Redis when atomic bind returns mismatch", async () => {
    clearReplayStore();
    const fp = "fp-codex-refresh";
    const receipt = sampleReceipt();
    const redisWinner = JSON.stringify({
      fingerprint: fp,
      requestDigest: "digest-codex",
      receipt,
      idempotencyKey: "key-a",
    });
    memoryRecordSettled(fp, "tx-codex", {
      fingerprint: fp,
      requestDigest: "digest-codex",
      receipt,
      idempotencyKey: "key-wrong",
    });

    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("/get/") && !url.includes("lock")) {
        return new Response(JSON.stringify({ result: redisWinner }), { status: 200 });
      }
      if (init?.body && typeof init.body === "string") {
        const body = JSON.parse(init.body) as string[];
        if (body[0] === "EVAL" && body[5] === "key-other") {
          return new Response(JSON.stringify({ result: [2, ""] }), { status: 200 });
        }
      }
      return new Response(JSON.stringify({ result: null }), { status: 200 });
    };

    assert.equal(await bindIdempotencyKeyIfUnset(fp, "key-other"), "mismatch");
    const refreshed = await getByFingerprint(fp);
    assert.equal(refreshed?.idempotencyKey, "key-a");
    assert.equal(await bindIdempotencyKeyIfUnset(fp, "key-a"), "already");
  });

  it("bindIdempotencyKeyIfUnset rejects conflicting keys", async () => {
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
    try {
      memoryRecordSettled("fp-bind", "tx-bind", {
        fingerprint: "fp-bind",
        requestDigest: "digest-bind",
        receipt: sampleReceipt(),
      });
      assert.equal(await bindIdempotencyKeyIfUnset("fp-bind", "key-a"), "bound");
      assert.equal(await bindIdempotencyKeyIfUnset("fp-bind", "key-a"), "already");
      assert.equal(await bindIdempotencyKeyIfUnset("fp-bind", "key-b"), "mismatch");
    } finally {
      process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
      clearReplayStore();
    }
  });

  it("upsertSettledReceipt preserves cached output when upserting receipt-only row", async () => {
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
    try {
      memoryRecordSettled("fp-out-preserve", "tx-out", {
        fingerprint: "fp-out-preserve",
        requestDigest: "digest-o",
        receipt: sampleReceipt(),
        output: { ok: true, cached: true },
      });
      const receiptOnly = {
        fingerprint: "fp-out-preserve",
        requestDigest: "digest-o",
        receipt: sampleReceipt(),
      };
      assert.equal(await upsertSettledReceipt("fp-out-preserve", "tx-out", receiptOnly), true);
      const found = await getByFingerprint("fp-out-preserve");
      assert.equal(found?.output?.cached, true);
    } finally {
      process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
      clearReplayStore();
    }
  });

  it("upsertSettledReceipt writes without NX semantics (memory)", async () => {
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
    try {
      const rec = {
        fingerprint: "fp-upsert",
        requestDigest: "digest-u",
        receipt: sampleReceipt(),
      };
      assert.equal(await upsertSettledReceipt("fp-upsert", "tx-u", rec), true);
      const found = await getByFingerprint("fp-upsert");
      assert.ok(found);
    } finally {
      process.env.SCC_UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
      process.env.SCC_UPSTASH_REDIS_REST_TOKEN = "test-token";
      clearReplayStore();
    }
  });

  it("memoryRecordSettled makes getByFingerprint see receipt without Redis", async () => {
    const savedUrl = process.env.SCC_UPSTASH_REDIS_REST_URL;
    const savedToken = process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    delete process.env.SCC_UPSTASH_REDIS_REST_URL;
    delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
    clearReplayStore();
    try {
      const rec = {
        fingerprint: "fp-mem",
        requestDigest: "digest-m",
        receipt: sampleReceipt(),
      };
      memoryRecordSettled("fp-mem", "tx-mem", rec);
      const found = await getByFingerprint("fp-mem");
      assert.ok(found);
      assert.equal(found?.receipt.transaction, "0xabc");
    } finally {
      if (savedUrl) process.env.SCC_UPSTASH_REDIS_REST_URL = savedUrl;
      else delete process.env.SCC_UPSTASH_REDIS_REST_URL;
      if (savedToken) process.env.SCC_UPSTASH_REDIS_REST_TOKEN = savedToken;
      else delete process.env.SCC_UPSTASH_REDIS_REST_TOKEN;
      clearReplayStore();
    }
  });
});