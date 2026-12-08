export interface LintDiagnostic {
  severity: "error" | "warning" | "info";
  json_path: string;
  rule_code: string;
  message: string;
  remediation: string;
}

export interface AgentCardLintInput {
  agent_card: Record<string, unknown>;
  target_protocol_version?: "auto" | "0.3.0" | "1.0";
  require_x402_extension?: boolean;
  strict_sealkeeper_claim?: boolean;
}

const A2A_X402_V02_URI =
  "https://github.com/google-agentic-commerce/a2a-x402/blob/main/spec/v0.2";
const A2A_X402_V01_LEGACY_URIS = [
  "https://github.com/google-a2a/a2a-x402/v0.1",
  "https://github.com/google-agentic-commerce/a2a-x402/v0.1",
];
const AP2_V1_URI = "https://github.com/google-agentic-commerce/ap2/v1";
const SEALKEEPER_CLAIM_URI = "https://sealkeeper.run/ext/claim";

export function runAgentCardLint(input: AgentCardLintInput): Record<string, unknown> {
  const card = input.agent_card;
  const target = input.target_protocol_version ?? "auto";
  const requireX402 = input.require_x402_extension ?? false;
  const strictSealKeeper = input.strict_sealkeeper_claim ?? false;

  const diagnostics: LintDiagnostic[] = [];

  const rawProto = typeof card.protocolVersion === "string" ? card.protocolVersion.trim() : "";
  const hasSupportedInterfaces = Array.isArray(card.supportedInterfaces);

  let detected: "0.3.0" | "1.0" = "0.3.0";
  if (rawProto.startsWith("1.") || (!rawProto && hasSupportedInterfaces)) {
    detected = "1.0";
  }

  const effectiveProfile: "0.3.0" | "1.0" = target === "auto" ? detected : target;

  // 1. Core metadata checks
  if (typeof card.name !== "string" || !card.name.trim()) {
    diagnostics.push({
      severity: "error",
      json_path: "$.name",
      rule_code: "A2A_MISSING_NAME",
      message: "AgentCard is missing a non-empty string 'name'.",
      remediation: "Set a human-readable agent name at $.name.",
    });
  }

  if (typeof card.version !== "string" || !/^\d+\.\d+\.\d+/.test(card.version.trim())) {
    diagnostics.push({
      severity: "warning",
      json_path: "$.version",
      rule_code: "A2A_SEMVER_VERSION",
      message: "AgentCard 'version' should be a valid SemVer string (e.g. '0.1.0').",
      remediation: "Set $.version to a canonical SemVer string matching server.json and /health.",
    });
  }

  if (!rawProto) {
    diagnostics.push({
      severity: "warning",
      json_path: "$.protocolVersion",
      rule_code: "A2A_MISSING_PROTOCOL_VERSION",
      message: "AgentCard omits 'protocolVersion'; defaulting profile detection.",
      remediation: `Explicitly set $.protocolVersion to "${effectiveProfile}".`,
    });
  } else if (target !== "auto" && rawProto !== target && !rawProto.startsWith(`${target}.`)) {
    diagnostics.push({
      severity: "error",
      json_path: "$.protocolVersion",
      rule_code: "A2A_PROTOCOL_VERSION_MISMATCH",
      message: `Declared protocolVersion "${rawProto}" does not match target "${target}".`,
      remediation: `Align $.protocolVersion and wire state semantics to "${target}".`,
    });
  }

  // 2. Endpoint URL / supportedInterfaces checks per profile
  const urlVal = typeof card.url === "string" ? card.url.trim() : "";
  if (effectiveProfile === "0.3.0") {
    if (!urlVal) {
      diagnostics.push({
        severity: "error",
        json_path: "$.url",
        rule_code: "A2A_V03_MISSING_URL",
        message: "A2A v0.3.0 AgentCard requires a top-level 'url' JSON-RPC endpoint.",
        remediation: "Set $.url to your HTTPS /a2a endpoint URL.",
      });
    } else if (!/^https:\/\/.+/.test(urlVal) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(urlVal)) {
      diagnostics.push({
        severity: "error",
        json_path: "$.url",
        rule_code: "A2A_INSECURE_URL",
        message: `Endpoint URL "${urlVal}" must use HTTPS in production.`,
        remediation: "Serve your A2A endpoint over HTTPS.",
      });
    }
  } else {
    if (!hasSupportedInterfaces || (card.supportedInterfaces as unknown[]).length === 0) {
      diagnostics.push({
        severity: "error",
        json_path: "$.supportedInterfaces",
        rule_code: "A2A_V10_MISSING_INTERFACES",
        message: "A2A v1.0 AgentCard requires a non-empty 'supportedInterfaces' array.",
        remediation: "Declare at least one interface with url and protocolBinding in $.supportedInterfaces.",
      });
    }
  }

  // 3. Skills checks
  const skills = card.skills;
  if (!Array.isArray(skills) || skills.length === 0) {
    diagnostics.push({
      severity: "error",
      json_path: "$.skills",
      rule_code: "A2A_EMPTY_SKILLS",
      message: "AgentCard must declare at least one skill in 'skills[]'.",
      remediation: "Add structured skill descriptors ({ id, name, description }) to $.skills.",
    });
  } else {
    const seenIds = new Set<string>();
    skills.forEach((rawSkill, idx) => {
      if (!rawSkill || typeof rawSkill !== "object") {
        diagnostics.push({
          severity: "error",
          json_path: `$.skills[${idx}]`,
          rule_code: "A2A_INVALID_SKILL_OBJECT",
          message: `Skill at index ${idx} is not an object.`,
          remediation: "Replace with a valid A2A Skill object.",
        });
        return;
      }
      const s = rawSkill as Record<string, unknown>;
      const sid = typeof s.id === "string" ? s.id.trim() : "";
      if (!sid) {
        diagnostics.push({
          severity: "error",
          json_path: `$.skills[${idx}].id`,
          rule_code: "A2A_SKILL_MISSING_ID",
          message: `Skill at index ${idx} is missing a non-empty 'id'.`,
          remediation: "Assign a unique kebab-case skill ID.",
        });
      } else if (seenIds.has(sid)) {
        diagnostics.push({
          severity: "error",
          json_path: `$.skills[${idx}].id`,
          rule_code: "A2A_DUPLICATE_SKILL_ID",
          message: `Duplicate skill id "${sid}" found in $.skills.`,
          remediation: "Ensure every skill in $.skills has a globally unique id.",
        });
      } else {
        seenIds.add(sid);
      }

      if (typeof s.name !== "string" || !s.name.trim()) {
        diagnostics.push({
          severity: "error",
          json_path: `$.skills[${idx}].name`,
          rule_code: "A2A_SKILL_MISSING_NAME",
          message: `Skill "${sid || idx}" is missing a non-empty 'name'.`,
          remediation: "Add a clear display name for this skill.",
        });
      }

      if (typeof s.description !== "string" || !s.description.trim()) {
        diagnostics.push({
          severity: "warning",
          json_path: `$.skills[${idx}].description`,
          rule_code: "A2A_SKILL_MISSING_DESCRIPTION",
          message: `Skill "${sid || idx}" is missing a 'description'.`,
          remediation: "Document what the skill does so orchestrators can route to it.",
        });
      }
    });
  }

  // 4. Capabilities & extensions parsing
  const capabilities =
    card.capabilities && typeof card.capabilities === "object"
      ? (card.capabilities as Record<string, unknown>)
      : {};
  const rawExtensions = Array.isArray(capabilities.extensions)
    ? (capabilities.extensions as unknown[])
    : [];

  let hasX402v02 = false;
  let hasX402v01 = false;
  let hasAp2v1 = false;
  let hasSealKeeper = false;
  let sealkeeperTokenPresent = false;

  rawExtensions.forEach((ext, idx) => {
    if (!ext || typeof ext !== "object") {
      diagnostics.push({
        severity: "error",
        json_path: `$.capabilities.extensions[${idx}]`,
        rule_code: "A2A_INVALID_EXTENSION_ENTRY",
        message: "Extension entry must be an object with a 'uri' string.",
        remediation: "Format each extension as { uri: 'https://...', params?: {...} }.",
      });
      return;
    }
    const extObj = ext as Record<string, unknown>;
    const uri = typeof extObj.uri === "string" ? extObj.uri.trim() : "";
    if (!uri) {
      diagnostics.push({
        severity: "error",
        json_path: `$.capabilities.extensions[${idx}].uri`,
        rule_code: "A2A_EXTENSION_MISSING_URI",
        message: "Extension entry is missing a 'uri'.",
        remediation: "Provide the canonical specification URI for this extension.",
      });
      return;
    }
    if (uri === A2A_X402_V02_URI) hasX402v02 = true;
    if (A2A_X402_V01_LEGACY_URIS.includes(uri)) hasX402v01 = true;
    if (uri === AP2_V1_URI) hasAp2v1 = true;
    if (uri === SEALKEEPER_CLAIM_URI) {
      hasSealKeeper = true;
      const params =
        extObj.params && typeof extObj.params === "object"
          ? (extObj.params as Record<string, unknown>)
          : {};
      if (typeof params.token === "string" && params.token.trim().length >= 8) {
        sealkeeperTokenPresent = true;
      } else {
        diagnostics.push({
          severity: strictSealKeeper ? "error" : "warning",
          json_path: `$.capabilities.extensions[${idx}].params.token`,
          rule_code: "SEALKEEPER_MISSING_TOKEN",
          message: "SealKeeper claim extension is present but missing a valid params.token.",
          remediation: "Set params.token to the domain claim token also served at /.well-known/sealkeeper-claim.txt.",
        });
      }
    }
  });

  if (requireX402 && !hasX402v02) {
    diagnostics.push({
      severity: "error",
      json_path: "$.capabilities.extensions",
      rule_code: hasX402v01 ? "X402_LEGACY_ONLY_EXTENSION" : "X402_MISSING_V02_EXTENSION",
      message: hasX402v01
        ? "Only legacy a2a-x402 v0.1 extension found; v0.2 is required."
        : "Missing canonical a2a-x402 v0.2 capability extension.",
      remediation: `Add { "uri": "${A2A_X402_V02_URI}" } to $.capabilities.extensions.`,
    });
  } else if (hasX402v01 && !hasX402v02) {
    diagnostics.push({
      severity: "warning",
      json_path: "$.capabilities.extensions",
      rule_code: "X402_DEPRECATED_V01_ONLY",
      message: "AgentCard advertises legacy a2a-x402 v0.1 without canonical v0.2.",
      remediation: `Add "${A2A_X402_V02_URI}" alongside legacy v0.1 for modern x402 v2 buyers.`,
    });
  }

  if (strictSealKeeper && !hasSealKeeper) {
    diagnostics.push({
      severity: "error",
      json_path: "$.capabilities.extensions",
      rule_code: "SEALKEEPER_CLAIM_MISSING",
      message: "strict_sealkeeper_claim enabled, but https://sealkeeper.run/ext/claim is missing.",
      remediation: `Add { "uri": "${SEALKEEPER_CLAIM_URI}", "params": { "token": "<token>" } } to $.capabilities.extensions.`,
    });
  }

  const hasErrors = diagnostics.some((d) => d.severity === "error");

  return {
    valid: !hasErrors,
    detected_protocol_version: detected,
    diagnostics,
    extension_summary: {
      a2a_x402_v02: hasX402v02,
      a2a_x402_legacy_v01: hasX402v01,
      ap2_v1: hasAp2v1,
      sealkeeper_claim: hasSealKeeper && sealkeeperTokenPresent,
    },
  };
}
