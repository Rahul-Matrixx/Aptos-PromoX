const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Format integer paise into INR currency display (e.g., 149900 -> "₹1,499.00").
 * All monetary arithmetic happens in the backend in integer paise.
 */
export function formatInr(amountMinor: number): string {
  return inrFormatter.format(amountMinor / 100);
}
