"use client";

import { useSyncExternalStore } from "react";
import { formatLedgerAmount } from "@/lib/budget-display";

function subscribe(listener: () => void) {
  window.addEventListener("languagechange", listener);
  return () => window.removeEventListener("languagechange", listener);
}

function browserLocales() {
  return navigator.languages.join(",");
}

export function LedgerAmount({ amountMinor, currency }: { amountMinor: string; currency: string }) {
  const locales = useSyncExternalStore(subscribe, browserLocales, () => "");
  return formatLedgerAmount(amountMinor, currency, locales ? locales.split(",") : undefined);
}
