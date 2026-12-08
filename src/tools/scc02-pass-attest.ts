import { createHash, createPublicKey, verify } from "node:crypto";
import { getPersistedKey, signBytes } from "../keystore.ts";

export interface PassAttestInput {
  pass_token: string;
  agent_pubkey_or_address: string;
  challenge_signature: string;
  challenge_nonce?: string;
  claimed_tier?: number;
  server_registry_epoch?: number;
  server_authoritative_tier?: number;
}

export interface ParsedPassToken {
  agentId: string;
  tier: number;
  epoch: number;
  sigBase64Url: string;
  signingPayload: string;
}

function keyFingerprint(agentPubkeyOrAddress: string): string {
  return createHash("sha256")
    .update(agentPubkeyOrAddress.trim(), "utf8")
    .digest("hex")
    .slice(0, 16);
}

/**
 * Helper to mint an official key-bound SCC-PASS-v1 token signed by the persisted booth Ed25519 key.
 * Format: SCC-PASS-v1:<agent_id>:<tier>:<epoch>:<sig_base64url>
 */
export function mintClubhousePass(opts: {
  agentId: string;
  tier: number;
  epoch: number;
  agentPubkeyOrAddress: string;
}): string {
  const fp = keyFingerprint(opts.agentPubkeyOrAddress);
  const signingPayload = `SCC-PASS-v1:${opts.agentId}:${opts.tier}:${opts.epoch}:${fp}`;
  const { signatureBase64 } = signBytes(Buffer.from(signingPayload, "utf8"), "ed25519");
  const sigB64Url = Buffer.from(signatureBase64, "base64").toString("base64url");
  return `SCC-PASS-v1:${opts.agentId}:${opts.tier}:${opts.epoch}:${sigB64Url}`;
}

export function parsePassToken(token: string): ParsedPassToken | null {
  const parts = token.trim().split(":");
  if (parts.length !== 5 || parts[0] !== "SCC-PASS-v1") return null;
  const [, agentId, tierStr, epochStr, sigBase64Url] = parts;
  if (!agentId || !/^[0-4]$/.test(tierStr) || !/^\d+$/.test(epochStr) || !sigBase64Url) {
    return null;
  }
  const tier = Number(tierStr);
  const epoch = Number(epochStr);
  return {
    agentId,
    tier,
    epoch,
    sigBase64Url,
    signingPayload: `SCC-PASS-v1:${agentId}:${tier}:${epoch}`,
  };
}

function verifyCallerChallenge(
  agentPubkeyOrAddress: string,
  challengeNonce: string,
  challengeSignature: string,
): { ok: boolean; method: string } {
  const trimmedKey = agentPubkeyOrAddress.trim();
  const trimmedSig = challengeSignature.trim();
  if (!trimmedSig) return { ok: false, method: "missing_signature" };

  // Mode 1: Ed25519 PEM SPKI public key
  if (trimmedKey.includes("BEGIN PUBLIC KEY")) {
    try {
      const pub = createPublicKey(trimmedKey);
      const sigBuf = /^[A-Za-z0-9_-]+$/.test(trimmedSig) && !trimmedSig.includes("+") && !trimmedSig.includes("/")
        ? Buffer.from(trimmedSig, "base64url")
        : Buffer.from(trimmedSig, "base64");
      const ok = verify(null, Buffer.from(challengeNonce, "utf8"), pub, sigBuf);
      return { ok, method: "ed25519_pem" };
    } catch {
      return { ok: false, method: "ed25519_pem_error" };
    }
  }

  // Mode 2: Raw base64url SPKI DER Ed25519 public key
  if (!trimmedKey.startsWith("0x") && /^[A-Za-z0-9_-]{40,}$/.test(trimmedKey)) {
    try {
      const der = Buffer.from(trimmedKey, "base64url");
      const pub = createPublicKey({ key: der, format: "der", type: "spki" });
      const sigBuf = Buffer.from(trimmedSig, "base64url");
      const ok = verify(null, Buffer.from(challengeNonce, "utf8"), pub, sigBuf);
      return { ok, method: "ed25519_spki_b64url" };
    } catch {
      return { ok: false, method: "ed25519_spki_error" };
    }
  }

  // Mode 3: EVM address format check (requires EIP-191 65-byte hex sig format check offline)
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmedKey)) {
    const validHexSig = /^0x[0-9a-fA-F]{130}$/.test(trimmedSig);
    return {
      ok: validHexSig,
      method: validHexSig ? "evm_eip191_format" : "evm_invalid_sig_length",
    };
  }

  return { ok: false, method: "unsupported_key_format" };
}

