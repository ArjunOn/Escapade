"use client";

import { useSyncExternalStore } from "react";

function subscribe(listener: () => void) {
  window.addEventListener("languagechange", listener);
  return () => window.removeEventListener("languagechange", listener);
}

function browserLocales() {
  return navigator.languages.join(",");
}

export function useBrowserLocales() {
  return useSyncExternalStore(subscribe, browserLocales, () => "");
}
