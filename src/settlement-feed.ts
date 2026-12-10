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

function redisPathSegment(segment: string): string {
  return encodeURIComponent(segment);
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

export async function recordSettlementEntry(entry: SettlementFeedEntry): Promise<void> {
  memoryFeed.unshift(entry);
  if (memoryFeed.length > MAX_ENTRIES) memoryFeed.length = MAX_ENTRIES;

  const redis = redisConfig();
  if (!redis) return;

  try {
    const payload = redisPathSegment(JSON.stringify(entry));
    const feedKey = redisPathSegment(FEED_KEY);
    await redisRequest(redis, `/lpush/${feedKey}/${payload}`);
    await redisRequest(redis, `/ltrim/${feedKey}/0/${MAX_ENTRIES - 1}`);
  } catch {
    /* memory feed already updated — never fail a paid play over lobby stats */
  }
}

export interface HotCabinetStats {
  callId: string;
  toolName: string;
  displayName: string;
  playCount: number;
}

export async function getSettlementFeed(limit = 12): Promise<{
  entries: SettlementFeedEntry[];
  aggregates: {
    sampleCount: number;
    totalMicroUsdInSample: string;
    byTransport: Record<string, number>;
    hotCabinets: HotCabinetStats[];
  };
  backend: "memory" | "memory+upstash";
}> {
  const cap = Math.min(limit, MAX_ENTRIES);
  const backend: "memory" | "memory+upstash" = redisConfig() ? "memory+upstash" : "memory";
  let entries: SettlementFeedEntry[] = [];

  const redis = redisConfig();
  if (redis) {
    try {
      const feedKey = redisPathSegment(FEED_KEY);
      const raw = await redisRequest(redis, `/lrange/${feedKey}/0/${cap - 1}`);
      if (Array.isArray(raw)) {
        for (const item of raw) {
          if (typeof item !== "string") continue;
          try {
            const parsed = JSON.parse(item) as SettlementFeedEntry;
            if (parsed.toolName && parsed.settledAt) entries.push(parsed);
          } catch {
            /* skip */
          }
        }
      }
    } catch {
      entries = [];
    }
  }

  const seen = new Set(entries.map((e) => `${e.toolName}:${e.settledAt}`));
  for (const e of memoryFeed) {
    const k = `${e.toolName}:${e.settledAt}`;
    if (!seen.has(k)) {
      entries.push(e);
      seen.add(k);
    }
  }

  entries.sort((a, b) => (a.settledAt < b.settledAt ? 1 : a.settledAt > b.settledAt ? -1 : 0));
  entries = entries.slice(0, cap);

  let total = 0n;
  const byTransport: Record<string, number> = {};
  const byTool = new Map<string, HotCabinetStats>();
  for (const e of entries) {
    try {
      total += BigInt(e.amountMicroUsd);
    } catch {
      /* ignore */
    }
    byTransport[e.transport] = (byTransport[e.transport] ?? 0) + 1;
    const existing = byTool.get(e.toolName);
    if (existing) {
      existing.playCount += 1;
    } else {
      byTool.set(e.toolName, {
        callId: e.callId,
        toolName: e.toolName,
        displayName: e.displayName,
        playCount: 1,
      });
    }
  }

  const hotCabinets = [...byTool.values()].sort((a, b) => b.playCount - a.playCount);

  return {
    entries,
    aggregates: {
      sampleCount: entries.length,
      totalMicroUsdInSample: total.toString(),
      byTransport,
      hotCabinets,
    },
    backend,
  };
}