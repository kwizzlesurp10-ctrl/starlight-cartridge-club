import { createHash, createPrivateKey, randomBytes, sign as cryptoSign } from "node:crypto";
import { PAID_STARTER_TOOLS, FREE_DISCOVERY_TOOLS, type StarlightToolSpec } from "./catalog.ts";
import { isRetiredPayTo, type RuntimeConfig } from "./config.ts";
import {
  bindIdempotencyKeyIfUnset,
  claimSettlementFingerprint,
  refreshSettledRecordForIdempotency,
  clearReplayStore as clearReplayStoreImpl,
  extendSettlementLock,
  getIdempotencyBindBackend as replayIdempotencyBindBackend,
  getByFingerprint,
  getByTxKey,
  memoryRecordSettled,
  POST_SETTLE_LOCK_HOLD_SECONDS,
  releaseSettlementClaim,
  ReplayStoreUnavailableError,
  replayStoreBackend,
  saveSettled,
  updateSettledOutput,
  upsertSettledReceipt,
  type SettledRecord,
  type SettlementReceipt,
} from "./replay-store.ts";
import { fingerprintPrefix, logObservability } from "./observability.ts";
import { recordSettlementEntry } from "./settlement-feed.ts";
import { canonicalJson } from "./tools/canonical.ts";

export type { SettlementReceipt };

export interface PaymentAccept {
  scheme: "exact";
  network: string;
  amount: string;
  asset: string;
  payTo: string;
  maxTimeoutSeconds: number;
  extra: { name: "USD Coin"; version: "2" };
}

export interface PaymentRequired {
  x402Version: 2;
  error: "PAYMENT_REQUIRED";
  accepts: PaymentAccept[];
  resource: {
    url: string;
    description: string;
    mimeType: "application/json";
    serviceName: string;
    tags: string[];
  };
  extensions: {
    bazaar: {
      info: Record<string, unknown>;
      schema: Record<string, unknown>;
    };
  };
}

export type PaymentCheckResult =
  | {
      kind: "ok";
      receipt: SettlementReceipt;
      idempotentReplay: boolean;
      cachedOutput?: Record<string, unknown>;
      fingerprint: string;
    }
  | {
      kind: "error";
      httpStatus: 402 | 403 | 409 | 502;
      code: string;
      message: string;
    };

export function clearReplayStore(): void {
  clearReplayStoreImpl();
}

function idempotencyKeyRequiredResult(): Extract<PaymentCheckResult, { kind: "error" }> {
  return {
    kind: "error",
    httpStatus: 409,
    code: "IDEMPOTENCY_KEY_REQUIRED",
    message:
      "Idempotency-Key header is required to retry a settled authorization with the same request body.",
  };
}

function idempotencyKeyMismatchResult(): Extract<PaymentCheckResult, { kind: "error" }> {
  return {
    kind: "error",
    httpStatus: 409,
    code: "IDEMPOTENCY_KEY_MISMATCH",
    message:
      "Idempotency-Key does not match the key bound to this settled play — use the original key or mint fresh payment.",
  };
}

function checkStoredIdempotencyKey(
  existing: SettledRecord,
  requestDigest: string,
  idempotencyKey: string | undefined,
): Extract<PaymentCheckResult, { kind: "error" }> | null {
  if (existing.requestDigest !== requestDigest) return null;
  const trimmed = idempotencyKey?.trim();
  if (!trimmed) return idempotencyKeyRequiredResult();
  const stored = existing.idempotencyKey?.trim();
  if (stored && stored !== trimmed) return idempotencyKeyMismatchResult();
  return null;
}

async function idempotencyKeyAllowsReplay(
  fingerprint: string,
  existing: SettledRecord,
  requestDigest: string,
  idempotencyKey: string | undefined,
): Promise<Extract<PaymentCheckResult, { kind: "error" }> | null> {
  const first = checkStoredIdempotencyKey(existing, requestDigest, idempotencyKey);
  if (!first || first.code !== "IDEMPOTENCY_KEY_MISMATCH") return first;
  const reconciled = await refreshSettledRecordForIdempotency(fingerprint);
  if (!reconciled) return first;
  return checkStoredIdempotencyKey(reconciled, requestDigest, idempotencyKey);
}

