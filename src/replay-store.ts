/**
 * Payment replay ledger: in-process by default; optional Upstash Redis REST
 * when SCC_UPSTASH_REDIS_REST_URL + SCC_UPSTASH_REDIS_REST_TOKEN are set.
 */

export interface SettlementReceipt {
  success: boolean;
  network: string;
  transaction: string;
  payer: string;
  amount: string;
  payTo: string;
  settledAt: string;
  facilitator: string;
}

export interface SettledRecord {
  fingerprint: string;
  requestDigest: string;
  receipt: SettlementReceipt;
  output?: Record<string, unknown>;
}

const KEY_PREFIX = "scc:replay:";
const TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

const memoryByFingerprint = new Map<string, SettledRecord>();
const memoryByTxKey = new Map<string, SettledRecord>();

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

function serializeRecord(rec: SettledRecord): string {
  return JSON.stringify(rec);
}

function parseRecord(raw: string): SettledRecord | null {
  try {
    const obj = JSON.parse(raw) as SettledRecord;
    if (!obj.fingerprint || !obj.receipt) return null;
    return obj;
  } catch {
    return null;
  }
}

export function clearReplayStore(): void {
  memoryByFingerprint.clear();
  memoryByTxKey.clear();
}

export function replayStoreBackend(): "memory" | "upstash_redis" | "memory+upstash" {
  const redis = redisConfig();
  if (!redis) return "memory";
  return "memory+upstash";
}

export async function getByFingerprint(fingerprint: string): Promise<SettledRecord | null> {
  const mem = memoryByFingerprint.get(fingerprint);
  if (mem) return mem;

  const redis = redisConfig();
  if (!redis) return null;

  try {
    const raw = await redisRequest(redis, `/get/${KEY_PREFIX}fp:${fingerprint}`);
    if (typeof raw !== "string" || !raw) return null;
    const rec = parseRecord(raw);
    if (rec) memoryByFingerprint.set(fingerprint, rec);
    return rec;
  } catch {
    return null;
  }
}

export async function getByTxKey(txKey: string): Promise<SettledRecord | null> {
  const mem = memoryByTxKey.get(txKey);
  if (mem) return mem;

  const redis = redisConfig();
  if (!redis) return null;

  try {
    const raw = await redisRequest(redis, `/get/${KEY_PREFIX}tx:${txKey}`);
    if (typeof raw !== "string" || !raw) return null;
    const rec = parseRecord(raw);
    if (rec) memoryByTxKey.set(txKey, rec);
    return rec;
  } catch {
    return null;
  }
}

export async function saveSettled(
  fingerprint: string,
  txKey: string,
  record: SettledRecord,
): Promise<void> {
  memoryByFingerprint.set(fingerprint, record);
  memoryByTxKey.set(txKey, record);

  const redis = redisConfig();
  if (!redis) return;

  const payload = serializeRecord(record);
  try {
    await Promise.all([
      redisRequest(
        redis,
        `/set/${KEY_PREFIX}fp:${fingerprint}/${encodeURIComponent(payload)}?EX=${TTL_SECONDS}`,
      ),
      redisRequest(
        redis,
        `/set/${KEY_PREFIX}tx:${txKey}/${encodeURIComponent(payload)}?EX=${TTL_SECONDS}`,
      ),
    ]);
  } catch {
    // Memory store already holds the record; Redis is best-effort durability.
  }
}

export async function updateSettledOutput(
  fingerprint: string,
  output: Record<string, unknown>,
): Promise<void> {
  const rec = memoryByFingerprint.get(fingerprint);
  if (rec) rec.output = output;

  const redis = redisConfig();
  if (!redis) return;

  const current = await getByFingerprint(fingerprint);
  if (!current) return;
  current.output = output;
  try {
    await redisRequest(
      redis,
      `/set/${KEY_PREFIX}fp:${fingerprint}/${encodeURIComponent(serializeRecord(current))}?EX=${TTL_SECONDS}`,
    );
  } catch {
    // Non-fatal
  }
}