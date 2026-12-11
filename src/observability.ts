/** Structured stderr JSON logs for operators — no PII (no payer addresses or IPs). */

export type ObservabilityEvent =
  | "settlement_success"
  | "settlement_replay_rejected"
  | "replay_ledger_unavailable"
  | "facilitator_verify_failed"
  | "facilitator_settle_failed"
  | "facilitator_unreachable"
  | "ledger_reconcile_success";

export interface ObservabilityFields {
  event: ObservabilityEvent;
  code?: string;
  tool?: string;
  transport?: "http" | "mcp" | "a2a";
  amountMicroUsd?: string;
  facilitator?: string;
  fingerprintPrefix?: string;
  message?: string;
}

export function logObservability(fields: ObservabilityFields): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    svc: "starlight-cartridge-club",
    ...fields,
  });
  console.error(line);
}

export function fingerprintPrefix(fingerprint: string): string {
  const f = fingerprint.trim();
  if (f.length <= 12) return f;
  return `${f.slice(0, 8)}…`;
}