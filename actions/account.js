"use server";

import { db } from "@/lib/prisma";
import { auth } from "@clerk/nextjs/server";
import { revalidatePath } from "next/cache";
import { balanceChangesForDeletion } from "@/lib/money";
import { serializeDecimals } from "@/lib/serialize";
import { idListSchema, idSchema, parseInput } from "@/lib/validation";

async function requireUser() {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });
  if (!user) throw new Error("User not found");

  return user;
}

export async function getAccountWithTransactions(accountId) {
  const user = await requireUser();
  const id = parseInput(idSchema, accountId);

  const account = await db.account.findUnique({
    where: { id, userId: user.id },
    include: {
      transactions: {
        orderBy: { date: "desc" },
      },
      _count: {
        select: { transactions: true },
      },
    },
  });

  if (!account) return null;

  return {
    ...serializeDecimals(account),
    transactions: account.transactions.map(serializeDecimals),
  };
}

export async function bulkDeleteTransactions(transactionIds) {
  try {
    const user = await requireUser();
    const ids = parseInput(idListSchema, transactionIds);

    // Read, delete and adjust in one serializable transaction so two concurrent
    // requests cannot both reverse the same rows.
    await db.$transaction(
      async (tx) => {
        const where = { id: { in: ids }, userId: user.id };
        const transactions = await tx.transaction.findMany({ where });

        await tx.transaction.deleteMany({ where });

        const changes = balanceChangesForDeletion(transactions);
        for (const [accountId, change] of Object.entries(changes)) {
          await tx.account.update({
            where: { id: accountId, userId: user.id },
            data: { balance: { increment: change } },
          });
        }
      },
      { isolationLevel: "Serializable" }
    );

    revalidatePath("/dashboard");
    revalidatePath("/account/[id]", "page");

    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

export async function updateDefaultAccount(accountId) {
  try {
    const user = await requireUser();
    const id = parseInput(idSchema, accountId);

    const account = await db.$transaction(async (tx) => {
      await tx.account.updateMany({
        where: { userId: user.id, isDefault: true },
        data: { isDefault: false },
      });

      // Throws, and rolls back the line above, if the account is not theirs.
      return tx.account.update({
        where: { id, userId: user.id },
        data: { isDefault: true },
      });
    });

    revalidatePath("/dashboard");
    return { success: true, data: serializeDecimals(account) };
  } catch (error) {
    return { success: false, error: error.message };
  }
}
