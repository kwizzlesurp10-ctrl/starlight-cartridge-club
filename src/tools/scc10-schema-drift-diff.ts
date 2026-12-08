export interface SchemaDriftInput {
  baseline_schema: Record<string, unknown>;
  candidate_schema: Record<string, unknown>;
  contract_direction: "input" | "output";
  baseline_version?: string;
}

export interface SchemaDelta {
  json_path: string;
  change_type: string;
  previous_rule: string;
  new_rule: string;
}

function asTypeSet(schema: Record<string, unknown>): Set<string> {
  const t = schema.type;
  if (typeof t === "string") return new Set([t]);
  if (Array.isArray(t)) return new Set(t.filter((x): x is string => typeof x === "string"));
  return new Set();
}

function compareSchemas(
  base: Record<string, unknown>,
  cand: Record<string, unknown>,
  direction: "input" | "output",
  ptr: string,
  breaking: SchemaDelta[],
  nonBreaking: SchemaDelta[],
): void {
  // 1. Type compatibility (input = contravariant: widening OK, narrowing breaking; output = covariant: narrowing OK, widening breaking)
  const baseTypes = asTypeSet(base);
  const candTypes = asTypeSet(cand);
  if (baseTypes.size > 0 && candTypes.size > 0) {
    const removedTypes = [...baseTypes].filter((t) => !candTypes.has(t));
    const addedTypes = [...candTypes].filter((t) => !baseTypes.has(t));
    if (removedTypes.length > 0 || addedTypes.length > 0) {
      const prevStr = [...baseTypes].sort().join("|");
      const nextStr = [...candTypes].sort().join("|");
      const isBreaking =
        direction === "input" ? removedTypes.length > 0 : addedTypes.length > 0;
      const targetList = isBreaking ? breaking : nonBreaking;
      targetList.push({
        json_path: `${ptr}/type`,
        change_type: isBreaking ? "incompatible_type_change" : "compatible_type_change",
        previous_rule: prevStr,
        new_rule: nextStr,
      });
    }
  }

  // 2. Enum changes
  if (Array.isArray(base.enum) || Array.isArray(cand.enum)) {
    const baseEnum = Array.isArray(base.enum) ? base.enum.map(String) : null;
    const candEnum = Array.isArray(cand.enum) ? cand.enum.map(String) : null;
    if (baseEnum && candEnum) {
      const removed = baseEnum.filter((v) => !candEnum.includes(v));
      const added = candEnum.filter((v) => !baseEnum.includes(v));
      if (removed.length > 0) {
        const list = direction === "input" ? breaking : nonBreaking;
        list.push({
          json_path: `${ptr}/enum`,
          change_type: "enum_values_removed",
          previous_rule: baseEnum.join(","),
          new_rule: candEnum.join(","),
        });
      }
      if (added.length > 0) {
        const list = direction === "output" ? breaking : nonBreaking;
        list.push({
          json_path: `${ptr}/enum`,
          change_type: "enum_values_added",
          previous_rule: baseEnum.join(","),
          new_rule: candEnum.join(","),
        });
      }
    } else if (!baseEnum && candEnum && direction === "input") {
      breaking.push({
        json_path: `${ptr}/enum`,
        change_type: "enum_constraint_added",
        previous_rule: "unconstrained",
        new_rule: candEnum.join(","),
      });
    } else if (baseEnum && !candEnum && direction === "output") {
      breaking.push({
        json_path: `${ptr}/enum`,
        change_type: "enum_constraint_removed",
        previous_rule: baseEnum.join(","),
        new_rule: "unconstrained",
      });
    }
  }

  // 3. additionalProperties tightening vs relaxation
  if (base.additionalProperties !== cand.additionalProperties) {
    const baseAllows = base.additionalProperties !== false;
    const candAllows = cand.additionalProperties !== false;
    if (baseAllows && !candAllows) {
      const list = direction === "input" ? breaking : nonBreaking;
      list.push({
        json_path: `${ptr}/additionalProperties`,
        change_type: "additional_properties_disallowed",
        previous_rule: String(base.additionalProperties ?? true),
        new_rule: "false",
      });
    } else if (!baseAllows && candAllows) {
      nonBreaking.push({
        json_path: `${ptr}/additionalProperties`,
        change_type: "additional_properties_allowed",
        previous_rule: "false",
        new_rule: String(cand.additionalProperties ?? true),
      });
    }
  }

  // 4. Required field changes
  const baseReq = new Set(
    Array.isArray(base.required)
      ? base.required.filter((x): x is string => typeof x === "string")
      : [],
  );
  const candReq = new Set(
    Array.isArray(cand.required)
      ? cand.required.filter((x): x is string => typeof x === "string")
      : [],
  );

  for (const field of candReq) {
    if (!baseReq.has(field)) {
      const delta: SchemaDelta = {
        json_path: `${ptr}/required/${field}`,
        change_type:
          direction === "input"
            ? "new_required_input_field"
            : "new_guaranteed_output_field",
        previous_rule: "optional_or_absent",
        new_rule: "required",
      };
      if (direction === "input") breaking.push(delta);
      else nonBreaking.push(delta);
    }
  }
  for (const field of baseReq) {
    if (!candReq.has(field)) {
      const delta: SchemaDelta = {
        json_path: `${ptr}/required/${field}`,
        change_type:
          direction === "output"
            ? "removed_required_output_field"
            : "relaxed_required_input_field",
        previous_rule: "required",
        new_rule: "optional_or_absent",
      };
      if (direction === "output") breaking.push(delta);
      else nonBreaking.push(delta);
    }
  }

  // 5. Numeric / string constraint bounds
  const tighterHigher = ["minimum", "minLength", "minItems"] as const;
  for (const k of tighterHigher) {
    const bv = typeof base[k] === "number" ? (base[k] as number) : undefined;
    const cv = typeof cand[k] === "number" ? (cand[k] as number) : undefined;
    if (bv !== cv && cv !== undefined) {
      const tightened = bv === undefined || cv > bv;
      const isBreaking = direction === "input" ? tightened : !tightened;
      (isBreaking ? breaking : nonBreaking).push({
        json_path: `${ptr}/${k}`,
        change_type: tightened ? `${k}_tightened` : `${k}_relaxed`,
        previous_rule: String(bv ?? "none"),
        new_rule: String(cv),
      });
    }
  }
  const tighterLower = ["maximum", "maxLength", "maxItems"] as const;
  for (const k of tighterLower) {
    const bv = typeof base[k] === "number" ? (base[k] as number) : undefined;
    const cv = typeof cand[k] === "number" ? (cand[k] as number) : undefined;
    if (bv !== cv && cv !== undefined) {
      const tightened = bv === undefined || cv < bv;
      const isBreaking = direction === "input" ? tightened : !tightened;
      (isBreaking ? breaking : nonBreaking).push({
        json_path: `${ptr}/${k}`,
        change_type: tightened ? `${k}_tightened` : `${k}_relaxed`,
        previous_rule: String(bv ?? "none"),
        new_rule: String(cv),
      });
    }
  }

  // 6. Recursive properties comparison
  const baseProps =
    base.properties && typeof base.properties === "object"
      ? (base.properties as Record<string, unknown>)
      : {};
  const candProps =
    cand.properties && typeof cand.properties === "object"
      ? (cand.properties as Record<string, unknown>)
      : {};

  for (const key of Object.keys(baseProps)) {
    if (!(key in candProps)) {
      const delta: SchemaDelta = {
        json_path: `${ptr}/properties/${key}`,
        change_type: "property_removed",
        previous_rule: "present",
        new_rule: "removed",
      };
      // Removing a property from output breaks consumers; removing from strict input breaks callers sending it
      if (direction === "output" || cand.additionalProperties === false || baseReq.has(key)) {
        breaking.push(delta);
      } else {
        nonBreaking.push(delta);
      }
    } else if (
      baseProps[key] &&
      typeof baseProps[key] === "object" &&
      candProps[key] &&
      typeof candProps[key] === "object"
    ) {
      compareSchemas(
        baseProps[key] as Record<string, unknown>,
        candProps[key] as Record<string, unknown>,
        direction,
        `${ptr}/properties/${key}`,
        breaking,
        nonBreaking,
      );
    }
  }

  for (const key of Object.keys(candProps)) {
    if (!(key in baseProps)) {
      nonBreaking.push({
        json_path: `${ptr}/properties/${key}`,
        change_type: "property_added",
        previous_rule: "absent",
        new_rule: "present",
      });
    }
  }

  // 7. Array items recursion
  if (
    base.items &&
    typeof base.items === "object" &&
    !Array.isArray(base.items) &&
    cand.items &&
    typeof cand.items === "object" &&
    !Array.isArray(cand.items)
  ) {
    compareSchemas(
      base.items as Record<string, unknown>,
      cand.items as Record<string, unknown>,
      direction,
      `${ptr}/items`,
      breaking,
      nonBreaking,
    );
  }
}

export function runSchemaDriftDiff(input: SchemaDriftInput): Record<string, unknown> {
  const breaking: SchemaDelta[] = [];
  const nonBreaking: SchemaDelta[] = [];

  compareSchemas(
    input.baseline_schema,
    input.candidate_schema,
    input.contract_direction,
    "#",
    breaking,
    nonBreaking,
  );

  let recommendedBump: "none" | "patch" | "minor" | "major" = "none";
  if (breaking.length > 0) {
    recommendedBump = "major";
  } else if (nonBreaking.length > 0) {
    recommendedBump = "minor";
  }

  return {
    backward_compatible: breaking.length === 0,
    breaking_changes: breaking,
    non_breaking_changes: nonBreaking,
    recommended_semver_bump: recommendedBump,
    ...(input.baseline_version ? { baseline_version: input.baseline_version } : {}),
  };
}
