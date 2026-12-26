import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  balanceChangesForDeletion,
  balanceChangesForUpdate,
  signedAmount,
  summarizeTransactions,
} from "@/lib/money";

const D = (v) => new Prisma.Decimal(v);
const tx = (type, amount, accountId = "a", category = "food") => ({
  type,
  amount: D(amount),
  accountId,
  category,
});
const plain = (changes) =>
  Object.fromEntries(Object.entries(changes).map(([k, v]) => [k, v.toString()]));

describe("balance arithmetic", () => {
  it("adds Decimals numerically instead of concatenating them", () => {
    const changes = balanceChangesForDeletion([
      tx("EXPENSE", "20"),
      tx("EXPENSE", "30"),
    ]);
    expect(plain(changes)).toEqual({ a: "50" });
  });

  it("keeps cents exact and separates accounts", () => {
    const changes = balanceChangesForDeletion([
      tx("EXPENSE", "0.1"),
      tx("EXPENSE", "0.2"),
      tx("INCOME", "5", "b"),
    ]);
    expect(plain(changes)).toEqual({ a: "0.3", b: "-5" });
  });

  it("signs amounts by type", () => {
    expect(signedAmount("EXPENSE", 7).toString()).toBe("-7");
    expect(signedAmount("INCOME", 7).toString()).toBe("7");
  });

  it("applies the net difference when edited in place", () => {
    const changes = balanceChangesForUpdate(
      tx("EXPENSE", "20"),
      tx("INCOME", "5")
    );
    expect(plain(changes)).toEqual({ a: "25" });
  });

  it("moves the effect between accounts", () => {
    const changes = balanceChangesForUpdate(
      tx("EXPENSE", "20", "a"),
      tx("EXPENSE", "35", "b")
    );
    expect(plain(changes)).toEqual({ a: "20", b: "-35" });
  });

  it("summarizes a month without float drift", () => {
    expect(
      summarizeTransactions([
        tx("EXPENSE", "0.1"),
        tx("EXPENSE", "0.2"),
        tx("INCOME", "10"),
      ])
    ).toEqual({
      totalIncome: 10,
      totalExpenses: 0.3,
      byCategory: { food: 0.3 },
      transactionCount: 3,
    });
  });
});
