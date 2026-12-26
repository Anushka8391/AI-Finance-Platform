import { describe, expect, it } from "vitest";
import {
  accountInputSchema,
  budgetAmountSchema,
  idListSchema,
  parseInput,
  receiptFileSchema,
  receiptResultSchema,
  transactionInputSchema,
} from "@/lib/validation";

const valid = {
  type: "EXPENSE",
  amount: 12.5,
  date: new Date("2026-06-01"),
  accountId: "acc",
  category: "food",
  isRecurring: false,
};

describe("validation", () => {
  it("drops fields the caller must not set", () => {
    const result = parseInput(transactionInputSchema, {
      ...valid,
      userId: "someone-else",
      status: "PENDING",
    });
    expect(result).not.toHaveProperty("userId");
    expect(result).not.toHaveProperty("status");

    const account = parseInput(accountInputSchema, {
      name: "Main",
      type: "CURRENT",
      balance: "10",
      userId: "x",
      id: "y",
    });
    expect(account).toEqual({
      name: "Main",
      type: "CURRENT",
      balance: 10,
      isDefault: false,
    });
  });

  it.each([
    { amount: -5 },
    { amount: 0 },
    { amount: NaN },
    { amount: Infinity },
    { type: "TRANSFER" },
    { category: "salary" },
    { date: new Date("invalid") },
    { isRecurring: true },
    { accountId: "" },
  ])("rejects %o", (override) => {
    expect(
      transactionInputSchema.safeParse({ ...valid, ...override }).success
    ).toBe(false);
  });

  it("rejects bad balances, budgets and id lists", () => {
    const account = { name: "A", type: "SAVINGS" };
    for (const balance of ["", "abc", "  "]) {
      expect(
        accountInputSchema.safeParse({ ...account, balance }).success
      ).toBe(false);
    }
    expect(budgetAmountSchema.safeParse(-1).success).toBe(false);
    expect(idListSchema.safeParse([]).success).toBe(false);
    expect(idListSchema.safeParse([{ not: "" }]).success).toBe(false);
  });

  it("limits receipt uploads", () => {
    expect(
      receiptFileSchema.safeParse({ size: 6 * 1024 * 1024, type: "image/png" })
        .success
    ).toBe(false);
    expect(
      receiptFileSchema.safeParse({ size: 10, type: "text/html" }).success
    ).toBe(false);
  });

  it("rejects a non-receipt and normalizes an unknown category", () => {
    expect(receiptResultSchema.safeParse({}).success).toBe(false);
    expect(
      receiptResultSchema.parse({
        amount: "4.20",
        date: "2026-06-01",
        category: "nonsense",
      }).category
    ).toBe("other-expense");
  });
});
