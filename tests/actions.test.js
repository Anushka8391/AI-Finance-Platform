// Server actions against a fake database: no live services are touched.
import { Prisma } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const tx = {
  transaction: {
    findUnique: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
  },
  account: { findUnique: vi.fn(), update: vi.fn() },
};
const db = {
  user: { findUnique: vi.fn() },
  $transaction: vi.fn((fn) => fn(tx)),
};
const auth = vi.fn();
const protect = vi.fn();

vi.mock("@/lib/prisma", () => ({ db }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@arcjet/next", () => ({ request: vi.fn() }));
vi.mock("@/lib/arcjet", () => ({
  default: { protect },
  scanLimiter: { protect },
}));
vi.mock("@/lib/gemini", () => ({ readReceipt: vi.fn() }));

const { scanReceipt, updateTransaction } = await import(
  "@/actions/transaction"
);
const { bulkDeleteTransactions } = await import("@/actions/account");

const D = (v) => new Prisma.Decimal(v);
const original = {
  id: "t1",
  type: "EXPENSE",
  amount: D(20),
  accountId: "mine",
  isRecurring: false,
};
const edit = {
  type: "EXPENSE",
  amount: 20,
  date: new Date("2026-06-01"),
  accountId: "other",
  category: "food",
  isRecurring: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ userId: "clerk_1" });
  db.user.findUnique.mockResolvedValue({ id: "u1" });
  protect.mockResolvedValue({ isDenied: () => false });
});

describe("server actions", () => {
  it("refuses to move a transaction into another user's account", async () => {
    tx.transaction.findUnique.mockResolvedValue(original);
    tx.account.findUnique.mockResolvedValue(null);

    await expect(updateTransaction("t1", edit)).rejects.toThrow(
      "Account not found"
    );
    expect(tx.account.findUnique).toHaveBeenCalledWith({
      where: { id: "other", userId: "u1" },
    });
    expect(tx.transaction.update).not.toHaveBeenCalled();
    expect(tx.account.update).not.toHaveBeenCalled();
  });

  it("updates both balances when a transaction moves", async () => {
    tx.transaction.findUnique.mockResolvedValue(original);
    tx.account.findUnique.mockResolvedValue({ id: "other" });
    tx.transaction.update.mockResolvedValue({
      ...original,
      accountId: "other",
    });

    await updateTransaction("t1", edit);

    const changes = tx.account.update.mock.calls.map(([args]) => [
      args.where.id,
      args.data.balance.increment.toString(),
    ]);
    expect(changes).toEqual([
      ["mine", "20"],
      ["other", "-20"],
    ]);
  });

  it("restores the right balance after a bulk delete", async () => {
    tx.transaction.findMany.mockResolvedValue([
      original,
      { ...original, id: "t2", amount: D(30) },
    ]);

    expect(await bulkDeleteTransactions(["t1", "t2"])).toEqual({
      success: true,
    });
    const [args] = tx.account.update.mock.calls[0];
    expect(args.data.balance.increment.toString()).toBe("50");
  });

  it("requires sign-in before scanning a receipt", async () => {
    auth.mockResolvedValue({ userId: null });
    await expect(scanReceipt({})).rejects.toThrow("Unauthorized");
    expect(protect).not.toHaveBeenCalled();
  });

  it("enforces the scan rate limit", async () => {
    protect.mockResolvedValue({ isDenied: () => true });
    await expect(scanReceipt({})).rejects.toThrow("Too many receipt scans");
  });
});
