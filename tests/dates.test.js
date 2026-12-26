import { describe, expect, it } from "vitest";
import { isNewMonth, monthRange, previousMonth } from "@/lib/dates";

const inRange = (date, { gte, lt }) => date >= gte && date < lt;

describe("month boundaries", () => {
  const june = monthRange(new Date("2026-06-15T10:00:00Z"));

  it("includes the whole first and last day", () => {
    expect(inRange(new Date("2026-06-01T00:00:00Z"), june)).toBe(true);
    expect(inRange(new Date("2026-06-30T23:59:59.999Z"), june)).toBe(true);
    expect(inRange(new Date("2026-07-01T00:00:00Z"), june)).toBe(false);
    expect(inRange(new Date("2026-05-31T23:59:59.999Z"), june)).toBe(false);
  });

  it("does not overflow when looking back from the 31st", () => {
    const result = previousMonth(new Date("2026-03-31T12:00:00Z"));
    expect(result.toISOString()).toBe("2026-02-01T00:00:00.000Z");
  });

  it("crosses years", () => {
    expect(previousMonth(new Date("2026-01-01T00:00:00Z")).getUTCFullYear()).toBe(
      2025
    );
    expect(
      isNewMonth(new Date("2025-06-01T00:00:00Z"), new Date("2026-06-01T00:00:00Z"))
    ).toBe(true);
  });
});
