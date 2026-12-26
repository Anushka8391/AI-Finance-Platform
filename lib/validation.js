// Server-side input validation. Server actions are public HTTP endpoints, so
// nothing sent by the browser is trusted. z.object() drops unknown keys, which
// stops callers from setting columns such as userId or balance.
import { z } from "zod";
import { defaultCategories } from "@/data/categories";

const MAX_MONEY = 1_000_000_000_000;

const money = z.coerce
  .number()
  .finite()
  .min(-MAX_MONEY)
  .max(MAX_MONEY)
  .transform((n) => Math.round(n * 100) / 100);

const positiveMoney = money.refine((n) => n > 0, "Amount must be positive");

export const idSchema = z.string().min(1).max(64);

export const idListSchema = z.array(idSchema).min(1).max(1000);

export const accountInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(60),
  type: z.enum(["CURRENT", "SAVINGS"]),
  balance: z
    .union([z.string().trim().min(1, "Initial balance is required"), z.number()])
    .pipe(money),
  isDefault: z.boolean().default(false),
});

export const transactionInputSchema = z
  .object({
    type: z.enum(["INCOME", "EXPENSE"]),
    amount: z.union([z.string().trim().min(1), z.number()]).pipe(positiveMoney),
    description: z.string().max(500).nullish(),
    date: z
      .date()
      .min(new Date("1900-01-01"))
      .max(new Date("2100-01-01")),
    accountId: idSchema,
    category: z.string().min(1),
    isRecurring: z.boolean().default(false),
    recurringInterval: z
      .enum(["DAILY", "WEEKLY", "MONTHLY", "YEARLY"])
      .nullish(),
  })
  .superRefine((data, ctx) => {
    const known = defaultCategories.some(
      (c) => c.id === data.category && c.type === data.type
    );
    if (!known) {
      ctx.addIssue({
        code: "custom",
        message: "Category does not match the transaction type",
        path: ["category"],
      });
    }
    if (data.isRecurring && !data.recurringInterval) {
      ctx.addIssue({
        code: "custom",
        message: "Recurring interval is required for recurring transactions",
        path: ["recurringInterval"],
      });
    }
  })
  .transform((data) => ({
    ...data,
    recurringInterval: data.isRecurring ? data.recurringInterval : null,
  }));

export const budgetAmountSchema = positiveMoney;

export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

export const receiptFileSchema = z.object({
  size: z
    .number()
    .positive()
    .max(RECEIPT_MAX_BYTES, "File size should be less than 5MB"),
  type: z.enum(RECEIPT_TYPES, { error: "Unsupported image type" }),
});

/** Shape expected back from the model when it reads a receipt. */
export const receiptResultSchema = z.object({
  amount: z.coerce.number().positive().max(MAX_MONEY),
  date: z.coerce.date(),
  description: z.string().max(500).catch(""),
  merchantName: z.string().max(200).catch(""),
  category: z
    .enum(
      defaultCategories.filter((c) => c.type === "EXPENSE").map((c) => c.id)
    )
    .catch("other-expense"),
});

/** Parse or throw an Error carrying the first readable message. */
export function parseInput(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message || "Invalid input");
  }
  return result.data;
}