async function allowOutputlessIdempotentReplay(
  fingerprint: string,
  idempotencyKey: string,
): Promise<Extract<PaymentCheckResult, { kind: "error" }> | null> {
  try {
    const bind = await bindIdempotencyKeyIfUnset(fingerprint, idempotencyKey);
    if (bind === "mismatch") return idempotencyKeyMismatchResult();
    if (bind === "not_found") {
      return {
        kind: "error",
        httpStatus: 409,
        code: "SETTLEMENT_IN_PROGRESS",
        message:
          "This authorization is still being settled on another cabinet instance — retry with the same Idempotency-Key shortly.",
      };
    }
    return null;
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) {
      return {
        kind: "error",
        httpStatus: 502,
        code: err.code,
        message: "Payment replay ledger is unavailable — cannot confirm idempotent replay.",
      };
    }
    throw err;
  }
}

export async function cacheSettledOutput(
  fingerprint: string,
  output: Record<string, unknown>,
): Promise<void> {
  await updateSettledOutput(fingerprint, output);
}

export function getReplayLedgerBackend(): string {
  return replayStoreBackend();
}

export function getIdempotencyBindBackend(): string {
  return replayIdempotencyBindBackend();
}

export function buildPaymentRequired(opts: {
  config: RuntimeConfig;
  tool: StarlightToolSpec;
  transport: "http" | "mcp" | "a2a";
}): PaymentRequired {
  const { config, tool, transport } = opts;
  const resourceUrl =
    transport === "mcp"
      ? `mcp://tool/${tool.toolName}`
      : transport === "a2a"
        ? `${config.publicBaseUrl}/a2a#${tool.a2aSkillId}`
        : `${config.publicBaseUrl}${tool.httpPath}`;

  const bazaarInfo =
    transport === "mcp"
      ? {
          toolName: tool.toolName,
          description: tool.description.slice(0, 500),
          transport: "streamable-http",
          input: tool.inputExample,
          output: { type: "json", example: tool.outputExample },
        }
      : {
          input: {
            type: "http",
            method: "POST",
            bodyType: "json",
            body: tool.inputExample,
          },
          output: {
            type: "json",
            example: tool.outputExample,
          },
        };

  return {
    x402Version: 2,
    error: "PAYMENT_REQUIRED",
    accepts: [
      {
        scheme: "exact",
        network: config.network,
        amount: String(tool.microUsd),
        asset: config.asset,
        payTo: config.payTo,
        maxTimeoutSeconds: 60,
        extra: { name: "USD Coin", version: "2" },
      },
    ],
    resource: {
      url: resourceUrl,
      description: tool.description.slice(0, 500),
      mimeType: "application/json",
      serviceName: tool.serviceName.slice(0, 32),
      tags: tool.tags.slice(0, 5),
    },
    extensions: {
      bazaar: {
        info: bazaarInfo,
        schema: {
          input: tool.inputSchema,
          output: tool.outputSchema,
        },
      },
    },
  };
}

export function encodeBase64Json(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
}

export function decodePaymentHeader(raw: string | undefined): unknown | null {
  if (!raw || !raw.trim()) return null;
  const trimmed = raw.trim();
  try {
    const jsonStr = trimmed.startsWith("{")
      ? trimmed
      : Buffer.from(trimmed, "base64").toString("utf8");
    return JSON.parse(jsonStr);
  } catch {
    return null;
  }
}

