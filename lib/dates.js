// Month boundaries are computed in UTC, which is what a serverless host runs in.
// Ranges are half-open (gte start, lt next month) so the whole last day counts.

export function monthRange(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  return {
    gte: new Date(Date.UTC(year, month, 1)),
    lt: new Date(Date.UTC(year, month + 1, 1)),
  };
}

export function previousMonth(date = new Date()) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
}

export function isNewMonth(previous, current) {
  return monthRange(previous).gte.getTime() !== monthRange(current).gte.getTime();
}
