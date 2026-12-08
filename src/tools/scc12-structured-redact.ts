import { createHmac } from "node:crypto";
import { getPersistedKey } from "../keystore.ts";

export interface StructuredRedactInput {
  payload: Record<string, unknown>;
  redaction_mode:
    | "type_preserving_mask"
    | "deterministic_hmac_token"
    | "drop_sensitive_keys";
  extra_sensitive_keys?: string[];
  preserve_schema?: Record<string, unknown>;
}

export interface RedactionManifestEntry {
  json_path: string;
  detector_rule: string;
  replacement_type: string;
}

const DEFAULT_SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /passwd/i,
  /secret/i,
  /api[_-]?key/i,
  /access[_-]?token/i,
  /refresh[_-]?token/i,
  /bearer/i,
  /private[_-]?key/i,
  /mnemonic/i,
  /seed[_-]?phrase/i,
  /authorization/i,
  /cookie/i,
  /^ssn$/i,
  /social[_-]?security/i,
  /^cvv$/i,
  /card[_-]?number/i,
  /x402[_-]?signature/i,
];

function passesLuhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = Number(digits[i]);
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function hmacSurrogate(raw: string, tag: string): string {
  const key = getPersistedKey("ed25519").keyId;
  const mac = createHmac("sha256", key).update(raw, "utf8").digest("hex").slice(0, 12);
  return `tok_${tag}_${mac}`;
}

interface InlineRule {
  rule: string;
  tag: string;
  regex: RegExp;
  mask: string;
  validate?: (m: string) => boolean;
}

const INLINE_RULES: InlineRule[] = [
  {
    rule: "private_key_hex_32b",
    tag: "privkey",
    regex: /\b0x[0-9a-fA-F]{64}\b/g,
    mask: "[REDACTED_HEX_KEY]",
  },
  {
    rule: "jwt_bearer_token",
    tag: "jwt",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
    mask: "[REDACTED_JWT]",
  },
  {
    rule: "provider_api_key",
    tag: "apikey",
    regex: /\b(?:sk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}|ghp_[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})\b/g,
    mask: "[REDACTED_API_KEY]",
  },
  {
    rule: "us_ssn",
    tag: "ssn",
    regex: /\b\d{3}-\d{2}-\d{4}\b/g,
    mask: "[REDACTED_SSN]",
  },
  {
    rule: "email_address",
    tag: "email",
    regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
    mask: "[REDACTED_EMAIL]",
  },
  {
    rule: "credit_card_luhn",
    tag: "card",
    regex: /\b(?:\d[ -]*?){13,19}\b/g,
    mask: "[REDACTED_CARD]",
    validate: (m: string) => {
      const digits = m.replace(/\D/g, "");
      return digits.length >= 13 && digits.length <= 19 && passesLuhn(digits);
    },
  },
];

function isSensitiveKey(key: string, extraKeys: Set<string>): boolean {
  if (extraKeys.has(key.toLowerCase())) return true;
  return DEFAULT_SENSITIVE_KEY_PATTERNS.some((re) => re.test(key));
}

function maskTypedValue(
  value: unknown,
  mode: StructuredRedactInput["redaction_mode"],
  tag: string,
): { replacement: unknown; replacementType: string } {
  if (typeof value === "number") {
    return { replacement: 0, replacementType: "number" };
  }
  if (typeof value === "boolean") {
    return { replacement: false, replacementType: "boolean" };
  }
  if (typeof value === "string") {
    return {
      replacement:
        mode === "deterministic_hmac_token"
          ? hmacSurrogate(value, tag)
          : `[REDACTED_${tag.toUpperCase()}]`,
      replacementType: "string",
    };
  }
  return {
    replacement:
      mode === "deterministic_hmac_token"
        ? hmacSurrogate(JSON.stringify(value), tag)
        : `[REDACTED_${tag.toUpperCase()}]`,
    replacementType: typeof value,
  };
}

function scrubNode(
  node: unknown,
  path: string,
  mode: StructuredRedactInput["redaction_mode"],
  extraKeys: Set<string>,
  manifest: RedactionManifestEntry[],
): unknown {
  if (typeof node === "string") {
    let out = node;
    for (const rule of INLINE_RULES) {
      rule.regex.lastIndex = 0;
      let matched = false;
      out = out.replace(rule.regex, (m) => {
        if (rule.validate && !rule.validate(m)) return m;
        matched = true;
        return mode === "deterministic_hmac_token"
          ? hmacSurrogate(m, rule.tag)
          : rule.mask;
      });
      if (matched) {
        manifest.push({
          json_path: path,
          detector_rule: rule.rule,
          replacement_type: "string",
        });
      }
    }
    return out;
  }

  if (Array.isArray(node)) {
    return node.map((item, idx) =>
      scrubNode(item, `${path}[${idx}]`, mode, extraKeys, manifest),
    );
  }

  if (node && typeof node === "object") {
    const obj = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      const childPath = `${path}.${k}`;
      if (isSensitiveKey(k, extraKeys)) {
        if (mode === "drop_sensitive_keys") {
          manifest.push({
            json_path: childPath,
            detector_rule: "sensitive_key_name",
            replacement_type: "dropped",
          });
          continue;
        }
        const masked = maskTypedValue(v, mode, "secret");
        out[k] = masked.replacement;
        manifest.push({
          json_path: childPath,
          detector_rule: "sensitive_key_name",
          replacement_type: masked.replacementType,
        });
      } else {
        out[k] = scrubNode(v, childPath, mode, extraKeys, manifest);
      }
    }
    return out;
  }

  return node;
}

function verifyPreservedSchema(
  sanitized: Record<string, unknown>,
  schema?: Record<string, unknown>,
): boolean {
  if (!schema) return true;
  if (Array.isArray(schema.required)) {
    for (const reqKey of schema.required) {
      if (typeof reqKey === "string" && !(reqKey in sanitized)) {
        return false;
      }
    }
  }
  if (schema.properties && typeof schema.properties === "object") {
    const props = schema.properties as Record<string, Record<string, unknown>>;
    for (const [k, propSchema] of Object.entries(props)) {
      if (!(k in sanitized)) continue;
      const expected = propSchema?.type;
      const actual = sanitized[k];
      if (expected === "string" && typeof actual !== "string") return false;
      if (expected === "number" && typeof actual !== "number") return false;
      if (expected === "integer" && (!Number.isInteger(actual))) return false;
      if (expected === "boolean" && typeof actual !== "boolean") return false;
      if (expected === "array" && !Array.isArray(actual)) return false;
      if (expected === "object" && (!actual || typeof actual !== "object" || Array.isArray(actual))) {
        return false;
      }
    }
  }
  return true;
}

export function runStructuredRedact(
  input: StructuredRedactInput,
): Record<string, unknown> {
  const extraKeys = new Set(
    (input.extra_sensitive_keys ?? []).map((k) => String(k).trim().toLowerCase()),
  );
  const manifest: RedactionManifestEntry[] = [];
  const sanitized = scrubNode(
    input.payload,
    "$",
    input.redaction_mode,
    extraKeys,
    manifest,
  ) as Record<string, unknown>;

  return {
    sanitized_payload: sanitized,
    redactions_applied: manifest.length,
    redaction_manifest: manifest,
    schema_preserved: verifyPreservedSchema(sanitized, input.preserve_schema),
  };
}
