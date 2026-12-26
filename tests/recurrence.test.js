import { describe, expect, it } from "vitest";
import {
  isDue,
  nextOccurrenceAfter,
  occurrence,
  scheduleFor,
} from "@/lib/recurrence";

const d = (s) => new Date(`${s}T12:00:00Z`);
const day = (date) => date.toISOString().slice(0, 10);

describe("recurrence", () => {
  it.each([
    ["DAILY", "2026-01-01"],
    ["WEEKLY", "2026-01-07"],
    ["MONTHLY", "2026-01-31"],
    ["YEARLY", "2026-12-31"],
  ])("advances %s from 2025/2026 year end", (interval, expected) => {
    expect(day(occurrence(d("2025-12-31"), interval, 1))).toBe(expected);
  });

  it("clamps to month end without drifting", () => {
    const anchor = d("2026-01-31");
    expect(day(occurrence(anchor, "MONTHLY", 1))).toBe("2026-02-28");
    expect(day(occurrence(anchor, "MONTHLY", 2))).toBe("2026-03-31");
  });

  it("handles leap day yearly", () => {
    expect(day(occurrence(d("2024-02-29"), "YEARLY", 1))).toBe("2025-02-28");
    expect(day(occurrence(d("2024-02-29"), "YEARLY", 4))).toBe("2028-02-29");
  });

  it("skips to the first date after a missed period", () => {
    const next = nextOccurrenceAfter(d("2026-01-15"), "MONTHLY", d("2026-04-20"));
    expect(day(next)).toBe("2026-05-15");
  });

  it("is not due on the day it is created", () => {
    const data = {
      isRecurring: true,
      recurringInterval: "MONTHLY",
      date: d("2026-06-10"),
    };
    const record = { ...data, ...scheduleFor(data) };
    expect(record.lastProcessed).toBeNull();
    expect(isDue(record, d("2026-06-11"))).toBe(false);
    expect(isDue(record, d("2026-07-10"))).toBe(true);
  });

  it("keeps the schedule when an unrelated field is edited", () => {
    const original = {
      isRecurring: true,
      recurringInterval: "MONTHLY",
      date: d("2026-01-10"),
      nextRecurringDate: d("2026-07-10"),
      lastProcessed: d("2026-06-10"),
    };
    expect(
      scheduleFor({ ...original, amount: 99 }, original).nextRecurringDate
    ).toEqual(d("2026-07-10"));
  });

  it("never reschedules into an already posted period", () => {
    const original = {
      isRecurring: true,
      recurringInterval: "MONTHLY",
      date: d("2026-01-10"),
      nextRecurringDate: d("2026-07-10"),
      lastProcessed: d("2026-06-10"),
    };
    const result = scheduleFor(
      { ...original, recurringInterval: "WEEKLY" },
      original
    );
    expect(result.nextRecurringDate > original.lastProcessed).toBe(true);
  });

  it("clears the schedule when recurrence is turned off", () => {
    expect(scheduleFor({ isRecurring: false })).toEqual({
      nextRecurringDate: null,
      lastProcessed: null,
    });
  });
});
