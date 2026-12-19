export const ledgerCurrencies = Intl.supportedValuesOf("currency");
const knownCurrencies = new Set<string>(ledgerCurrencies);
const currencyDigits = new Map<string, number>();

function fractionDigits(currency: string) {
  if (!knownCurrencies.has(currency)) return 0;
  const cached = currencyDigits.get(currency);
  if (cached !== undefined) return cached;
  const digits = new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 0;
  currencyDigits.set(currency, digits);
  return digits;
}

export function ledgerCurrencyFractionDigits(currency: string): number | null {
  return knownCurrencies.has(currency) ? fractionDigits(currency) : null;
}

export function isNonnegativeMinorAmount(value: unknown): value is string {
  return isSignedMinorAmount(value) && BigInt(value) >= BigInt(0);
}

export function isSignedMinorAmount(value: unknown): value is string {
  if (typeof value !== "string" || !/^-?(?:0|[1-9]\d{0,18})$/.test(value)) return false;
  const minor = BigInt(value);
  const maximum = BigInt("9223372036854775807");
  return minor >= -maximum && minor <= maximum;
}

export function ledgerCurrencyUnit(currency: string) {
  return knownCurrencies.has(currency) ? currency : currency + " minor units";
}

export function amountInputToMinor(input: string, currency: string): string | null {
  const digits = ledgerCurrencyFractionDigits(currency);
  if (digits === null) return null;
  const parts = /^(\d{1,19})(?:\.(\d{1,19}))?$/.exec(input.trim());
  if (!parts || parts[1].length > 19 - digits || (parts[2]?.length ?? 0) > digits) return null;
  const minor = BigInt(parts[1] + (parts[2] ?? "").padEnd(digits, "0"));
  return minor <= BigInt("9223372036854775807") ? minor.toString() : null;
}

export function usdInputToMinor(input: string) {
  return amountInputToMinor(input, "USD");
}

export function minorToAmountInput(amountMinor: string, currency: string) {
  const fraction = fractionDigits(currency);
  if (!fraction) return amountMinor;
  const negative = amountMinor.startsWith("-");
  const digits = (negative ? amountMinor.slice(1) : amountMinor).padStart(fraction + 1, "0");
  return (negative ? "-" : "") + digits.slice(0, -fraction) + "." + digits.slice(-fraction);
}

export function formatLedgerAmount(amountMinor: string, currency: string, locales?: string | string[]): string {
  const amount = minorToAmountInput(amountMinor, currency);
  if (locales && knownCurrencies.has(currency) && /^-?\d+$/.test(amountMinor)) {
    const [whole, fraction] = amount.split(".");
    const formatter = new Intl.NumberFormat(locales, { style: "currency", currency });
    const number = whole === "-0" ? -0 : BigInt(whole);
    if (!fraction) return formatter.format(number);
    const digitFormatter = new Intl.NumberFormat(formatter.resolvedOptions().locale, { useGrouping: false });
    const localizedFraction = Array.from(fraction, digit => digitFormatter.format(BigInt(digit))).join("");
    return formatter.formatToParts(number).map(part =>
      part.type === "fraction" ? localizedFraction : part.value).join("");
  }
  if (currency === "USD") return amount.startsWith("-") ? "-$" + amount.slice(1) : "$" + amount;
  return amount + " " + ledgerCurrencyUnit(currency);
}