export function buildWellKnownX402(config: RuntimeConfig): Record<string, unknown> {
  const resources = PAID_STARTER_TOOLS.map(
    (t) => `${config.publicBaseUrl}${t.httpPath}`,
  );

  const resource_details = [
    ...FREE_DISCOVERY_TOOLS.map((t) => ({
      call_id: t.callId,
      tool_name: t.toolName,
      url: `${config.publicBaseUrl}${t.httpPath}`,
      method: "GET",
      price: "free",
      price_usdc: "0",
      amount: "0",
      sparks: 0,
      tokens: "0.00",
      zone: t.zone,
      affinity: t.affinity,
      timing: t.timing,
      min_rank_tier: t.minRankTier,
      description: t.description,
    })),
    ...PAID_STARTER_TOOLS.map((t) => ({
      call_id: t.callId,
      tool_name: t.toolName,
      url: `${config.publicBaseUrl}${t.httpPath}`,
      sample_url: `${config.publicBaseUrl}${t.samplePath}`,
      method: "POST",
      get_402_supported: true,
      price: t.usdFormatted,
      price_usdc: (t.microUsd / 1_000_000).toFixed(6),
      amount: String(t.microUsd),
      sparks: t.sparks,
      tokens: t.tokensFormatted,
      zone: t.zone,
      affinity: t.affinity,
      timing: t.timing,
      min_rank_tier: t.minRankTier,
      description: t.description,
    })),
  ];

  const items = PAID_STARTER_TOOLS.map((t) => ({
    resource: `${config.publicBaseUrl}${t.httpPath}`,
    type: "http",
    x402Version: 2,
    accepts: [
      {
        scheme: "exact",
        network: config.network,
        asset: config.asset,
        amount: String(t.microUsd),
        price: t.usdFormatted,
        payTo: config.payTo,
      },
    ],
    description: t.description,
    mimeType: "application/json",
  }));

  return {
    version: 1,
    x402_version: 2,
    x402Version: 2,
    service: config.serviceName,
    slug: config.slug,
    service_version: config.version,
    base_url: config.publicBaseUrl,
    networks: [config.network],
    asset: config.asset,
    payTo: config.payTo,
    unit_system: {
      spark_micro_usd: 500,
      token_sparks: 20,
      token_micro_usd: 10000,
    },
    resources,
    resource_details,
    items,
  };
}

const PKCS8_ED25519_PREFIX = Buffer.from(
  "302e020100300506032b657004220420",
  "hex",
);

function generateCdpJwt(opts: {
  apiKeyId: string;
  apiKeySecret: string;
  method: string;
  host: string;
  path: string;
}): string {
  const raw = Buffer.from(opts.apiKeySecret, "base64");
  const der = Buffer.concat([PKCS8_ED25519_PREFIX, raw.subarray(0, 32)]);
  const key = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const now = Math.floor(Date.now() / 1000);
  const header = {
    alg: "EdDSA",
    typ: "JWT",
    kid: opts.apiKeyId,
    nonce: randomBytes(16).toString("hex"),
  };
  const payload = {
    sub: opts.apiKeyId,
    iss: "cdp",
    aud: ["cdp_service"],
    nbf: now,
    exp: now + 120,
    uri: `${opts.method} ${opts.host}${opts.path}`,
  };
  const h64 = Buffer.from(JSON.stringify(header)).toString("base64url");
  const p64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = cryptoSign(null, Buffer.from(`${h64}.${p64}`), key).toString("base64url");
  return `${h64}.${p64}.${sig}`;
}

function buildFacilitatorHeaders(
  config: RuntimeConfig,
  method: string,
  suffix: string,
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (
    config.facilitatorKind === "cdp" &&
    config.cdpApiKeyId &&
    config.cdpApiKeySecret
  ) {
    const parsed = new URL(config.facilitatorUrl);
    const fullPath = `${parsed.pathname.replace(/\/$/, "")}${suffix}`;
    headers.Authorization = `Bearer ${generateCdpJwt({
      apiKeyId: config.cdpApiKeyId,
      apiKeySecret: config.cdpApiKeySecret,
      method,
      host: parsed.host,
      path: fullPath,
    })}`;
  }
  return headers;
}

function extractPaymentFingerprint(paymentObj: Record<string, unknown>): string {
  const inner =
    paymentObj.payload && typeof paymentObj.payload === "object"
      ? (paymentObj.payload as Record<string, unknown>)
      : paymentObj;
  const sig = typeof inner.signature === "string" ? inner.signature : "";
  const auth =
    inner.authorization && typeof inner.authorization === "object"
      ? (inner.authorization as Record<string, unknown>)
      : {};
  const nonce = typeof auth.nonce === "string" ? auth.nonce : "";
  const from = typeof auth.from === "string" ? auth.from : "";
  const basis = sig || nonce ? `${from}:${nonce}:${sig}` : canonicalJson(paymentObj);
  return createHash("sha256").update(basis, "utf8").digest("hex");
}

function extractAuthorization(paymentObj: Record<string, unknown>): Record<string, unknown> {
  const inner =
    paymentObj.payload && typeof paymentObj.payload === "object"
      ? (paymentObj.payload as Record<string, unknown>)
      : paymentObj;
  return inner.authorization && typeof inner.authorization === "object"
    ? (inner.authorization as Record<string, unknown>)
    : {};
}

