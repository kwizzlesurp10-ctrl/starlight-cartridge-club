import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSparkMeter } from "../src/spark-meter.ts";
import { getConfig } from "../src/config.ts";

describe("spark-meter", () => {
  it("lists ten paid cabinets with payTo unchanged", () => {
    const meter = buildSparkMeter(getConfig()) as {
      pay_to: string;
      totals: { paid_cabinets: number; min_micro_usd: string };
    };
    assert.equal(meter.totals.paid_cabinets, 10);
    assert.equal(meter.pay_to.toLowerCase(), "0x0d25a44f74868ece53b305c97139cf4b62963410");
    assert.equal(meter.totals.min_micro_usd, "2000");
  });
});