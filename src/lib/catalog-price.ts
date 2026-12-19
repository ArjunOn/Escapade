import {
  amountInputToMinor,
  isNonnegativeMinorAmount,
  ledgerCurrencyFractionDigits,
  minorToAmountInput,
} from "./budget-display.ts";

type CatalogPrice = {
  id?: string;
  cost?: number | string | null;
  costMax?: number | string | null;
  costMinor?: string | bigint | null;
  costMaxMinor?: string | bigint | null;
  currency?: string | null;
  isFree: boolean;
};

function upperPriceMinor(price: CatalogPrice, currency: string) {
  if (ledgerCurrencyFractionDigits(currency) === null) return null;
  const hasMinimum = price.cost != null || (price.costMinor !== undefined && price.costMinor !== null);
  const hasMaximum = price.costMax != null || (price.costMaxMinor !== undefined && price.costMaxMinor !== null);
  const minimum = hasMinimum ? readMinor(price.cost, price.costMinor, currency) : null;
  const maximum = hasMaximum ? readMinor(price.costMax, price.costMaxMinor, currency) : minimum;
  if ((hasMinimum && minimum === null) || (hasMaximum && maximum === null)) return null;
  if (minimum === null && maximum === null) return null;
  if (minimum !== null && maximum !== null && BigInt(maximum) < BigInt(minimum)) return null;
  return maximum ?? minimum;
}

export function compareCatalogPrices(left: CatalogPrice, right: CatalogPrice, direction: "asc" | "desc" = "asc") {
  const leftCurrency = left.currency && /^[A-Z]{3}$/.test(left.currency) && ledgerCurrencyFractionDigits(left.currency) !== null
    ? left.currency : "ZZZ";
  const rightCurrency = right.currency && /^[A-Z]{3}$/.test(right.currency) && ledgerCurrencyFractionDigits(right.currency) !== null
    ? right.currency : "ZZZ";
  const currencyOrder = leftCurrency.localeCompare(rightCurrency);
  if (currencyOrder !== 0) return currencyOrder;
  const leftMinor = upperPriceMinor(left, leftCurrency);
  const rightMinor = upperPriceMinor(right, rightCurrency);
  if (leftMinor === null || rightMinor === null) {
    if (leftMinor !== rightMinor) return leftMinor === null ? 1 : -1;
    return (left.id ?? "").localeCompare(right.id ?? "");
  }
  const amountOrder = BigInt(leftMinor) === BigInt(rightMinor) ? 0
    : BigInt(leftMinor) < BigInt(rightMinor) ? -1 : 1;
  return (direction === "desc" ? -amountOrder : amountOrder) || (left.id ?? "").localeCompare(right.id ?? "");
}

export function catalogPriceToMinor(value: number | string | null | undefined, currency: string): string | null {
  if (value == null || ledgerCurrencyFractionDigits(currency) === null ||
      (typeof value === "number" && (!Number.isFinite(value) || value < 0))) return null;
  return amountInputToMinor(String(value), currency);
}

function readSuppliedMinor(supplied: string | bigint | null) {
  if (typeof supplied === "bigint") {
    const maximum = BigInt("9223372036854775807");
    return supplied >= BigInt(0) && supplied <= maximum ? supplied.toString() : null;
  }
  return isNonnegativeMinorAmount(supplied) ? supplied : null;
}

function readMinor(value: number | string | null | undefined, supplied: string | bigint | null | undefined, currency: string) {
  if (supplied !== undefined) return supplied === null ? null : readSuppliedMinor(supplied);
  return value == null ? null : catalogPriceToMinor(value, currency);
}

function formatMinor(amountMinor: string, currency: string, locales?: string | string[]) {
  const amount = minorToAmountInput(amountMinor, currency);
  const [whole, fraction] = amount.split(".");
  const formatter = new Intl.NumberFormat(locales, { style: "currency", currency, currencyDisplay: "code" });
  const parts = formatter.formatToParts(BigInt(whole));
  if (!fraction) return parts.map(part => part.value).join("");
  const digitFormatter = new Intl.NumberFormat(formatter.resolvedOptions().locale, { useGrouping: false });
  const localizedFraction = Array.from(fraction, digit => digitFormatter.format(BigInt(digit))).join("");
  return parts.map(part => part.type === "fraction" ? localizedFraction : part.value).join("");
}

export function formatCatalogPrice({
  cost, costMax, costMinor, costMaxMinor, currency = "USD", isFree,
}: CatalogPrice, locales?: string | string[]) {
  if (isFree) return "Free";
  if (!currency || !/^[A-Z]{3}$/.test(currency) || ledgerCurrencyFractionDigits(currency) === null) return "Price unavailable";
  const hasMinimum = cost != null || (costMinor !== undefined && costMinor !== null);
  const hasMaximum = costMax != null || (costMaxMinor !== undefined && costMaxMinor !== null);
  const listedMinimum = hasMinimum ? readMinor(cost, costMinor, currency) : null;
  const listedMaximum = hasMaximum ? readMinor(costMax, costMaxMinor, currency) : null;
  if ((hasMinimum && listedMinimum === null) || (hasMaximum && listedMaximum === null)) return "Price unavailable";
  const minimum = listedMinimum && listedMinimum !== "0" ? listedMinimum : null;
  const maximum = listedMaximum && listedMaximum !== "0" ? listedMaximum : null;
  if (minimum === null && maximum === null) return "Price unavailable";
  if (minimum !== null && maximum !== null && BigInt(maximum) < BigInt(minimum)) return "Price unavailable";
  if (minimum === null) return "Up to " + formatMinor(maximum!, currency, locales);
  return maximum !== null && BigInt(maximum) > BigInt(minimum)
    ? formatMinor(minimum, currency, locales) + " – " + formatMinor(maximum, currency, locales)
    : formatMinor(minimum, currency, locales);
}

export function catalogUsdUpperPriceMinor({
  cost, costMax, costMinor, costMaxMinor, currency = "USD", isFree,
}: Omit<CatalogPrice, "isFree"> & { isFree?: boolean }) {
  if (isFree) return "0";
  if (currency !== "USD") return null;
  const hasCost = cost != null || (costMinor !== undefined && costMinor !== null);
  const hasMaximum = costMax != null || (costMaxMinor !== undefined && costMaxMinor !== null);
  const minimum = hasCost ? readMinor(cost, costMinor, currency) : "0";
  const maximum = hasMaximum ? readMinor(costMax, costMaxMinor, currency) : minimum;
  if (minimum === null || maximum === null) return null;
  const upper = BigInt(minimum) > BigInt(maximum) ? minimum : maximum;
  return BigInt(upper) > BigInt(0) ? upper : null;
}
