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

export class ReplayStoreUnavailableError extends Error {
  readonly code = "REPLAY_STORE_UNAVAILABLE";

  constructor(message: string) {
    super(message);
    this.name = "ReplayStoreUnavailableError";
  }
}

const KEY_PREFIX = "scc:replay:";
const LOCK_TTL_SECONDS = 120;
const TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

const memoryByFingerprint = new Map<string, SettledRecord>();
const memoryByTxKey = new Map<string, SettledRecord>();
const memoryClaims = new Map<string, string>(); // fingerprint -> requestDigest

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
  let res: Response;
  try {
    res = await fetch(`${cfg.url}${commandPath}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
  } catch (err) {
    throw new ReplayStoreUnavailableError((err as Error).message);
  }
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new ReplayStoreUnavailableError(String(json.error || `Upstash HTTP ${res.status}`));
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
  memoryClaims.clear();
}

export function replayStoreBackend(): "memory" | "upstash_redis" | "memory+upstash" {
  const redis = redisConfig();
  if (!redis) return "memory";
  return "memory+upstash";
}

export type SettlementClaimResult =
  | { status: "claimed" }
  | { status: "settled"; record: SettledRecord }
  | { status: "in_flight" };

export async function claimSettlementFingerprint(
  fingerprint: string,
  requestDigest: string,
): Promise<SettlementClaimResult> {
  const settled = memoryByFingerprint.get(fingerprint);
  if (settled) {
    return { status: "settled", record: settled };
  }

  const localClaim = memoryClaims.get(fingerprint);
  if (localClaim) {
    return { status: "in_flight" };
  }

  const redis = redisConfig();
  if (redis) {
    const lockKey = redisPathSegment(`${KEY_PREFIX}lock:fp:${fingerprint}`);
    try {
      const nx = await redisRequest(
        redis,
        `/set/${lockKey}/${redisPathSegment(requestDigest)}?NX=true&EX=${LOCK_TTL_SECONDS}`,
      );
      if (nx === null) {
        const remote = await readFingerprintFromRedis(redis, fingerprint);
        if (remote) {
          memoryByFingerprint.set(fingerprint, remote);
          return { status: "settled", record: remote };
        }
        return { status: "in_flight" };
      }
      const raced = await readFingerprintFromRedis(redis, fingerprint);
      if (raced) {
        memoryByFingerprint.set(fingerprint, raced);
        const lockKey = redisPathSegment(`${KEY_PREFIX}lock:fp:${fingerprint}`);
        await redisRequest(redis, `/del/${lockKey}`).catch(() => undefined);
        return { status: "settled", record: raced };
      }
    } catch (err) {
      if (err instanceof ReplayStoreUnavailableError) throw err;
      throw new ReplayStoreUnavailableError((err as Error).message);
    }
  }

  memoryClaims.set(fingerprint, requestDigest);
  return { status: "claimed" };
}

export async function releaseSettlementClaim(fingerprint: string): Promise<void> {
  memoryClaims.delete(fingerprint);
  const redis = redisConfig();
  if (!redis) return;
  try {
    const lockKey = redisPathSegment(`${KEY_PREFIX}lock:fp:${fingerprint}`);
    await redisRequest(redis, `/del/${lockKey}`);
  } catch {
    // Best-effort release
  }
}

/** Record settlement in memory when durable store fails after on-chain settle (replay guard). */
export function memoryRecordSettled(
  fingerprint: string,
  txKey: string,
  record: SettledRecord,
): void {
  memoryByFingerprint.set(fingerprint, record);
  memoryByTxKey.set(txKey, record);
  memoryClaims.delete(fingerprint);
}

async function readFingerprintFromRedis(
  cfg: { url: string; token: string },
  fingerprint: string,
): Promise<SettledRecord | null> {
  const raw = await redisRequest(cfg, `/get/${redisPathSegment(`${KEY_PREFIX}fp:${fingerprint}`)}`);
  if (typeof raw !== "string" || !raw) return null;
  return parseRecord(raw);
}

async function readTxKeyFromRedis(
  cfg: { url: string; token: string },
  txKey: string,
): Promise<SettledRecord | null> {
  const raw = await redisRequest(cfg, `/get/${redisPathSegment(`${KEY_PREFIX}tx:${txKey}`)}`);
  if (typeof raw !== "string" || !raw) return null;
  return parseRecord(raw);
}

export async function getByFingerprint(
  fingerprint: string,
  opts?: { bypassMemory?: boolean },
): Promise<SettledRecord | null> {
  if (!opts?.bypassMemory) {
    const mem = memoryByFingerprint.get(fingerprint);
    if (mem) return mem;
  }

  const redis = redisConfig();
  if (!redis) return memoryByFingerprint.get(fingerprint) ?? null;

  const rec = await readFingerprintFromRedis(redis, fingerprint);
  if (rec) {
    if (rec.output !== undefined) {
      memoryByFingerprint.set(fingerprint, rec);
    }
    return rec;
  }
  return null;
}

export async function getByTxKey(txKey: string): Promise<SettledRecord | null> {
  const mem = memoryByTxKey.get(txKey);
  if (mem) return mem;

  const redis = redisConfig();
  if (!redis) return null;

  const rec = await readTxKeyFromRedis(redis, txKey);
  if (rec) {
    memoryByTxKey.set(txKey, rec);
    return rec;
  }
  return null;
}

export type SaveSettledResult = "saved" | "duplicate";

export async function saveSettled(
  fingerprint: string,
  txKey: string,
  record: SettledRecord,
): Promise<SaveSettledResult> {
  if (memoryByFingerprint.has(fingerprint) || memoryByTxKey.has(txKey)) {
    return "duplicate";
  }

  const redis = redisConfig();
  if (redis) {
    const payload = serializeRecord(record);
    const fpKey = redisPathSegment(`${KEY_PREFIX}fp:${fingerprint}`);
    const txRedisKey = redisPathSegment(`${KEY_PREFIX}tx:${txKey}`);
    const encodedPayload = redisPathSegment(payload);

    const fpNx = await redisRequest(
      redis,
      `/set/${fpKey}/${encodedPayload}?NX=true&EX=${TTL_SECONDS}`,
    );
    if (fpNx === null) {
      return "duplicate";
    }
    try {
      const txNx = await redisRequest(
        redis,
        `/set/${txRedisKey}/${encodedPayload}?NX=true&EX=${TTL_SECONDS}`,
      );
      if (txNx === null) {
        await redisRequest(redis, `/del/${fpKey}`);
        return "duplicate";
      }
    } catch (err) {
      await redisRequest(redis, `/del/${fpKey}`).catch(() => undefined);
      throw err;
    }
    const lockKey = redisPathSegment(`${KEY_PREFIX}lock:fp:${fingerprint}`);
    await redisRequest(redis, `/del/${lockKey}`).catch(() => undefined);
  } else if (memoryClaims.has(fingerprint)) {
    /* claimed in memory */
  } else if (!memoryByFingerprint.has(fingerprint)) {
    /* memory-only path without prior claim is allowed for tests */
  }

  memoryByFingerprint.set(fingerprint, record);
  memoryByTxKey.set(txKey, record);
  memoryClaims.delete(fingerprint);
  return "saved";
}

export async function updateSettledOutput(
  fingerprint: string,
  output: Record<string, unknown>,
): Promise<void> {
  let rec = memoryByFingerprint.get(fingerprint);
  if (rec) {
    rec = { ...rec, output };
    memoryByFingerprint.set(fingerprint, rec);
  } else {
    const fresh = await getByFingerprint(fingerprint, { bypassMemory: true });
    if (!fresh) return;
    rec = { ...fresh, output };
    memoryByFingerprint.set(fingerprint, rec);
  }

  const redis = redisConfig();
  if (!redis) return;

  const fpKey = redisPathSegment(`${KEY_PREFIX}fp:${fingerprint}`);
  try {
    await redisRequest(
      redis,
      `/set/${fpKey}/${redisPathSegment(serializeRecord(rec))}?EX=${TTL_SECONDS}`,
    );
    const txKeys = [...memoryByTxKey.entries()].filter(([, v]) => v.fingerprint === fingerprint);
    for (const [txKey, txRec] of txKeys) {
      const txRedisKey = redisPathSegment(`${KEY_PREFIX}tx:${txKey}`);
      await redisRequest(
        redis,
        `/set/${txRedisKey}/${redisPathSegment(serializeRecord({ ...txRec, output }))}?EX=${TTL_SECONDS}`,
      );
    }
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) throw err;
    throw new ReplayStoreUnavailableError((err as Error).message);
  }
}