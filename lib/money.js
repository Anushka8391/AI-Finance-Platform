import { Prisma } from "@prisma/client";

// All balance arithmetic goes through Prisma.Decimal. Using "+" on Decimal
// objects concatenates strings, and floats drift.
const Decimal = Prisma.Decimal;

/** Effect a transaction has on its account balance. */
export function signedAmount(type, amount) {
  const value = new Decimal(amount);
  return type === "EXPENSE" ? value.negated() : value;
}

function addChange(changes, accountId, delta) {
  changes[accountId] = (changes[accountId] ?? new Decimal(0)).plus(delta);
}

/** Balance adjustment per account needed to undo the given transactions. */
export function balanceChangesForDeletion(transactions) {
  const changes = {};
  for (const t of transactions) {
    addChange(changes, t.accountId, signedAmount(t.type, t.amount).negated());
  }
  return changes;
}

/** Balance adjustment per account when a transaction is edited or moved. */
export function balanceChangesForUpdate(before, after) {
  const changes = {};
  addChange(
    changes,
    before.accountId,
    signedAmount(before.type, before.amount).negated()
  );
  addChange(changes, after.accountId, signedAmount(after.type, after.amount));
  return changes;
}

/** Totals for a list of transactions, returned as plain numbers. */
export function summarizeTransactions(transactions) {
  let income = new Decimal(0);
  let expenses = new Decimal(0);
  const byCategory = {};

  for (const t of transactions) {
    if (t.type === "EXPENSE") {
      expenses = expenses.plus(t.amount);
      addChange(byCategory, t.category, t.amount);
    } else {
      income = income.plus(t.amount);
    }
  }

  return {
    totalIncome: income.toNumber(),
    totalExpenses: expenses.toNumber(),
    byCategory: Object.fromEntries(
      Object.entries(byCategory).map(([k, v]) => [k, v.toNumber()])
    ),
    transactionCount: transactions.length,
  };
}
