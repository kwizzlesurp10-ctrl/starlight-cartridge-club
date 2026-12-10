import { createHash } from "node:crypto";

export const SERVICE_NAME = "Starlight Cartridge Club";
export const SERVICE_SLUG = "starlight-cartridge-club";
export const SERVICE_VERSION = "0.1.0";
export const MCP_PROTOCOL_VERSION = "2025-11-25";
export const A2A_PROTOCOL_VERSION = "0.3.0";

export const CANONICAL_BRANDING = {
  author: "Keith S.",
  organization: "kwizzlesurp.com · Sevtech · Dragon&PandaDuo",
  website: "https://kwizzlesurp.com",
  email: "kwizzlesurp10@gmail.com",
  location: "Minneapolis, MN, USA",
} as const;

export const BASE_MAINNET_NETWORK = "eip155:8453";
export const BASE_MAINNET_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
export const DEFAULT_PAY_TO = "0x0d25A44f74868eCE53B305C97139CF4B62963410";

export const CDP_FACILITATOR_URL = "https://api.cdp.coinbase.com/platform/v2/x402";
export const PAYAI_FACILITATOR_URL = "https://facilitator.payai.network";

export const DEFAULT_X402_TRUST_VERIFICATION =
  "x402-trust-verification=v1:MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAES7UjJ9XFU1xMwtXSfsSyOnBoTxMBdKTvypTHDwxiWeIzJ5k3JLtJRDtBo435MFhItcelm_1GFzzsF3ltaL6tjA";

/** Micro-USD exact integer constants (zero floating-point drift). */
export const MICRO_USD_PER_SPARK = 500;
export const SPARKS_PER_TOKEN = 20;
export const MICRO_USD_PER_TOKEN = MICRO_USD_PER_SPARK * SPARKS_PER_TOKEN; // 10,000

export function sparksToMicroUsd(sparks: number): number {
  if (!Number.isInteger(sparks) || sparks < 0) {
    throw new Error(`sparks must be a non-negative integer, got ${sparks}`);
  }
  return sparks * MICRO_USD_PER_SPARK;
}

export function sparksToTokensFormatted(sparks: number): string {
  return (sparks / SPARKS_PER_TOKEN).toFixed(2);
}

export function microUsdToUsdFormatted(microUsd: number): string {
  const whole = Math.floor(microUsd / 1_000_000);
  const frac = String(microUsd % 1_000_000).padStart(6, "0").slice(0, 4);
  return `$${whole}.${frac}`;
}

export interface RuntimeConfig {
  serviceName: string;
  slug: string;
  version: string;
  publicBaseUrl: string;
  network: string;
  asset: string;
  payTo: string;
  facilitatorUrl: string;
  facilitatorKind: "cdp" | "payai" | "custom";
  cdpApiKeyId: string | undefined;
  cdpApiKeySecret: string | undefined;
  demoMode: boolean;
  demoBearerSecret: string;
  x402TrustVerification: string;
  sealkeeperClaimToken: string | undefined;
  ledgerReconcileToken: string | undefined;
  retiredPayToHashes: Set<string>;
  port: number;
}

/** Well-known retired test address (0x0000...dead) blocked by default alongside env hashes. */
const DEFAULT_RETIRED_ADDRESSES = [
  "0x000000000000000000000000000000000000dead",
];

export function sha256LowerHex(value: string): string {
  return createHash("sha256").update(value.trim().toLowerCase(), "utf8").digest("hex");
}

export function getConfig(requestOrigin?: string): RuntimeConfig {
  const cdpApiKeyId = process.env.CDP_API_KEY_ID?.trim() || undefined;
  const cdpApiKeySecret = process.env.CDP_API_KEY_SECRET?.trim() || undefined;
  const hasCdp = Boolean(cdpApiKeyId && cdpApiKeySecret);

  const customFac = process.env.X402_FACILITATOR_URL?.trim();
  const facilitatorUrl =
    customFac || (hasCdp ? CDP_FACILITATOR_URL : PAYAI_FACILITATOR_URL);
  const facilitatorKind: "cdp" | "payai" | "custom" = customFac
    ? "custom"
    : hasCdp
      ? "cdp"
      : "payai";

  const envBase =
    process.env.PUBLIC_BASE_URL?.trim() ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()}`
      : undefined) ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL.trim()}` : undefined);

  const publicBaseUrl = (
    envBase ||
    requestOrigin ||
    "https://starlight-cartridge-club.vercel.app"
  ).replace(/\/+$/, "");

  const retiredHashes = new Set<string>(
    DEFAULT_RETIRED_ADDRESSES.map(sha256LowerHex),
  );
  const extraRetired = process.env.RETIRED_PAY_TO_HASHES?.trim();
  if (extraRetired) {
    for (const h of extraRetired.split(",")) {
      const cleaned = h.trim().toLowerCase();
      if (cleaned) retiredHashes.add(cleaned);
    }
  }

  return {
    serviceName: SERVICE_NAME,
    slug: SERVICE_SLUG,
    version: SERVICE_VERSION,
    publicBaseUrl,
    network: process.env.X402_NETWORK?.trim() || BASE_MAINNET_NETWORK,
    asset: process.env.X402_ASSET?.trim() || BASE_MAINNET_USDC,
    payTo: process.env.X402_PAY_TO?.trim() || DEFAULT_PAY_TO,
    facilitatorUrl,
    facilitatorKind,
    cdpApiKeyId,
    cdpApiKeySecret,
    demoMode: process.env.SCC_DEMO_MODE === "true",
    demoBearerSecret: process.env.SCC_DEMO_SECRET?.trim() || "starlight-demo-1996",
    x402TrustVerification:
      process.env.X402_TRUST_VERIFICATION?.trim() || DEFAULT_X402_TRUST_VERIFICATION,
    sealkeeperClaimToken: process.env.SEALKEEPER_CLAIM_TOKEN?.trim() || undefined,
    ledgerReconcileToken: process.env.SCC_LEDGER_RECONCILE_TOKEN?.trim() || undefined,
    retiredPayToHashes: retiredHashes,
    port: Number(process.env.PORT || 3402),
  };
}

export function isRetiredPayTo(payTo: string, config: RuntimeConfig): boolean {
  const normalized = payTo.trim().toLowerCase();
  const digest = sha256LowerHex(normalized);
  return config.retiredPayToHashes.has(digest) || config.retiredPayToHashes.has(normalized);
}
