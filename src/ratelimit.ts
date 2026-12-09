/** Lightweight in-memory token bucket per client IP (per warm serverless instance). */

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();

const MAX_TOKENS = 40;
const REFILL_PER_MS = MAX_TOKENS / 60_000; // ~40 POSTs per minute

export function clearRateLimitStore(): void {
  buckets.clear();
}

export function checkPaidRouteRateLimit(clientKey: string): { ok: true } | { ok: false; retryAfterSec: number } {
  const key = clientKey.trim().toLowerCase() || "unknown";
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: MAX_TOKENS, updatedAt: now };
    buckets.set(key, bucket);
  }

  const elapsed = now - bucket.updatedAt;
  bucket.tokens = Math.min(MAX_TOKENS, bucket.tokens + elapsed * REFILL_PER_MS);
  bucket.updatedAt = now;

  if (bucket.tokens < 1) {
    const deficit = 1 - bucket.tokens;
    const retryAfterSec = Math.max(1, Math.ceil(deficit / REFILL_PER_MS / 1000));
    return { ok: false, retryAfterSec };
  }

  bucket.tokens -= 1;
  return { ok: true };
}