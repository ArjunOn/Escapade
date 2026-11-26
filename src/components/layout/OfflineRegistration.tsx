"use client";

import { useEffect } from "react";

export function OfflineRegistration() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/escapade-sw.js").catch(() => {
      // The online application remains available when browser policy disables service workers.
    });
  }, []);
  return null;
}
