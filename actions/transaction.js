"use server";

import { auth } from "@clerk/nextjs/server";
import { db } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import aj, { scanLimiter } from "@/lib/arcjet";
import { request } from "@arcjet/next";
import { balanceChangesForUpdate, signedAmount } from "@/lib/money";
import { scheduleFor } from "@/lib/recurrence";
import { readReceipt } from "@/lib/gemini";
import {
  idSchema,
  parseInput,
  receiptFileSchema,
  transactionInputSchema,
} from "@/lib/validation";

const serializeAmount = (obj) => ({
  ...obj,
  amount: obj.amount.toNumber(),
});

// Create Transaction
export async function createTransaction(data) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    // Get request data for ArcJet
    const req = await request();

    // Check rate limit
    const decision = await aj.protect(req, {
      userId,
      requested: 1, // Specify how many tokens to consume
    });

    if (decision.isDenied()) {
      if (decision.reason.isRateLimit()) {
        const { remaining, reset } = decision.reason;
        console.error({
          code: "RATE_LIMIT_EXCEEDED",
          details: {
            remaining,
            resetInSeconds: reset,
          },
        });

        throw new Error("Too many requests. Please try again later.");
      }

      throw new Error("Request blocked");
    }

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) {
      throw new Error("User not found");
    }

    const input = parseInput(transactionInputSchema, data);

    const account = await db.account.findUnique({
      where: {
        id: input.accountId,
        userId: user.id,
      },
    });

    if (!account) {
      throw new Error("Account not found");
    }

    // Create transaction and update account balance
    const transaction = await db.$transaction(async (tx) => {
      const newTransaction = await tx.transaction.create({
        data: {
          ...input,
          ...scheduleFor(input),
          userId: user.id,
        },
      });

      // Increment in the database so concurrent writes are not lost
      await tx.account.update({
        where: { id: account.id, userId: user.id },
        data: {
          balance: { increment: signedAmount(input.type, input.amount) },
        },
      });

      return newTransaction;
    });

    revalidatePath("/dashboard");
    revalidatePath(`/account/${transaction.accountId}`);

    return { success: true, data: serializeAmount(transaction) };
  } catch (error) {
    throw new Error(error.message);
  }
}

export async function getTransaction(id) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  const user = await db.user.findUnique({
    where: { clerkUserId: userId },
  });

  if (!user) throw new Error("User not found");

  const transaction = await db.transaction.findUnique({
    where: {
      id: parseInput(idSchema, id),
      userId: user.id,
    },
  });

  if (!transaction) throw new Error("Transaction not found");

  return serializeAmount(transaction);
}

export async function updateTransaction(id, data) {
  try {
    const { userId } = await auth();
    if (!userId) throw new Error("Unauthorized");

    const user = await db.user.findUnique({
      where: { clerkUserId: userId },
    });

    if (!user) throw new Error("User not found");

    const transactionId = parseInput(idSchema, id);
    const input = parseInput(transactionInputSchema, data);

    const { updated, previousAccountId } = await db.$transaction(
      async (tx) => {
        const original = await tx.transaction.findUnique({
          where: { id: transactionId, userId: user.id },
        });
        if (!original) throw new Error("Transaction not found");

        // The target account must belong to the caller too
        const target = await tx.account.findUnique({
          where: { id: input.accountId, userId: user.id },
        });
        if (!target) throw new Error("Account not found");

        const updated = await tx.transaction.update({
          where: { id: transactionId, userId: user.id },
          data: { ...input, ...scheduleFor(input, original) },
        });

        // Reverse the old effect and apply the new one, on both accounts
        // when the transaction was moved
        const changes = balanceChangesForUpdate(original, input);
        for (const [accountId, change] of Object.entries(changes)) {
          await tx.account.update({
            where: { id: accountId, userId: user.id },
            data: { balance: { increment: change } },
          });
        }

        return { updated, previousAccountId: original.accountId };
      },
      { isolationLevel: "Serializable" }
    );

    revalidatePath("/dashboard");
    revalidatePath(`/account/${previousAccountId}`);
    revalidatePath(`/account/${updated.accountId}`);

    return { success: true, data: serializeAmount(updated) };
  } catch (error) {
    throw new Error(error.message);
  }
}

// Scan Receipt
export async function scanReceipt(file) {
  const { userId } = await auth();
  if (!userId) throw new Error("Unauthorized");

  // Each scan is a paid model call, so it has its own limit
  const decision = await scanLimiter.protect(await request(), {
    userId,
    requested: 1,
  });
  if (decision.isDenied()) {
    throw new Error("Too many receipt scans. Please try again later.");
  }

  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("No receipt image received");
  }
  const { type } = parseInput(receiptFileSchema, {
    size: file.size,
    type: file.type,
  });

  try {
    const base64 = Buffer.from(await file.arrayBuffer()).toString("base64");
    return await readReceipt(base64, type);
  } catch (error) {
    console.error("Error scanning receipt:", error);
    throw new Error("Failed to scan receipt");
  }
}
