export function usdInputToMinor(input: string): string | null {
  const parts = /^(\d{1,17})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!parts) return null;
  const cents = BigInt(parts[1]) * BigInt(100) + BigInt((parts[2] ?? "").padEnd(2, "0"));
  return cents <= BigInt("9223372036854775807") ? cents.toString() : null;
}

export function formatLedgerAmount(amountMinor: string, currency: string): string {
  if (currency !== "USD") return amountMinor + " " + currency + " minor units";
  const negative = amountMinor.startsWith("-");
  const digits = (negative ? amountMinor.slice(1) : amountMinor).padStart(3, "0");
  return (negative ? "-$" : "$") + digits.slice(0, -2) + "." + digits.slice(-2);
}