function extractAuthorizationValue(paymentObj: Record<string, unknown>): string | null {
  const auth = extractAuthorization(paymentObj);
  if (auth.value === undefined || auth.value === null) return null;
  const v = String(auth.value).trim();
  return v ? v : null;
}

function assertSufficientPaymentAmount(
  paymentObj: Record<string, unknown>,
  requiredAmount: string,
): PaymentCheckResult | null {
  const valueStr = extractAuthorizationValue(paymentObj);
  if (!valueStr) return null;
  try {
    if (BigInt(valueStr) < BigInt(requiredAmount)) {
      return {
        kind: "error",
        httpStatus: 402,
        code: "INSUFFICIENT_PAYMENT_AMOUNT",
        message: `Authorized amount ${valueStr} µUSD is below required ${requiredAmount} µUSD.`,
      };
    }
  } catch {
    return {
      kind: "error",
      httpStatus: 402,
      code: "INVALID_PAYMENT_AMOUNT",
      message: "Payment authorization value must be a valid integer micro-USD amount.",
    };
  }
  return null;
}

function assertExcessPaymentAmount(
  paymentObj: Record<string, unknown>,
  requiredAmount: string,
): PaymentCheckResult | null {
  const valueStr = extractAuthorizationValue(paymentObj);
  if (!valueStr) return null;
  try {
    if (BigInt(valueStr) > BigInt(requiredAmount)) {
      return {
        kind: "error",
        httpStatus: 402,
        code: "EXCESS_PAYMENT_AMOUNT",
        message: `Authorized amount ${valueStr} µUSD exceeds required ${requiredAmount} µUSD — split-quarter expects an exact cabinet quote.`,
      };
    }
  } catch {
    return null;
  }
  return null;
}

function extractTargetPayTo(paymentObj: Record<string, unknown>): string | null {
  const auth = extractAuthorization(paymentObj);
  if (typeof auth.to === "string" && auth.to.trim()) return auth.to.trim();
  if (typeof paymentObj.payTo === "string" && paymentObj.payTo.trim()) {
    return paymentObj.payTo.trim();
  }
  return null;
}

export interface PaymentPreflightCheck {
  id: string;
  pass: boolean;
  code?: string;
  message: string;
}

export interface PaymentPreflightResult {
  ready: boolean;
  checks: PaymentPreflightCheck[];
  fingerprint_prefix?: string;
  expected_amount_micro_usd: string;
  expected_pay_to: string;
  transport: "http" | "mcp" | "a2a";
}

