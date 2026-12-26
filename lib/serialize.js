/** Prisma Decimals cannot cross the server/client boundary, so send numbers. */
export function serializeDecimals(record) {
  const serialized = { ...record };
  for (const key of ["balance", "amount"]) {
    if (serialized[key] != null) serialized[key] = Number(serialized[key]);
  }
  return serialized;
}
