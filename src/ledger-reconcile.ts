import {
  getByFingerprint,
  ReplayStoreUnavailableError,
  updateSettledOutput,
} from "./replay-store.ts";

export interface LedgerReconcileInput {
  fingerprint: string;
  requestDigest: string;
  output: Record<string, unknown>;
}

export type LedgerReconcileResult =
  | { ok: true; fingerprint: string }
  | { ok: false; httpStatus: number; code: string; message: string };

export async function reconcileLedgerOutput(
  input: LedgerReconcileInput,
): Promise<LedgerReconcileResult> {
  const fingerprint = input.fingerprint.trim();
  const requestDigest = input.requestDigest.trim();
  if (!fingerprint || !requestDigest) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_RECONCILE_PAYLOAD",
      message: "fingerprint and requestDigest are required.",
    };
  }
  if (!input.output || typeof input.output !== "object" || Array.isArray(input.output)) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_RECONCILE_PAYLOAD",
      message: "output must be a JSON object matching the tool response.",
    };
  }

  let existing: Awaited<ReturnType<typeof getByFingerprint>>;
  try {
    existing = await getByFingerprint(fingerprint);
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) {
      return {
        ok: false,
        httpStatus: 502,
        code: err.code,
        message: "Replay ledger unavailable — reconcile refused (fail-closed).",
      };
    }
    throw err;
  }

  if (!existing) {
    return {
      ok: false,
      httpStatus: 404,
      code: "FINGERPRINT_NOT_FOUND",
      message: "No settled receipt for this payment fingerprint.",
    };
  }
  if (existing.requestDigest !== requestDigest) {
    return {
      ok: false,
      httpStatus: 403,
      code: "REQUEST_DIGEST_MISMATCH",
      message: "requestDigest does not match the settled play — reconcile refused.",
    };
  }
  if (existing.output) {
    return {
      ok: false,
      httpStatus: 409,
      code: "OUTPUT_ALREADY_PRESENT",
      message: "Ledger already has output for this fingerprint.",
    };
  }

  try {
    await updateSettledOutput(fingerprint, input.output);
  } catch (err) {
    if (err instanceof ReplayStoreUnavailableError) {
      return {
        ok: false,
        httpStatus: 502,
        code: err.code,
        message: "Replay ledger write failed during reconcile.",
      };
    }
    throw err;
  }

  return { ok: true, fingerprint };
}