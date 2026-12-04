"use client";

import { useBrowserLocales } from "@/lib/browser-locales";
import { formatLedgerAmount } from "@/lib/budget-display";

export function LedgerAmount({ amountMinor, currency }: { amountMinor: string; currency: string }) {
  const locales = useBrowserLocales();
  return formatLedgerAmount(amountMinor, currency, locales ? locales.split(",") : undefined);
}
