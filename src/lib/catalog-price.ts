type CatalogPrice = {
  cost?: number | null;
  costMax?: number | null;
  currency?: string | null;
  isFree: boolean;
};

export function formatCatalogPrice({ cost, costMax, currency = "USD", isFree }: CatalogPrice, locales?: string | string[]) {
  if (isFree) return "Free";
  if (!currency || !/^[A-Z]{3}$/.test(currency)) return "Price unavailable";
  const minimum = typeof cost === "number" && Number.isFinite(cost) && cost > 0 ? cost : null;
  const maximum = typeof costMax === "number" && Number.isFinite(costMax) && costMax > 0 ? costMax : null;
  if (minimum === null && maximum === null) return "Price unavailable";
  if (minimum !== null && maximum !== null && maximum < minimum) return "Price unavailable";
  const money = new Intl.NumberFormat(locales, { style: "currency", currency, currencyDisplay: "code" });
  if (minimum === null) return "Up to " + money.format(maximum!);
  return maximum !== null && maximum > minimum ? money.formatRange(minimum, maximum) : money.format(minimum);
}

export function catalogUsdUpperPrice({ cost, costMax, currency = "USD", isFree }: Omit<CatalogPrice, "isFree"> & { isFree?: boolean }) {
  if (isFree) return 0;
  if (currency !== "USD") return null;
  const upper = Math.max(cost ?? 0, costMax ?? 0);
  return Number.isFinite(upper) && upper > 0 ? upper : null;
}
