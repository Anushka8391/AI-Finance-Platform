import { inngest } from "./client";
import { db } from "@/lib/prisma";
import EmailTemplate from "@/emails/template";
import { sendEmail } from "@/lib/email";
import { generateInsights } from "@/lib/gemini";
import { monthRange, previousMonth, isNewMonth } from "@/lib/dates";
import { signedAmount, summarizeTransactions } from "@/lib/money";
import { isDue, nextOccurrenceAfter } from "@/lib/recurrence";

// 1. Recurring Transaction Processing with Throttling
export const processRecurringTransaction = inngest.createFunction(
  {
    id: "process-recurring-transaction",
    name: "Process Recurring Transaction",
    throttle: {
      limit: 10, // Process 10 transactions
      period: "1m", // per minute
      key: "event.data.userId", // Throttle per user
    },
  },
  { event: "transaction.recurring.process" },
  async ({ event, step }) => {
    // Validate event data
    if (!event?.data?.transactionId || !event?.data?.userId) {
      console.error("Invalid event data:", event);
      return { error: "Missing required event data" };
    }

    await step.run("process-transaction", async () => {
      const transaction = await db.transaction.findUnique({
        where: {
          id: event.data.transactionId,
          userId: event.data.userId,
        },
      });

      const now = new Date();
      if (!transaction || !isDue(transaction, now)) return;

      await db.$transaction(async (tx) => {
        // Claim this occurrence first. A retry or a duplicate event finds the
        // date already moved, matches no row and posts nothing.
        const claimed = await tx.transaction.updateMany({
          where: {
            id: transaction.id,
            isRecurring: true,
            nextRecurringDate: transaction.nextRecurringDate,
          },
          data: {
            lastProcessed: now,
            nextRecurringDate: nextOccurrenceAfter(
              transaction.date,
              transaction.recurringInterval,
              now
            ),
          },
        });
        if (claimed.count === 0) return;

        await tx.transaction.create({
          data: {
            type: transaction.type,
            amount: transaction.amount,
            description: `${transaction.description || "Transaction"} (Recurring)`,
            date: now,
            category: transaction.category,
            userId: transaction.userId,
            accountId: transaction.accountId,
            isRecurring: false,
          },
        });

        await tx.account.update({
          where: { id: transaction.accountId },
          data: {
            balance: {
              increment: signedAmount(transaction.type, transaction.amount),
            },
          },
        });
      });
    });
  }
);

// Trigger recurring transactions with batching
export const triggerRecurringTransactions = inngest.createFunction(
  {
    id: "trigger-recurring-transactions", // Unique ID,
    name: "Trigger Recurring Transactions",
  },
  { cron: "0 0 * * *" }, // Daily at midnight
  async ({ step }) => {
    const recurringTransactions = await step.run(
      "fetch-recurring-transactions",
      async () => {
        return await db.transaction.findMany({
          where: {
            isRecurring: true,
            status: "COMPLETED",
            nextRecurringDate: {
              lte: new Date(),
            },
          },
        });
      }
    );

    // Send event for each recurring transaction in batches
    if (recurringTransactions.length > 0) {
      const events = recurringTransactions.map((transaction) => ({
        name: "transaction.recurring.process",
        data: {
          transactionId: transaction.id,
          userId: transaction.userId,
        },
      }));

      // Send events directly using inngest.send()
      await inngest.send(events);
    }

    return { triggered: recurringTransactions.length };
  }
);

// 2. Monthly Report Generation
export const generateMonthlyReports = inngest.createFunction(
  {
    id: "generate-monthly-reports",
    name: "Generate Monthly Reports",
  },
  { cron: "0 0 1 * *" }, // First day of each month
  async ({ step }) => {
    const users = await step.run("fetch-users", async () => {
      return await db.user.findMany({
        select: { id: true, email: true, name: true },
      });
    });

    let failed = 0;

    for (const user of users) {
      try {
        await step.run(`generate-report-${user.id}`, async () => {
          const lastMonth = previousMonth();
          const stats = await getMonthlyStats(user.id, lastMonth);
          const monthName = lastMonth.toLocaleString("en-US", {
            month: "long",
            timeZone: "UTC",
          });

          // Generate AI insights
          const insights = await generateInsights(stats, monthName);

          await sendEmail({
            to: user.email,
            subject: `Your Monthly Financial Report - ${monthName}`,
            react: EmailTemplate({
              userName: user.name,
              type: "monthly-report",
              data: {
                stats,
                month: monthName,
                insights,
              },
            }),
          });
        });
      } catch (error) {
        // One bad address must not stop everyone else's report
        failed += 1;
        console.error(`Monthly report failed for user ${user.id}:`, error);
      }
    }

    return { processed: users.length - failed, failed };
  }
);

// 3. Budget Alerts with Event Batching
export const checkBudgetAlerts = inngest.createFunction(
  { id: "check-budget-alerts", name: "Check Budget Alerts" },
  { cron: "0 */6 * * *" }, // Every 6 hours
  async ({ step }) => {
    const budgets = await step.run("fetch-budgets", async () => {
      return await db.budget.findMany({
        include: {
          user: {
            include: {
              accounts: {
                where: {
                  isDefault: true,
                },
              },
            },
          },
        },
      });
    });

    for (const budget of budgets) {
      const defaultAccount = budget.user.accounts[0];
      if (!defaultAccount) continue; // Skip if no default account

      try {
        await step.run(`check-budget-${budget.id}`, async () => {
          // Calculate total expenses for the default account only
          const expenses = await db.transaction.aggregate({
            where: {
              userId: budget.userId,
              accountId: defaultAccount.id, // Only consider default account
              type: "EXPENSE",
              date: monthRange(),
            },
            _sum: {
              amount: true,
            },
          });

          const totalExpenses = Number(expenses._sum.amount ?? 0);
          const budgetAmount = Number(budget.amount);
          const percentageUsed = (totalExpenses / budgetAmount) * 100;

          // Check if we should send an alert
          if (
            percentageUsed >= 80 && // Default threshold of 80%
            (!budget.lastAlertSent ||
              isNewMonth(new Date(budget.lastAlertSent), new Date()))
          ) {
            // Throws on failure, so the alert is retried and not marked sent
            await sendEmail({
              to: budget.user.email,
              subject: `Budget Alert for ${defaultAccount.name}`,
              react: EmailTemplate({
                userName: budget.user.name,
                type: "budget-alert",
                data: {
                  percentageUsed,
                  budgetAmount: budgetAmount.toFixed(2),
                  totalExpenses: totalExpenses.toFixed(2),
                  accountName: defaultAccount.name,
                },
              }),
            });

            // Update last alert sent
            await db.budget.update({
              where: { id: budget.id },
              data: { lastAlertSent: new Date() },
            });
          }
        });
      } catch (error) {
        console.error(`Budget alert failed for budget ${budget.id}:`, error);
      }
    }
  }
);

async function getMonthlyStats(userId, month) {
  const transactions = await db.transaction.findMany({
    where: {
      userId,
      date: monthRange(month),
    },
  });

  return summarizeTransactions(transactions);
}
