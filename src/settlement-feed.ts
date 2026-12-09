/**
 * Privacy-safe recent settlement feed for the lobby high-score board.
 * Stores tool name, price, transport, and time only — no payer, IP, or full tx hashes.
 */

export interface SettlementFeedEntry {
  callId: string;
  toolName: string;
  displayName: string;
  amountMicroUsd: string;
  transport: "http" | "mcp" | "a2a";
  settledAt: string;
}

const MAX_ENTRIES = 24;
const memoryFeed: SettlementFeedEntry[] = [];

const FEED_KEY = "scc:settlement-feed";

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.SCC_UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.SCC_UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

async function redisRequest(
  cfg: { url: string; token: string },
  commandPath: string,
): Promise<unknown> {
  const res = await fetch(`${cfg.url}${commandPath}`, {
    headers: { Authorization: `Bearer ${cfg.token}` },
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(String(json.error || `Upstash HTTP ${res.status}`));
  }
  return json.result;
}

export function clearSettlementFeed(): void {
  memoryFeed.length = 0;
}

export function recordSettlementEntry(entry: SettlementFeedEntry): void {
  memoryFeed.unshift(entry);
  if (memoryFeed.length > MAX_ENTRIES) memoryFeed.length = MAX_ENTRIES;

  const redis = redisConfig();
  if (!redis) return;

  void (async () => {
    try {
      const payload = encodeURIComponent(JSON.stringify(entry));
      await redisRequest(redis, `/lpush/${FEED_KEY}/${payload}`);
      await redisRequest(redis, `/ltrim/${FEED_KEY}/0/${MAX_ENTRIES - 1}`);
    } catch {
      // Memory feed is sufficient for lobby UX
    }
  })();
}

export async function getSettlementFeed(limit = 12): Promise<{
  entries: SettlementFeedEntry[];
  aggregates: {
    sampleCount: number;
    totalMicroUsdInSample: string;
    byTransport: Record<string, number>;
  };
  backend: "memory" | "memory+upstash";
}> {
  let entries = memoryFeed.slice(0, Math.min(limit, MAX_ENTRIES));

  const redis = redisConfig();
  const backend: "memory" | "memory+upstash" = redis ? "memory+upstash" : "memory";

  if (redis && entries.length < limit) {
    try {
      const raw = await redisRequest(redis, `/lrange/${FEED_KEY}/0/${limit - 1}`);
      if (Array.isArray(raw)) {
        const fromRedis: SettlementFeedEntry[] = [];
        for (const item of raw) {
          if (typeof item !== "string") continue;
          try {
            const parsed = JSON.parse(item) as SettlementFeedEntry;
            if (parsed.toolName && parsed.settledAt) fromRedis.push(parsed);
          } catch {
            /* skip */
          }
        }
        const seen = new Set(entries.map((e) => `${e.toolName}:${e.settledAt}`));
        for (const e of fromRedis) {
          const k = `${e.toolName}:${e.settledAt}`;
          if (!seen.has(k)) {
            entries.push(e);
            seen.add(k);
          }
        }
        entries = entries.slice(0, limit);
      }
    } catch {
      /* use memory only */
    }
  }

  let total = 0n;
  const byTransport: Record<string, number> = {};
  for (const e of entries) {
    try {
      total += BigInt(e.amountMicroUsd);
    } catch {
      /* ignore */
    }
    byTransport[e.transport] = (byTransport[e.transport] ?? 0) + 1;
  }

  return {
    entries,
    aggregates: {
      sampleCount: entries.length,
      totalMicroUsdInSample: total.toString(),
      byTransport,
    },
    backend,
  };
}