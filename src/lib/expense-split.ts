export function splitExpenseEqually(amountMinor: string, people: number) {
  if (!/^[1-9]\d{0,18}$/.test(amountMinor) || !Number.isInteger(people) || people < 2 || people > 100) return null;
  const amount = BigInt(amountMinor);
  if (amount > BigInt("9223372036854775807")) return null;
  const count = BigInt(people);
  const base = amount / count;
  const remainder = Number(amount % count);
  return {
    baseMinor: base.toString(),
    extraMinor: (base + BigInt(1)).toString(),
    baseCount: people - remainder,
    extraCount: remainder,
  };
}
