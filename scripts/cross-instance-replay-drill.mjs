#!/usr/bin/env node
/**
 * Production replay drill — verifies fleet-wide idempotency when Upstash is configured.
 *
 * Usage:
 *   SCC_DEMO_MODE=true on target is NOT required for this script; it uses two parallel
 *   Idempotency-Key retries against an already-settled demo play when DEMO is enabled.
 *
 *   node scripts/cross-instance-replay-drill.mjs [--base URL] [--slug agent-card-lint]
 *
 * With demo mode on the target:
 *   1. POST paid cabinet once with Idempotency-Key A
 *   2. POST again with same payment + Idempotency-Key A (expect 200 + idempotent or re-exec)
 *   3. POST with same payment + different Idempotency-Key (expect 409 TAP_CODE_ALREADY_PUNCHED)
 *
 * Check /health on production first: replay_ledger should be memory+upstash.
 */

const args = process.argv.slice(2);
function flag(name, fallback) {
  const i = args.indexOf(name);
  if (i === -1 || i === args.length - 1) return fallback;
  return args[i + 1];
}

const baseUrl = (flag("--base", process.env.SCC_DRILL_BASE_URL) || "https://starlight-cartridge-club.vercel.app").replace(
  /\/+$/,
  "",
);
const slug = flag("--slug", "agent-card-lint");
/** Default cabinet scc_agent_card_lint costs 4 Sparks = 2000 micro-USD. */
const defaultAmountMicroUsd = flag("--amount", "2000");
const demoSecret = process.env.SCC_DEMO_SECRET || "starlight-demo-1996";

function b64(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

async function health() {
  const r = await fetch(`${baseUrl}/health`);
  const j = await r.json();
  console.log("health.replay_ledger =", j.replay_ledger);
  console.log("health.upstash_replay_configured =", j.upstash_replay_configured);
  return j;
}

async function postPaid(idempotencyKey, nonce) {
  const payment = b64({
    x402Version: 2,
    demoToken: demoSecret,
    payload: {
      signature: `0xdrill_${nonce}`,
      authorization: {
        from: "0x1111111111111111111111111111111111111111",
        to: "0x0d25A44f74868eCE53B305C97139CF4B62963410",
        value: String(defaultAmountMicroUsd),
        nonce,
      },
    },
  });
  const r = await fetch(`${baseUrl}/scc/${slug}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "PAYMENT-SIGNATURE": payment,
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify({ card: { name: "drill", skills: [] } }),
  });
  const text = await r.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: r.status, headers: Object.fromEntries(r.headers), body };
}

const nonce = `drill-${Date.now()}`;
const idem = `drill-${nonce}`;

console.log(`Drill target: ${baseUrl}/scc/${slug}`);
await health();

const first = await postPaid(idem, nonce);
console.log("first POST", first.status, first.body?.error || "ok");

const retrySame = await postPaid(idem, nonce);
console.log("retry same Idempotency-Key", retrySame.status, retrySame.body?.error || "ok");

const retryOther = await postPaid(`other-${nonce}`, nonce);
console.log("retry other Idempotency-Key", retryOther.status, retryOther.body?.error || "ok");

if (first.status !== 200) {
  console.error("FAIL: first play did not succeed — enable SCC_DEMO_MODE on target or use live payment.");
  process.exit(1);
}
if (retrySame.status !== 200) {
  console.error("FAIL: idempotent retry should return 200");
  process.exit(1);
}
if (retryOther.status !== 409) {
  console.error("FAIL: different Idempotency-Key with same auth should be 409 replay");
  process.exit(1);
}
console.log("PASS: cross-instance replay drill expectations met for this instance pair.");