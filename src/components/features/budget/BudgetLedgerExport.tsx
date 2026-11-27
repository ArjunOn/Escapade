"use client";

import { useEffect, useRef, useState } from "react";

export function BudgetLedgerExport({ periodId, subject }: { periodId: string; subject: string }) {
  const request = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/budgets/" + encodeURIComponent(periodId) + "/export", {
        cache: "no-store", signal: controller.signal, headers: { "X-Escapade-Subject": subject },
      });
      if (!response.ok) {
        setError(response.status === 422 ? "This ledger is too large to download." : "Could not download this ledger.");
        return;
      }
      const file = await response.blob();
      if (controller.signal.aborted) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "escapade-budget.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      if (!controller.signal.aborted) setError("Could not download this ledger.");
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return <details className="space-y-2 border-t pt-3 text-sm">
    <summary className="cursor-pointer font-medium">Export selected budget</summary>
    <p>The JSON file includes this budget’s expenses, descriptions, and commitments.</p>
    <button type="button" className="btn-secondary" disabled={busy} onClick={() => void download()}>
      {busy ? "Preparing ledger…" : "Download budget ledger"}
    </button>
    {error && <p role="alert">{error}</p>}
  </details>;
}