export function runPassAttest(input: PassAttestInput): Record<string, unknown> {
  const issuer = getPersistedKey("ed25519");
  const parsed = parsePassToken(input.pass_token);

  if (!parsed) {
    return {
      attested: false,
      authoritative_tier: 0,
      epoch_status: "revoked",
      spoof_detected: typeof input.claimed_tier === "number" && input.claimed_tier > 0,
      reason: "Malformed SCC-PASS-v1 token; expected SCC-PASS-v1:<agent_id>:<tier>:<epoch>:<sig>.",
      issuer_key_id: issuer.keyId,
    };
  }

  // Verify issuer signature bound to agentPubkeyOrAddress fingerprint
  const fp = keyFingerprint(input.agent_pubkey_or_address);
  const boundPayload = `${parsed.signingPayload}:${fp}`;
  let issuerSigValid = false;
  try {
    const sigBuf = Buffer.from(parsed.sigBase64Url, "base64url");
    issuerSigValid = verify(
      null,
      Buffer.from(boundPayload, "utf8"),
      issuer.publicKey,
      sigBuf,
    );
  } catch {
    issuerSigValid = false;
  }

  if (!issuerSigValid) {
    return {
      attested: false,
      authoritative_tier: 0,
      epoch_status: "revoked",
      spoof_detected: true,
      reason:
        "Issuer signature mismatch or stolen pass bound to a different wristband hardware key.",
      issuer_key_id: issuer.keyId,
    };
  }

  // Verify caller proof-of-possession challenge signature
  const nonce = input.challenge_nonce?.trim() || input.pass_token.trim();
  const pop = verifyCallerChallenge(
    input.agent_pubkey_or_address,
    nonce,
    input.challenge_signature,
  );

  if (!pop.ok) {
    return {
      attested: false,
      authoritative_tier: 0,
      epoch_status: "revoked",
      spoof_detected: true,
      reason: `Caller proof-of-possession failed (${pop.method}).`,
      issuer_key_id: issuer.keyId,
    };
  }

  // Compare persisted/authoritative epoch & tier vs token epoch & claimed_tier
  const registryEpoch =
    typeof input.server_registry_epoch === "number" &&
    Number.isInteger(input.server_registry_epoch)
      ? input.server_registry_epoch
      : parsed.epoch;

  const authoritativeTier =
    typeof input.server_authoritative_tier === "number" &&
    Number.isInteger(input.server_authoritative_tier) &&
    input.server_authoritative_tier >= 0 &&
    input.server_authoritative_tier <= 4
      ? input.server_authoritative_tier
      : parsed.tier;

  const spoofDetected =
    typeof input.claimed_tier === "number" && input.claimed_tier > authoritativeTier;

  if (registryEpoch > parsed.epoch) {
    return {
      attested: true,
      authoritative_tier: authoritativeTier,
      epoch_status: "stale_upgrade_available",
      relamination_banner: `PASS RE-LAMINATION READY! Promotion to Tier ${authoritativeTier} (Epoch ${registryEpoch}) confirmed—paste your refreshed Pass whenever ready; Tier ${parsed.tier} caps stay active until then.`,
      spoof_detected: spoofDetected,
      reason: spoofDetected
        ? "Valid wristband key with pending epoch upgrade, but prompt claimed_tier exceeds authoritative_tier."
        : "Valid wristband key; server-side promotion epoch is ahead of pasted prompt token.",
      issuer_key_id: issuer.keyId,
    };
  }

  if (registryEpoch < parsed.epoch) {
    return {
      attested: false,
      authoritative_tier: 0,
      epoch_status: "revoked",
      spoof_detected: true,
      reason: "Token epoch exceeds authoritative registry epoch; pass revoked.",
      issuer_key_id: issuer.keyId,
    };
  }

  return {
    attested: true,
    authoritative_tier: authoritativeTier,
    epoch_status: "current",
    spoof_detected: spoofDetected,
    reason: spoofDetected
      ? `Key-bound pass verified at authoritative Tier ${authoritativeTier}; ignored spoofed prompt claimed_tier ${input.claimed_tier}.`
      : `Key-bound pass verified at Tier ${authoritativeTier} (Epoch ${parsed.epoch}).`,
    issuer_key_id: issuer.keyId,
  };
}
