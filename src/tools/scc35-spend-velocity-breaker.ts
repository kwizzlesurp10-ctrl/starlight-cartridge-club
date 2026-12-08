export interface SpendEvent {
  timestampIso: string;
  amountMicroUsd: string | number;
}

export interface VelocityThresholds {
  perMinuteMicroUsd: string | number;
  perHourMicroUsd: string | number;
  maxBurstCount: number;
}

export interface SpendVelocityBreakerInput {
  walletOrVestId: string;
  recentSpendEvents: SpendEvent[];
  proposedSpendMicroUsd: string | number;
  velocityThresholds: VelocityThresholds;
  evaluationNowIso?: string;
}

function toBigIntMicroUsd(val: string | number): bigint {
  const str = String(val).trim();
  if (!/^\d+$/.test(str)) {
    throw new Error(`Expected non-negative integer micro-USD string, got "${str}"`);
  }
  return BigInt(str);
}

export function runSpendVelocityBreaker(
  input: SpendVelocityBreakerInput,
): Record<string, unknown> {
  const nowMs = input.evaluationNowIso
    ? Date.parse(input.evaluationNowIso)
    : Date.now();
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid evaluationNowIso timestamp: ${input.evaluationNowIso}`);
  }

  const oneMinAgo = nowMs - 60_000;
  const oneHourAgo = nowMs - 3_600_000;

  let burnMin = 0n;
  let burnHour = 0n;
  let burstInMin = 0;
  let oldestMinEventMs: number | null = null;
  let oldestHourEventMs: number | null = null;

  for (const ev of input.recentSpendEvents) {
    const ts = Date.parse(ev.timestampIso);
    if (Number.isNaN(ts) || ts > nowMs + 5_000) continue;
    const amt = toBigIntMicroUsd(ev.amountMicroUsd);

    if (ts >= oneHourAgo) {
      burnHour += amt;
      if (oldestHourEventMs === null || ts < oldestHourEventMs) {
        oldestHourEventMs = ts;
      }
    }
    if (ts >= oneMinAgo) {
      burnMin += amt;
      burstInMin++;
      if (oldestMinEventMs === null || ts < oldestMinEventMs) {
        oldestMinEventMs = ts;
      }
    }
  }

  const proposed = toBigIntMicroUsd(input.proposedSpendMicroUsd);
  const maxPerMin = toBigIntMicroUsd(input.velocityThresholds.perMinuteMicroUsd);
  const maxPerHour = toBigIntMicroUsd(input.velocityThresholds.perHourMicroUsd);
  const maxBurst = Math.max(1, Math.floor(Number(input.velocityThresholds.maxBurstCount)));

  const projectedMin = burnMin + proposed;
  const projectedHour = burnHour + proposed;
  const projectedBurst = burstInMin + 1;

  const reasons: string[] = [];
  let tripped = false;
  let throttled = false;

  if (projectedMin > maxPerMin) {
    tripped = true;
    reasons.push(
      `Projected 60s burn (${projectedMin} µUSD) exceeds perMinuteMicroUsd cap (${maxPerMin} µUSD).`,
    );
  }
  if (projectedHour > maxPerHour) {
    tripped = true;
    reasons.push(
      `Projected 1h burn (${projectedHour} µUSD) exceeds perHourMicroUsd cap (${maxPerHour} µUSD).`,
    );
  }
  if (projectedBurst > maxBurst) {
    tripped = true;
    reasons.push(
      `Projected 60s burst count (${projectedBurst}) exceeds maxBurstCount (${maxBurst}).`,
    );
  }

  // Half-open throttle zone when utilization hits >= 80% of any window
  if (!tripped) {
    if (maxPerMin > 0n && projectedMin * 100n >= maxPerMin * 80n) {
      throttled = true;
      reasons.push("60s rolling burn reached >= 80% utilization; entering half-open throttle.");
    }
    if (maxPerHour > 0n && projectedHour * 100n >= maxPerHour * 80n) {
      throttled = true;
      reasons.push("1h rolling burn reached >= 80% utilization; entering half-open throttle.");
    }
    if (projectedBurst * 100 >= maxBurst * 80) {
      throttled = true;
      reasons.push("60s burst count reached >= 80% of maxBurstCount.");
    }
  }

  const remMin = maxPerMin > projectedMin ? maxPerMin - projectedMin : 0n;
  const remHour = maxPerHour > projectedHour ? maxPerHour - projectedHour : 0n;
  const headroom = tripped ? 0n : remMin < remHour ? remMin : remHour;

  let cooldownSeconds = 0;
  if (tripped) {
    if (projectedMin > maxPerMin || projectedBurst > maxBurst) {
      const waitMs =
        oldestMinEventMs !== null ? Math.max(1_000, oldestMinEventMs + 60_000 - nowMs) : 60_000;
      cooldownSeconds = Math.ceil(waitMs / 1000);
    } else if (projectedHour > maxPerHour) {
      const waitMs =
        oldestHourEventMs !== null
          ? Math.max(10_000, oldestHourEventMs + 3_600_000 - nowMs)
          : 300_000;
      cooldownSeconds = Math.ceil(waitMs / 1000);
    }
  } else if (throttled) {
    cooldownSeconds = 5;
  }

  const breakerState = tripped
    ? "open_tripped"
    : throttled
      ? "half_open_throttle"
      : "closed_allow";

  return {
    walletOrVestId: input.walletOrVestId,
    breakerState,
    rollingBurnPerMinMicroUsd: burnMin.toString(),
    rollingBurnPerHourMicroUsd: burnHour.toString(),
    burstCountInMinute: burstInMin,
    headroomMicroUsd: headroom.toString(),
    cooldownSeconds,
    reasons,
  };
}