/** Offline lint — same payTo/amount rules as verifyAndSettlePayment without facilitator or replay ledger I/O. */
export function preflightPaymentPayload(opts: {
  config: RuntimeConfig;
  tool: StarlightToolSpec;
  payment: unknown;
  transport: "http" | "mcp" | "a2a";
  /** When "exact", reject authorization.value above the cabinet quote (split-quarter dual lint). */
  amountPolicy?: "minimum" | "exact";
}): PaymentPreflightResult {
  const { config, tool, payment, transport, amountPolicy = "minimum" } = opts;
  const requirement = buildPaymentRequired({ config, tool, transport }).accepts[0];
  const expectedPayTo = requirement.payTo.trim().toLowerCase();
  const checks: PaymentPreflightCheck[] = [];

  const push = (id: string, pass: boolean, message: string, code?: string): void => {
    checks.push({ id, pass, message, ...(code ? { code } : {}) });
  };

  if (isRetiredPayTo(config.payTo, config)) {
    push("booth_payto", false, "Configured payTo is retired.", "BOOTH_RETIRED");
    return {
      ready: false,
      checks,
      expected_amount_micro_usd: requirement.amount,
      expected_pay_to: requirement.payTo,
      transport,
    };
  }

  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    push(
      "payload_shape",
      false,
      "Payment must be a JSON object (x402 v2 PaymentPayload).",
      "INVALID_PAYMENT_PAYLOAD",
    );
    return {
      ready: false,
      checks,
      expected_amount_micro_usd: requirement.amount,
      expected_pay_to: requirement.payTo,
      transport,
    };
  }

  const paymentObj = payment as Record<string, unknown>;
  push("payload_shape", true, "Payment payload is a JSON object.");

  const targetPayTo = extractTargetPayTo(paymentObj);
  if (!targetPayTo) {
    push("auth_to", false, "Missing authorization.to (or top-level payTo).", "MISSING_PAYTO");
  } else if (isRetiredPayTo(targetPayTo, config)) {
    push("auth_to", false, "Target payTo address is retired.", "BOOTH_RETIRED");
  } else if (targetPayTo.trim().toLowerCase() !== expectedPayTo) {
    push(
      "auth_to",
      false,
      `payTo must be ${requirement.payTo} for this cabinet.`,
      "PAYTO_MISMATCH",
    );
  } else {
    push("auth_to", true, `payTo matches cabinet requirement (${requirement.payTo}).`);
  }

  const valueStr = extractAuthorizationValue(paymentObj);
  if (!valueStr) {
    push("auth_value", false, "Missing authorization.value.", "MISSING_PAYMENT_AMOUNT");
  } else {
    const insufficient = assertSufficientPaymentAmount(paymentObj, requirement.amount);
    if (insufficient?.kind === "error") {
      push("auth_value", false, insufficient.message, insufficient.code);
    } else if (amountPolicy === "exact") {
      const excess = assertExcessPaymentAmount(paymentObj, requirement.amount);
      if (excess?.kind === "error") {
        push("auth_value", false, excess.message, excess.code);
      } else {
        push(
          "auth_value",
          true,
          `authorization.value ${valueStr} matches required ${requirement.amount} µUSD exactly.`,
        );
      }
    } else {
      push(
        "auth_value",
        true,
        `authorization.value ${valueStr} meets required ${requirement.amount} µUSD.`,
      );
    }
  }

  const fingerprint = extractPaymentFingerprint(paymentObj);
  push(
    "fingerprint",
    true,
    `Replay fingerprint prefix ${fingerprintPrefix(fingerprint)} (no settlement attempted).`,
  );

  const ready = checks.every((c) => c.pass);
  return {
    ready,
    checks,
    fingerprint_prefix: fingerprintPrefix(fingerprint),
    expected_amount_micro_usd: requirement.amount,
    expected_pay_to: requirement.payTo,
    transport,
  };
}

