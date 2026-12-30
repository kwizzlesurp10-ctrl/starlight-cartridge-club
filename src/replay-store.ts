/**
 * Payment replay ledger: in-process by default; optional Upstash Redis REST
 * when SCC_UPSTASH_REDIS_REST_URL + SCC_UPSTASH_REDIS_REST_TOKEN are set.
 */

import { randomUUID } from "node:crypto";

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
  /** Client idempotency token bound on first successful settle or outputless recovery retry. */
  idempotencyKey?: string;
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
/** Hold settlement lock after on-chain settle when durable ledger write fails (blocks double-settle). */
export const POST_SETTLE_LOCK_HOLD_SECONDS = 60 * 60 * 24;
const TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days

const memoryByFingerprint = new Map<string, SettledRecord>();
const memoryByTxKey = new Map<string, SettledRecord>();
interface MemoryClaim {
  requestDigest: string;
  claimToken: string;
}

const memoryClaims = new Map<string, MemoryClaim>();

const EXTEND_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("expire", KEYS[1], ARGV[2])
else
  return 0
end
`;

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
end
return 0
`.trim();

/** Atomic idempotency-key bind on fingerprint record (cross-instance safe when Upstash is configured). */
const BIND_IDEM_LUA = `
local raw = redis.call('GET', KEYS[1])
if not raw then return {-1, ''} end
local rec = cjson.decode(raw)
if rec.idempotencyKey then
  if rec.idempotencyKey == ARGV[1] then return {1, raw} end
  return {2, ''}
end
if rec.output ~= nil then
  return {4, raw}
end
rec.idempotencyKey = ARGV[1]
local encoded = cjson.encode(rec)
redis.call('SET', KEYS[1], encoded, 'EX', tonumber(ARGV[2]))
if #KEYS >= 2 and KEYS[2] ~= nil and KEYS[2] ~= '' then
  redis.call('SET', KEYS[2], encoded, 'EX', tonumber(ARGV[2]))
end
return {0, encoded}
`.trim();

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.SCC_UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.SCC_UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

function redisPathSegment(segment: string): string {
  return encodeURIComponent(segment);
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
    throw new ReplayStoreUnavailableError(String(json.error || `Upstash HTTP ${res.status}`));
  }
  return json.result;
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
  | { status: "claimed"; claimToken: string }
  | { status: "settled"; record: SettledRecord }
  | { status: "in_flight" };

function newClaimToken(): string {
  return randomUUID();
}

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

  const claimToken = newClaimToken();

  const redis = redisConfig();
  if (redis) {
    const lockKey = `${KEY_PREFIX}lock:fp:${fingerprint}`;
    const lockKeyEncoded = redisPathSegment(lockKey);
    let lockAcquired = false;
    try {
      const nx = await redisRequest(
        redis,
        `/set/${lockKeyEncoded}/${redisPathSegment(claimToken)}?NX=true&EX=${LOCK_TTL_SECONDS}`,
      );
      if (nx === null) {
        const remote = await readFingerprintFromRedis(redis, fingerprint);
        if (remote) {
          memoryByFingerprint.set(fingerprint, remote);
          return { status: "settled", record: remote };
        }
        return { status: "in_flight" };
      }
      lockAcquired = true;
      const raced = await readFingerprintFromRedis(redis, fingerprint);
      if (raced) {
        memoryByFingerprint.set(fingerprint, raced);
        await releaseSettlementClaim(fingerprint, claimToken).catch(() => undefined);
        return { status: "settled", record: raced };
      }
      memoryClaims.set(fingerprint, { requestDigest, claimToken });
      return { status: "claimed", claimToken };
    } catch (err) {
      if (lockAcquired) {
        await releaseSettlementClaim(fingerprint, claimToken).catch(() => undefined);
      }
      if (err instanceof ReplayStoreUnavailableError) throw err;
      throw new ReplayStoreUnavailableError((err as Error).message);
    }
  }

  memoryClaims.set(fingerprint, { requestDigest, claimToken });
  return { status: "claimed", claimToken };
}

