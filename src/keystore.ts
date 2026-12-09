import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export type SigningAlgorithm = "ed25519" | "ecdsa_p256";

export interface PersistedKeyMaterial {
  algorithm: SigningAlgorithm;
  keyId: string;
  privateKey: KeyObject;
  publicKey: KeyObject;
  publicKeyPem: string;
  source: "env" | "disk" | "generated_and_persisted";
  filePath?: string;
}

const cache = new Map<string, PersistedKeyMaterial>();

function resolveKeystoreDir(): string {
  if (process.env.SCC_KEYSTORE_DIR?.trim()) {
    return path.resolve(process.env.SCC_KEYSTORE_DIR.trim());
  }
  // On Vercel serverless, cwd is read-only; fall back to /tmp if cwd is not writable.
  if (process.env.VERCEL === "1") {
    return "/tmp/starlight-cartridge-club-keystore";
  }
  return path.resolve(process.cwd(), ".keystore");
}

function computeKeyId(algorithm: SigningAlgorithm, publicKey: KeyObject): string {
  const spkiDer = publicKey.export({ format: "der", type: "spki" });
  const digest = createHash("sha256").update(spkiDer).digest("hex").slice(0, 16);
  const prefix = algorithm === "ed25519" ? "scc-ed25519" : "scc-p256";
  return `${prefix}:${digest}`;
}

function loadFromPem(
  algorithm: SigningAlgorithm,
  pem: string,
  source: "env" | "disk" | "generated_and_persisted",
  filePath?: string,
): PersistedKeyMaterial {
  const normalizedPem = pem.replace(/\\n/g, "\n").trim();
  const privateKey = createPrivateKey(normalizedPem);
  const publicKey = createPublicKey(privateKey);
  const publicKeyPem = publicKey.export({ format: "pem", type: "spki" }).toString();
  const keyId = computeKeyId(algorithm, publicKey);
  return { algorithm, keyId, privateKey, publicKey, publicKeyPem, source, filePath };
}

export function getPersistedKey(algorithm: SigningAlgorithm = "ed25519"): PersistedKeyMaterial {
  const keystoreDir = resolveKeystoreDir();
  const cacheKey = `${algorithm}::${keystoreDir}::${process.env.SCC_ED25519_PRIVATE_KEY_PEM ? "env" : ""}`;
  const hit = cache.get(cacheKey);
  if (hit) return hit;

  const envVar =
    algorithm === "ed25519"
      ? process.env.SCC_ED25519_PRIVATE_KEY_PEM
      : process.env.SCC_P256_PRIVATE_KEY_PEM;

  if (envVar?.trim()) {
    const mat = loadFromPem(algorithm, envVar, "env");
    cache.set(cacheKey, mat);
    return mat;
  }

  const filename =
    algorithm === "ed25519" ? "room402-ed25519.pem" : "room402-ecdsa-p256.pem";
  const filePath = path.join(keystoreDir, filename);

  if (existsSync(filePath)) {
    const pem = readFileSync(filePath, "utf8");
    const mat = loadFromPem(algorithm, pem, "disk", filePath);
    cache.set(cacheKey, mat);
    return mat;
  }

  mkdirSync(keystoreDir, { recursive: true, mode: 0o700 });
  const generated =
    algorithm === "ed25519"
      ? generateKeyPairSync("ed25519")
      : generateKeyPairSync("ec", { namedCurve: "prime256v1" });

  const privatePem = generated.privateKey
    .export({ format: "pem", type: "pkcs8" })
    .toString();

  writeFileSync(filePath, privatePem, { encoding: "utf8", mode: 0o600 });
  try {
    chmodSync(filePath, 0o600);
  } catch {
    // Non-fatal on platforms that ignore POSIX chmod
  }

  const mat = loadFromPem(algorithm, privatePem, "generated_and_persisted", filePath);
  cache.set(cacheKey, mat);
  return mat;
}

export function clearKeystoreCache(): void {
  cache.clear();
}

/** Health/discovery hint: env | disk | tmp (Vercel /tmp keystore). */
export function room402KeysSource(mat: PersistedKeyMaterial): "env" | "disk" | "tmp" {
  if (mat.source === "env") return "env";
  if (mat.filePath?.startsWith("/tmp")) return "tmp";
  return "disk";
}

export function signBytes(data: Buffer, algorithm: SigningAlgorithm = "ed25519"): {
  signatureBase64: string;
  keyId: string;
  publicKeyPem: string;
} {
  const mat = getPersistedKey(algorithm);
  const sig =
    algorithm === "ed25519"
      ? sign(null, data, mat.privateKey)
      : sign("sha256", data, mat.privateKey);
  return {
    signatureBase64: sig.toString("base64"),
    keyId: mat.keyId,
    publicKeyPem: mat.publicKeyPem,
  };
}

export function verifyBytes(
  data: Buffer,
  signatureBase64: string,
  publicKeyPem: string,
  algorithm: SigningAlgorithm = "ed25519",
): boolean {
  try {
    const pub = createPublicKey(publicKeyPem);
    const sig = Buffer.from(signatureBase64, "base64");
    return algorithm === "ed25519"
      ? verify(null, data, pub, sig)
      : verify("sha256", data, pub, sig);
  } catch {
    return false;
  }
}

/**
 * DSSE v1.0 Pre-Authentication Encoding (PAE):
 * PAE(type, body) = "DSSEv1" + SP + LEN(type) + SP + type + SP + LEN(body) + SP + body
 */
export function buildDssePae(payloadType: string, payloadBytes: Buffer): Buffer {
  const typeBytes = Buffer.from(payloadType, "utf8");
  const header = Buffer.from(
    `DSSEv1 ${typeBytes.length} ${payloadType} ${payloadBytes.length} `,
    "utf8",
  );
  return Buffer.concat([header, payloadBytes]);
}