export async function verifyAndSettlePayment(opts: {
  config: RuntimeConfig;
  tool: StarlightToolSpec;
  payment: unknown;
  requestDigest: string;
  idempotencyKey?: string;
  transport: "http" | "mcp" | "a2a";
}): Promise<PaymentCheckResult> {
  const { config, tool, payment, requestDigest, idempotencyKey, transport } = opts;

  if (isRetiredPayTo(config.payTo, config)) {
    return {
      kind: "error",
      httpStatus: 403,
      code: "BOOTH_RETIRED",
      message: "BOOTH RETIRED — ACCESS REFUSED (configured payTo is on the retired-wallet blocklist).",
    };
  }

  if (!payment || typeof payment !== "object" || Array.isArray(payment)) {
    return {
      kind: "error",
      httpStatus: 402,
      code: "INVALID_PAYMENT_PAYLOAD",
      message: "Payment header must decode to a valid x402 v2 PaymentPayload JSON object.",
    };
  }

  const paymentObj = payment as Record<string, unknown>;
  const requirement = buildPaymentRequired({ config, tool, transport }).accepts[0];
  const expectedPayTo = requirement.payTo.trim().toLowerCase();

  const targetPayTo = extractTargetPayTo(paymentObj);
  if (targetPayTo && isRetiredPayTo(targetPayTo, config)) {
    return {
      kind: "error",
      httpStatus: 403,
      code: "BOOTH_RETIRED",
      message: "BOOTH RETIRED — ACCESS REFUSED (target payTo address is retired).",
    };
  }
  if (targetPayTo && targetPayTo.trim().toLowerCase() !== expectedPayTo) {
    return {
      kind: "error",
      httpStatus: 402,
      code: "PAYTO_MISMATCH",
      message: `Payment authorization payTo does not match this cabinet's requirement (${requirement.payTo}).`,
    };
  }

  const insufficient = assertSufficientPaymentAmount(paymentObj, requirement.amount);
  if (insufficient) return insufficient;

  const fingerprint = extractPaymentFingerprint(paymentObj);

  let existing: Awaited<ReturnType<typeof getByFingerprint>>;
  try {
    existing = await getByFingerprint(fingerprint);
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) {
      logObservability({
        event: "replay_ledger_unavailable",
        code: err.code,
        tool: tool.toolName,
        transport,
        message: err.message.slice(0, 200),
      });
      return {
        kind: "error",
        httpStatus: 502,
        code: err.code,
        message: "Payment replay ledger is unavailable — settlement refused (fail-closed). Retry shortly.",
      };
    }
    throw err;
  }

  if (existing) {
    if (existing.requestDigest === requestDigest) {
      const idemBlock = await idempotencyKeyAllowsReplay(
        fingerprint,
        existing,
        requestDigest,
        idempotencyKey,
      );
      if (idemBlock) return idemBlock;
      const trimmedKey = idempotencyKey!.trim();
      const settledRecord =
        (await getByFingerprint(fingerprint)) ?? existing;

      if (settledRecord.output) {
        return {
          kind: "ok",
          receipt: settledRecord.receipt,
          idempotentReplay: true,
          cachedOutput: settledRecord.output,
          fingerprint,
        };
      }
      try {
        const refreshed = await getByFingerprint(fingerprint, { bypassMemory: true });
        if (refreshed?.output && refreshed.requestDigest === requestDigest) {
          const refreshBlock = await idempotencyKeyAllowsReplay(
            fingerprint,
            refreshed,
            requestDigest,
            idempotencyKey,
          );
          if (refreshBlock) return refreshBlock;
          return {
            kind: "ok",
            receipt: refreshed.receipt,
            idempotentReplay: true,
            cachedOutput: refreshed.output,
            fingerprint,
          };
        }
      } catch (err) {
        if (err instanceof ReplayStoreUnavailableError) {
          return {
            kind: "error",
            httpStatus: 502,
            code: err.code,
            message: "Payment replay ledger is unavailable — cannot confirm idempotent replay.",
          };
        }
        throw err;
      }
      if (settledRecord.receipt) {
        const outputlessBlock = await allowOutputlessIdempotentReplay(fingerprint, trimmedKey);
        if (outputlessBlock) return outputlessBlock;
        return {
          kind: "ok",
          receipt: settledRecord.receipt,
          idempotentReplay: true,
          fingerprint,
        };
      }
      return {
        kind: "error",
        httpStatus: 409,
        code: "SETTLEMENT_IN_PROGRESS",
        message:
          "This authorization is still being settled on another cabinet instance — retry with the same Idempotency-Key shortly.",
      };
    }
    logObservability({
      event: "settlement_replay_rejected",
      code: "TAP_CODE_ALREADY_PUNCHED",
      tool: tool.toolName,
      transport,
      fingerprintPrefix: fingerprintPrefix(fingerprint),
    });
    return {
      kind: "error",
      httpStatus: 409,
      code: "TAP_CODE_ALREADY_PUNCHED",
      message:
        "TAP-CODE ALREADY PUNCHED — DUPLICATE REJECTED. This payment authorization was already settled; mint a fresh payment signature for a new play.",
    };
  }

  let claim: Awaited<ReturnType<typeof claimSettlementFingerprint>>;
  try {
    claim = await claimSettlementFingerprint(fingerprint, requestDigest);
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) {
      return {
        kind: "error",
        httpStatus: 502,
        code: err.code,
        message: "Payment replay ledger is unavailable — settlement refused (fail-closed).",
      };
    }
    throw err;
  }

  if (claim.status === "settled") {
    const rec = claim.record;
    if (rec.requestDigest === requestDigest) {
      const idemBlock = await idempotencyKeyAllowsReplay(
        fingerprint,
        rec,
        requestDigest,
        idempotencyKey,
      );
      if (idemBlock) return idemBlock;
      const trimmedKey = idempotencyKey!.trim();
      if (rec.output) {
        return {
          kind: "ok",
          receipt: rec.receipt,
          idempotentReplay: true,
          cachedOutput: rec.output,
          fingerprint,
        };
      }
      const outputlessBlock = await allowOutputlessIdempotentReplay(fingerprint, trimmedKey);
      if (outputlessBlock) return outputlessBlock;
      return {
        kind: "ok",
        receipt: rec.receipt,
        idempotentReplay: true,
        fingerprint,
      };
    }
    return {
      kind: "error",
      httpStatus: 409,
      code: "TAP_CODE_ALREADY_PUNCHED",
      message: "TAP-CODE ALREADY PUNCHED — DUPLICATE REJECTED.",
    };
  }
  if (claim.status === "in_flight") {
    return {
      kind: "error",
      httpStatus: 409,
      code: "SETTLEMENT_IN_PROGRESS",
      message: "Another play is settling this authorization right now — retry shortly.",
    };
  }

  const claimToken = claim.status === "claimed" ? claim.claimToken : undefined;

  const abortClaim = (opts?: { settledOnChain?: boolean }): void => {
    if (opts?.settledOnChain) return;
    void releaseSettlementClaim(fingerprint, claimToken);
  };

  const buildSettledRecord = (receipt: SettlementReceipt): SettledRecord => {
    const record: SettledRecord = { fingerprint, requestDigest, receipt };
    const trimmed = idempotencyKey?.trim();
    if (trimmed) record.idempotencyKey = trimmed;
    return record;
  };

  const persistSettled = async (
    txKey: string,
    receipt: SettlementReceipt,
  ): Promise<PaymentCheckResult> => {
    const record = buildSettledRecord(receipt);
    const saveResult = await saveSettled(
      fingerprint,
      txKey,
      record,
      claimToken,
    );
    if (saveResult === "duplicate") {
      abortClaim();
      return {
        kind: "error",
        httpStatus: 409,
        code: "TAP_CODE_ALREADY_PUNCHED",
        message: "Duplicate settlement detected while recording replay ledger.",
      };
    }
    logObservability({
      event: "settlement_success",
      tool: tool.toolName,
      transport,
      amountMicroUsd: requirement.amount,
      facilitator: receipt.facilitator,
      fingerprintPrefix: fingerprintPrefix(fingerprint),
    });
    try {
      await recordSettlementEntry({
        callId: tool.callId,
        toolName: tool.toolName,
        displayName: tool.displayName,
        amountMicroUsd: requirement.amount,
        transport,
        settledAt: receipt.settledAt,
      });
    } catch {
      /* feed is best-effort */
    }
    return { kind: "ok", receipt, idempotentReplay: false, fingerprint };
  };

  const finalizeSettledOnChain = async (
    txKey: string,
    receipt: SettlementReceipt,
  ): Promise<PaymentCheckResult> => {
    try {
      return await persistSettled(txKey, receipt);
    } catch (storeErr) {
      const record = buildSettledRecord(receipt);
      const upserted = await upsertSettledReceipt(fingerprint, txKey, record);
      if (upserted) {
        await releaseSettlementClaim(fingerprint, claimToken);
      } else {
        memoryRecordSettled(fingerprint, txKey, record);
        void extendSettlementLock(
          fingerprint,
          claimToken,
          POST_SETTLE_LOCK_HOLD_SECONDS,
        );
      }
      return handleReplayStoreError(storeErr, { settledOnChain: true });
    }
  };

  const handleReplayStoreError = (
    err: unknown,
    opts?: { settledOnChain?: boolean },
  ): PaymentCheckResult => {
    abortClaim(opts);
    const storeErr =
      err instanceof ReplayStoreUnavailableError
        ? err
        : new ReplayStoreUnavailableError((err as Error).message);
    const message = opts?.settledOnChain
      ? "Payment settled on-chain but replay ledger write failed — retry with the same Idempotency-Key (do not re-sign)."
      : "Payment replay ledger is unavailable — settlement refused (fail-closed).";
    return {
      kind: "error",
      httpStatus: 502,
      code: storeErr.code,
      message,
    };
  };

  // Explicit opt-in Demo/Test verifier (strictly OFF unless SCC_DEMO_MODE=true)
  if (config.demoMode && paymentObj.demoToken === config.demoBearerSecret) {
    const auth = extractAuthorization(paymentObj);
    const payer =
      typeof auth.from === "string" && auth.from
        ? auth.from
        : "0xDemoPlayer000000000000000000000000000402";
    const txHash = `0x${createHash("sha256")
      .update(`demo:${fingerprint}:${tool.toolName}`)
      .digest("hex")}`;

    const txKey = `${config.network}::${txHash}`;
    const receipt: SettlementReceipt = {
      success: true,
      network: config.network,
      transaction: txHash,
      payer,
      amount: requirement.amount,
      payTo: config.payTo,
      settledAt: new Date().toISOString(),
      facilitator: "demo-local",
    };

    try {
      if (await getByTxKey(txKey)) {
        abortClaim();
        return {
          kind: "error",
          httpStatus: 409,
          code: "TAP_CODE_ALREADY_PUNCHED",
          message: "Settlement (network, txHash) already recorded.",
        };
      }
    } catch (storeErr) {
      try {
        return await persistSettled(txKey, receipt);
      } catch {
        return finalizeSettledOnChain(txKey, receipt);
      }
    }

    return finalizeSettledOnChain(txKey, receipt);
  }

  // Live x402 v2 Facilitator verify + settle
  const baseUrl = config.facilitatorUrl.replace(/\/$/, "");
  const body = JSON.stringify({
    x402Version: 2,
    paymentPayload: paymentObj,
    paymentRequirements: requirement,
  });

  try {
    const verifyRes = await fetch(`${baseUrl}/verify`, {
      method: "POST",
      headers: buildFacilitatorHeaders(config, "POST", "/verify"),
      body,
    });
    const verifyJson = (await verifyRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!verifyRes.ok || verifyJson.isValid === false) {
      abortClaim();
      logObservability({
        event: "facilitator_verify_failed",
        code: "FACILITATOR_VERIFY_FAILED",
        tool: tool.toolName,
        transport,
        facilitator: config.facilitatorKind,
        message: String(
          verifyJson.invalidReason || verifyJson.error || "Facilitator rejected payment verification.",
        ).slice(0, 200),
      });
      return {
        kind: "error",
        httpStatus: 402,
        code: "FACILITATOR_VERIFY_FAILED",
        message:
          String(verifyJson.invalidReason || verifyJson.error || "Facilitator rejected payment verification."),
      };
    }

    const settleRes = await fetch(`${baseUrl}/settle`, {
      method: "POST",
      headers: buildFacilitatorHeaders(config, "POST", "/settle"),
      body,
    });
    const settleJson = (await settleRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!settleRes.ok || settleJson.success === false) {
      abortClaim();
      logObservability({
        event: "facilitator_settle_failed",
        code: "FACILITATOR_SETTLE_FAILED",
        tool: tool.toolName,
        transport,
        facilitator: config.facilitatorKind,
        message: String(
          settleJson.errorReason || settleJson.error || "Facilitator failed to settle payment.",
        ).slice(0, 200),
      });
      return {
        kind: "error",
        httpStatus: 402,
        code: "FACILITATOR_SETTLE_FAILED",
        message:
          String(settleJson.errorReason || settleJson.error || "Facilitator failed to settle payment."),
      };
    }

    const txHash = String(
      settleJson.transaction || settleJson.txHash || `0x${fingerprint}`,
    );
    const txKey = `${config.network}::${txHash.toLowerCase()}`;
    const receipt: SettlementReceipt = {
      success: true,
      network: String(settleJson.network || config.network),
      transaction: txHash,
      payer: String(settleJson.payer || verifyJson.payer || "unknown"),
      amount: requirement.amount,
      payTo: config.payTo,
      settledAt: new Date().toISOString(),
      facilitator: config.facilitatorKind,
    };

    try {
      if (await getByTxKey(txKey)) {
        abortClaim();
        return {
          kind: "error",
          httpStatus: 409,
          code: "TAP_CODE_ALREADY_PUNCHED",
          message: "Duplicate (network, txHash) settlement rejected.",
        };
      }
    } catch (storeErr) {
      try {
        return await persistSettled(txKey, receipt);
      } catch {
        return finalizeSettledOnChain(txKey, receipt);
      }
    }

    return finalizeSettledOnChain(txKey, receipt);
  } catch (err) {
    abortClaim();
    if (err instanceof ReplayStoreUnavailableError) {
      return handleReplayStoreError(err);
    }
    logObservability({
      event: "facilitator_unreachable",
      code: "FACILITATOR_UNREACHABLE",
      tool: tool.toolName,
      transport,
      facilitator: config.facilitatorKind,
      message: (err as Error).message.slice(0, 200),
    });
    return {
      kind: "error",
      httpStatus: 502,
      code: "FACILITATOR_UNREACHABLE",
      message: `Unable to reach x402 facilitator (${config.facilitatorKind}): ${(err as Error).message}`,
    };
  }
}
