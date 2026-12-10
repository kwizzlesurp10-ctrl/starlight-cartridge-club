/** Per-IP token bucket; optional Upstash Redis for fleet-wide limits on paid POST /scc/*. */

interface Bucket {
  tokens: number;
  updatedAt: number;
}

const buckets = new Map<string, Bucket>();

const MAX_TOKENS = 40;
const REFILL_PER_MS = MAX_TOKENS / 60_000; // ~40 POSTs per minute per IP

const RL_PREFIX = "scc:rl:";

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.SCC_UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.SCC_UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

const RATE_LIMIT_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("EXPIRE", KEYS[1], tonumber(ARGV[1]))
end
return current
`.trim();

function failClosedOnRedisOutage(): boolean {
  return process.env.SCC_RATE_LIMIT_FAIL_CLOSED === "true";
}

async function redisCommand(
  cfg: { url: string; token: string },
  args: string[],
): Promise<unknown> {
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(json.error || `Upstash HTTP ${res.status}`));
  }
  return json.result;
}

export function clearRateLimitStore(): void {
  buckets.clear();
}

export function rateLimitBackend(): "memory" | "memory+upstash" {
  return redisConfig() ? "memory+upstash" : "memory";
}

function sanitizeClientKey(clientKey: string): string {
  const trimmed = clientKey.trim().toLowerCase() || "unknown";
  return trimmed.replace(/[^a-z0-9.:_%-]/g, "_").slice(0, 128);
}

function consumeMemoryBucket(key: string): { ok: true } | { ok: false; retryAfterSec: number } {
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

/** Fixed window per minute in Redis — atomic INCR+EXPIRE via Lua; shared across instances. */
async function consumeRedisBucket(
  clientKey: string,
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const cfg = redisConfig();
  if (!cfg) return { ok: true };

  const windowSec = 60;
  const windowId = Math.floor(Date.now() / (windowSec * 1000));
  const redisKey = `${RL_PREFIX}${clientKey}:${windowId}`;

  try {
    const count = await redisCommand(cfg, [
      "EVAL",
      RATE_LIMIT_LUA,
      "1",
      redisKey,
      String(windowSec + 5),
    ]);
    if (typeof count === "number" && count > MAX_TOKENS) {
      const retryAfterSec = windowSec - (Math.floor(Date.now() / 1000) % windowSec);
      return { ok: false, retryAfterSec: Math.max(1, retryAfterSec) };
    }
    return { ok: true };
  } catch {
    if (failClosedOnRedisOutage()) {
      return { ok: false, retryAfterSec: 30 };
    }
    // Memory bucket already consumed; do not double-charge on Redis outage.
    return { ok: true };
  }
}

export async function checkPaidRouteRateLimit(
  clientKey: string,
): Promise<{ ok: true } | { ok: false; retryAfterSec: number }> {
  const key = sanitizeClientKey(clientKey);
  const memory = consumeMemoryBucket(key);
  if (!memory.ok) return memory;

  const redis = redisConfig();
  if (!redis) return memory;

  return consumeRedisBucket(key);
}