/** Extend Redis lock TTL when settle succeeded but ledger write failed (prevents double-settle). */
export async function extendSettlementLock(
  fingerprint: string,
  claimToken: string | undefined,
  seconds: number,
): Promise<void> {
  if (!claimToken || seconds <= 0) return;
  const redis = redisConfig();
  if (!redis) return;
  try {
    const lockKey = `${KEY_PREFIX}lock:fp:${fingerprint}`;
    await redisCommand(redis, [
      "EVAL",
      EXTEND_LOCK_LUA,
      "1",
      lockKey,
      claimToken,
      String(Math.min(Math.floor(seconds), TTL_SECONDS)),
    ]);
  } catch {
    /* best-effort */
  }
}

export async function releaseSettlementClaim(
  fingerprint: string,
  claimToken?: string,
): Promise<void> {
  const local = memoryClaims.get(fingerprint);
  if (local) {
    if (!claimToken || local.claimToken === claimToken) {
      memoryClaims.delete(fingerprint);
    }
  }

  const redis = redisConfig();
  if (!redis || !claimToken) return;
  try {
    const lockKey = `${KEY_PREFIX}lock:fp:${fingerprint}`;
    await redisCommand(redis, ["EVAL", RELEASE_LOCK_LUA, "1", lockKey, claimToken]);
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

function preserveCachedOutput(fingerprint: string, record: SettledRecord): SettledRecord {
  if (record.output !== undefined) return record;
  const mem = memoryByFingerprint.get(fingerprint);
  if (mem?.output !== undefined) {
    return { ...record, output: mem.output };
  }
  return record;
}

/** Persist settled receipt after on-chain settle when NX save failed (cross-instance recovery). */
export async function upsertSettledReceipt(
  fingerprint: string,
  txKey: string,
  record: SettledRecord,
): Promise<boolean> {
  const merged = preserveCachedOutput(fingerprint, record);
  memoryRecordSettled(fingerprint, txKey, merged);

  const redis = redisConfig();
  if (!redis) return true;

  try {
    const payload = serializeRecord(merged);
    const fpKey = redisPathSegment(`${KEY_PREFIX}fp:${fingerprint}`);
    const txRedisKey = redisPathSegment(`${KEY_PREFIX}tx:${txKey}`);
    const encodedPayload = redisPathSegment(payload);
    await redisRequest(redis, `/set/${fpKey}/${encodedPayload}?EX=${TTL_SECONDS}`);
    await redisRequest(redis, `/set/${txRedisKey}/${encodedPayload}?EX=${TTL_SECONDS}`);
    return true;
  } catch {
    return false;
  }
}

export type BindIdempotencyKeyResult = "bound" | "already" | "mismatch" | "not_found";

export function getIdempotencyBindBackend(): string {
  return redisConfig() ? "memory+atomic_redis" : "memory";
}

function txKeyForFingerprint(fingerprint: string): string | undefined {
  for (const [txK, v] of memoryByTxKey.entries()) {
    if (v.fingerprint === fingerprint) return txK;
  }
  return undefined;
}

function applyRecordToMemory(fingerprint: string, record: SettledRecord): void {
  memoryByFingerprint.set(fingerprint, record);
  for (const [txK, v] of memoryByTxKey.entries()) {
    if (v.fingerprint === fingerprint) {
      memoryByTxKey.set(txK, record);
    }
  }
}

function syncFreshRecordToMemory(fingerprint: string, fresh: SettledRecord): SettledRecord {
  const merged = preserveCachedOutput(fingerprint, fresh);
  applyRecordToMemory(fingerprint, merged);
  return merged;
}

/** Re-read Upstash and merge into memory (preserves local cached output). */
export async function refreshSettledRecordForIdempotency(
  fingerprint: string,
): Promise<SettledRecord | null> {
  if (!redisConfig()) return null;
  try {
    const fresh = await getByFingerprint(fingerprint, { bypassMemory: true });
    if (!fresh) return null;
    return syncFreshRecordToMemory(fingerprint, fresh);
  } catch {
    return null;
  }
}

async function writeBoundRecordToRedis(fingerprint: string, record: SettledRecord): Promise<void> {
  const redis = redisConfig();
  if (!redis) return;
  const txK = txKeyForFingerprint(fingerprint);
  if (!txK) return;
  const payload = serializeRecord(record);
  const fpKey = redisPathSegment(`${KEY_PREFIX}fp:${fingerprint}`);
  const txRedisKey = redisPathSegment(`${KEY_PREFIX}tx:${txK}`);
  const encodedPayload = redisPathSegment(payload);
  await redisRequest(redis, `/set/${fpKey}/${encodedPayload}?EX=${TTL_SECONDS}`);
  await redisRequest(redis, `/set/${txRedisKey}/${encodedPayload}?EX=${TTL_SECONDS}`);
}

/** Bind idempotency key on first outputless recovery retry; reject conflicting keys. */
export async function bindIdempotencyKeyIfUnset(
  fingerprint: string,
  idempotencyKey: string,
): Promise<BindIdempotencyKeyResult> {
  const trimmed = idempotencyKey.trim();
  if (!trimmed) return "mismatch";

  let rec = memoryByFingerprint.get(fingerprint);
  if (!rec) {
    try {
      rec = (await getByFingerprint(fingerprint, { bypassMemory: true })) ?? undefined;
    } catch {
      rec = memoryByFingerprint.get(fingerprint);
    }
  }
  if (!rec) return "not_found";

  if (rec.idempotencyKey) {
    if (rec.idempotencyKey === trimmed) return "already";
    const redisCfg = redisConfig();
    if (redisCfg) {
      try {
        const fresh = await getByFingerprint(fingerprint, { bypassMemory: true });
        if (fresh?.idempotencyKey) {
          const merged = syncFreshRecordToMemory(fingerprint, fresh);
          if (merged.idempotencyKey === trimmed) return "already";
          return "mismatch";
        }
      } catch {
        /* fall through to local mismatch */
      }
    }
    return "mismatch";
  }

  const bindInMemory = (): void => {
    const next = preserveCachedOutput(fingerprint, {
      ...rec,
      idempotencyKey: trimmed,
    });
    applyRecordToMemory(fingerprint, next);
  };

  const redis = redisConfig();
  if (!redis) {
    bindInMemory();
    return "bound";
  }

  try {
    const fpKey = `${KEY_PREFIX}fp:${fingerprint}`;
    const txK = txKeyForFingerprint(fingerprint);
    const txRedisKey = txK ? `${KEY_PREFIX}tx:${txK}` : "";
    const evalCmd = txRedisKey
      ? ["EVAL", BIND_IDEM_LUA, "2", fpKey, txRedisKey, trimmed, String(TTL_SECONDS)]
      : ["EVAL", BIND_IDEM_LUA, "1", fpKey, trimmed, String(TTL_SECONDS)];
    const result = (await redisCommand(redis, evalCmd)) as [number, string] | number[];

    const code = Array.isArray(result) ? Number(result[0]) : -3;
    const encoded = Array.isArray(result) && typeof result[1] === "string" ? result[1] : "";

    if (code === 2) {
      try {
        const fresh = await getByFingerprint(fingerprint, { bypassMemory: true });
        if (fresh) {
          syncFreshRecordToMemory(fingerprint, fresh);
        }
      } catch {
        /* keep local record when refresh fails — caller still gets mismatch */
      }
      return "mismatch";
    }
    if (code === 4 && encoded) {
      const parsed = parseRecord(encoded);
      if (!parsed) return "not_found";
      const next = preserveCachedOutput(fingerprint, { ...parsed, idempotencyKey: trimmed });
      try {
        await writeBoundRecordToRedis(fingerprint, next);
      } catch {
        bindInMemory();
        return "bound";
      }
      applyRecordToMemory(fingerprint, next);
      return "bound";
    }
    if (code === -1) return "not_found";
    if (code === 1 || code === 0) {
      if (code === 0 && !encoded) return "not_found";
      bindInMemory();
      return code === 1 ? "already" : "bound";
    }
  } catch {
    /* memory bind on this instance is enough for same-instance retries */
    bindInMemory();
    return "bound";
  }
  return "not_found";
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
  claimToken?: string,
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
    await releaseSettlementClaim(fingerprint, claimToken ?? memoryClaims.get(fingerprint)?.claimToken);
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