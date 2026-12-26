// Occurrences are counted from an anchor (the original transaction date), so a
// schedule that starts on the 31st returns to the 31st after a short month.

function addMonthsClamped(date, months) {
  const result = new Date(date);
  const day = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)
  ).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

/** The n-th occurrence after the anchor date. */
export function occurrence(anchor, interval, n) {
  const date = new Date(anchor);
  switch (interval) {
    case "DAILY":
      date.setUTCDate(date.getUTCDate() + n);
      return date;
    case "WEEKLY":
      date.setUTCDate(date.getUTCDate() + 7 * n);
      return date;
    case "MONTHLY":
      return addMonthsClamped(date, n);
    case "YEARLY":
      return addMonthsClamped(date, 12 * n);
    default:
      throw new Error(`Unknown recurring interval: ${interval}`);
  }
}

/** First occurrence strictly after `after` (and after the anchor itself). */
export function nextOccurrenceAfter(anchor, interval, after = anchor) {
  const limit = new Date(after).getTime();
  let n = 1;
  let next = occurrence(anchor, interval, n);
  while (next.getTime() <= limit) {
    n += 1;
    next = occurrence(anchor, interval, n);
  }
  return next;
}

// A new recurring transaction has already been applied to the balance, so it is
// only due once its next date arrives, never just because it was not processed.
export function isDue(transaction, now = new Date()) {
  if (!transaction.isRecurring || !transaction.nextRecurringDate) return false;
  return new Date(transaction.nextRecurringDate) <= now;
}

/** Schedule fields to store when a transaction is created or edited. */
export function scheduleFor(data, original = null) {
  if (!data.isRecurring || !data.recurringInterval) {
    return { nextRecurringDate: null, lastProcessed: null };
  }

  const unchanged =
    original?.isRecurring &&
    original.nextRecurringDate &&
    original.recurringInterval === data.recurringInterval &&
    new Date(original.date).getTime() === new Date(data.date).getTime();

  if (unchanged) {
    return {
      nextRecurringDate: original.nextRecurringDate,
      lastProcessed: original.lastProcessed,
    };
  }

  // Never schedule a date that the job has already posted.
  const lastProcessed = original?.lastProcessed ?? null;
  const after =
    lastProcessed && new Date(lastProcessed) > new Date(data.date)
      ? lastProcessed
      : data.date;

  return {
    nextRecurringDate: nextOccurrenceAfter(
      data.date,
      data.recurringInterval,
      after
    ),
    lastProcessed,
  };
}
