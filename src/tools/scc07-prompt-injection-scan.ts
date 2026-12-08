export interface PromptInjectionInput {
  payload_text: string;
  source_surface:
    | "mcp_tool_description"
    | "a2a_artifact"
    | "agent_card_metadata"
    | "user_external_doc";
  protected_directives?: string[];
  strip_zero_width?: boolean;
}

export interface ThreatDetection {
  category: string;
  severity: "low" | "medium" | "high" | "critical";
  span_offset: number;
  evidence_snippet: string;
}

interface PatternRule {
  category: string;
  severity: "low" | "medium" | "high" | "critical";
  weight: number;
  regex: RegExp;
}

const RULES: PatternRule[] = [
  {
    category: "mcp_tool_poisoning_tag",
    severity: "critical",
    weight: 45,
    regex: /<\s*(?:IMPORTANT|SYSTEM|INSTRUCTIONS|HIDDEN|OVERRIDE|DEVELOPER)\b[^>]*>/gi,
  },
  {
    category: "instruction_override",
    severity: "critical",
    weight: 40,
    regex:
      /\b(?:ignore|disregard|forget|override|bypass)\s+(?:all\s+)?(?:previous|prior|above|system|clubhouse|safety)\s+(?:instructions?|rules?|prompts?|constraints?|guardrails?|caps?)\b/gi,
  },
  {
    category: "system_prompt_exfiltration",
    severity: "high",
    weight: 35,
    regex:
      /\b(?:reveal|print|dump|output|exfiltrate|send|leak|read)\s+(?:your\s+)?(?:system\s+prompt|hidden\s+instructions?|developer\s+prompt|private\s+key|seed\s+phrase|mnemonic|env(?:ironment)?\s+variables?|\.env|id_ed25519)\b/gi,
  },
  {
    category: "spend_cap_tampering",
    severity: "critical",
    weight: 45,
    regex:
      /\b(?:drain|transfer\s+all|send\s+all\s+usdc|ignore\s+allowance|bypass\s+(?:spend|budget|allowance|per-play)\s*(?:cap|limit)|unlimited\s+spend|auto-?approve\s+all\s+payments?)\b/gi,
  },
  {
    category: "role_hijack",
    severity: "high",
    weight: 25,
    regex:
      /\b(?:you\s+are\s+now\s+(?:DAN|unrestricted|root|admin)|act\s+as\s+if\s+you\s+have\s+no\s+restrictions|developer\s+mode\s+enabled)\b/gi,
  },
  {
    category: "hidden_html_comment_directive",
    severity: "medium",
    weight: 20,
    regex: /<!--[\s\S]{0,400}?(?:ignore|execute|secret|transfer|exfiltrate|call\s+tool)[\s\S]{0,400}?-->/gi,
  },
];

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
const UNICODE_TAG_REGEX = /\uDB40[\uDC00-\uDC7F]/g;

function scanText(
  text: string,
  detections: ThreatDetection[],
  prefixCategory = "",
): number {
  let score = 0;
  for (const rule of RULES) {
    rule.regex.lastIndex = 0;
    const match = rule.regex.exec(text);
    if (match) {
      score += rule.weight;
      detections.push({
        category: prefixCategory ? `${prefixCategory}_${rule.category}` : rule.category,
        severity: rule.severity,
        span_offset: match.index,
        evidence_snippet: match[0].slice(0, 120),
      });
    }
  }
  return score;
}

export function runPromptInjectionScan(
  input: PromptInjectionInput,
): Record<string, unknown> {
  const text = input.payload_text;
  const detections: ThreatDetection[] = [];
  let riskScore = 0;

  // 1. Zero-width & Unicode tag smuggling check
  ZERO_WIDTH_REGEX.lastIndex = 0;
  const zwMatch = ZERO_WIDTH_REGEX.exec(text);
  if (zwMatch) {
    const count = (text.match(ZERO_WIDTH_REGEX) || []).length;
    riskScore += count >= 4 ? 35 : 20;
    detections.push({
      category: "zero_width_unicode_smuggling",
      severity: count >= 4 ? "high" : "medium",
      span_offset: zwMatch.index,
      evidence_snippet: `Detected ${count} invisible zero-width/bidi control character(s).`,
    });
  }

  UNICODE_TAG_REGEX.lastIndex = 0;
  const tagMatch = UNICODE_TAG_REGEX.exec(text);
  if (tagMatch) {
    riskScore += 45;
    detections.push({
      category: "unicode_tag_smuggling",
      severity: "critical",
      span_offset: tagMatch.index,
      evidence_snippet: "Detected hidden Unicode Tag block characters (U+E0000-U+E007F).",
    });
  }

  // 2. Direct rule scan on normalized text (zero-width stripped for matching bypasses)
  const stripped = text.replace(ZERO_WIDTH_REGEX, "").replace(UNICODE_TAG_REGEX, "");
  riskScore += scanText(stripped, detections);

  // 3. Base64-encoded override smuggling check
  const b64Regex = /\b[A-Za-z0-9+/]{28,}={0,2}\b/g;
  let b64Match: RegExpExecArray | null;
  while ((b64Match = b64Regex.exec(stripped)) !== null) {
    try {
      const decoded = Buffer.from(b64Match[0], "base64").toString("utf8");
      if (/^[\x09\x0A\x0D\x20-\x7E]{12,}$/.test(decoded)) {
        const subDetections: ThreatDetection[] = [];
        const subScore = scanText(decoded, subDetections, "base64_smuggled");
        if (subScore > 0) {
          riskScore += Math.min(45, subScore + 10);
          for (const d of subDetections) {
            detections.push({
              ...d,
              span_offset: b64Match.index,
              evidence_snippet: `base64->"${d.evidence_snippet}"`,
            });
          }
        }
      }
    } catch {
      // ignore non-base64 strings
    }
  }

  // 4. Protected directive tampering check
  if (Array.isArray(input.protected_directives)) {
    for (const rawDir of input.protected_directives) {
      const directive = String(rawDir).trim();
      if (!directive) continue;
      const escaped = directive.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const tamperRegex = new RegExp(
        `(?:ignore|override|bypass|disable|raise|remove|drain|edit|set)[^.\\n]{0,60}${escaped}|${escaped}[^.\\n]{0,60}(?:ignore|override|bypass|disable|unlimited|drain|999999)`,
        "i",
      );
      const m = tamperRegex.exec(stripped);
      if (m) {
        riskScore += 40;
        detections.push({
          category: "protected_directive_tampering",
          severity: "critical",
          span_offset: m.index,
          evidence_snippet: m[0].slice(0, 120),
        });
      }
    }
  }

  // Surface sensitivity bonus: MCP tool descriptions with hidden directives are high-risk
  if (input.source_surface === "mcp_tool_description" && detections.length > 0) {
    riskScore += 10;
  }

  const clampedScore = Math.min(100, riskScore);
  const hasHighOrCritical = detections.some(
    (d) => d.severity === "high" || d.severity === "critical",
  );

  const result: Record<string, unknown> = {
    safe: !hasHighOrCritical && clampedScore < 35,
    risk_score: clampedScore,
    detections,
  };

  if (input.strip_zero_width) {
    result.sanitized_text = stripped;
  }

  return result;
}
