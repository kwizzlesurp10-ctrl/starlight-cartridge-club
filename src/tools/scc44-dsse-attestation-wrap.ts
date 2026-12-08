import { createHash } from "node:crypto";
import {
  buildDssePae,
  signBytes,
  verifyBytes,
  type SigningAlgorithm,
} from "../keystore.ts";
import { canonicalJson } from "./canonical.ts";

export interface DsseAttestationWrapInput {
  payloadObject: Record<string, unknown>;
  payloadType: string;
  signingAlgorithm?: SigningAlgorithm;
}

export function runDsseAttestationWrap(
  input: DsseAttestationWrapInput,
): Record<string, unknown> {
  const algorithm: SigningAlgorithm =
    input.signingAlgorithm === "ecdsa_p256" ? "ecdsa_p256" : "ed25519";

  const canonicalBytes = Buffer.from(canonicalJson(input.payloadObject), "utf8");
  const payloadBase64 = canonicalBytes.toString("base64");
  const paeBytes = buildDssePae(input.payloadType, canonicalBytes);
  const paeDigestSha256 = createHash("sha256").update(paeBytes).digest("hex");

  const { signatureBase64, keyId, publicKeyPem } = signBytes(paeBytes, algorithm);
  const selfVerified = verifyBytes(paeBytes, signatureBase64, publicKeyPem, algorithm);

  return {
    dsseEnvelope: {
      payloadType: input.payloadType,
      payload: payloadBase64,
      signatures: [
        {
          keyid: keyId,
          sig: signatureBase64,
        },
      ],
    },
    keyId,
    paeDigestSha256,
    signingAlgorithm: algorithm,
    publicKeyPem,
    selfVerified,
  };
}
