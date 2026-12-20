"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PLANNER_PROMPT_KEY } from "@/lib/ai-planner-input";
import { usdInputToMinor } from "@/lib/budget-display";

type Activity = { id: string; title: string; category: string; description: string | null; costMinor: string; currency: string };
type Page = { activities: Activity[]; nextCursor: string | null };
const input = "input-field";

export function PrivateActivities() {
  const [rows, setRows] = useState<Activity[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [query, setQuery] = useState({ q: "", category: "" });
  const [revision, setRevision] = useState(0);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const retry = useRef<{ payload: string; id: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/v1/activities?" + new URLSearchParams(query), { signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Activities unavailable");
        const page: Page = await response.json();
        if (controller.signal.aborted) return;
        setRows(page.activities); setCursor(page.nextCursor);
      }).catch(() => { if (!controller.signal.aborted) setError("Could not load private activities."); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, revision]);

  async function loadMore() {
    if (!cursor || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/v1/activities?" + new URLSearchParams({ ...query, after: cursor }), { cache: "no-store" });
      if (!response.ok) throw new Error("Activities unavailable");
      const page: Page = await response.json();
      setRows(previous => [...previous, ...page.activities]); setCursor(page.nextCursor);
    } catch { setError("Could not load more private activities."); }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const costMinor = usdInputToMinor(String(values.get("cost") || "0"));
    if (costMinor === null) {
      setError("Enter a valid USD cost.");
      return;
    }
    const latitude = String(values.get("latitude") ?? "").trim();
    const longitude = String(values.get("longitude") ?? "").trim();
    if (Boolean(latitude) !== Boolean(longitude)) {
      setError("Enter both venue coordinates or leave both blank.");
      return;
    }
    const data = { title: values.get("title"), category: values.get("category"), description: values.get("description"), costMinor,
      ...(latitude && { lat: Number(latitude), lng: Number(longitude) }) };
    const payload = JSON.stringify(data);
    const operationId = retry.current?.payload === payload ? retry.current.id : crypto.randomUUID();
    retry.current = { payload, id: operationId };
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/v1/activities", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...data, operationId }),
      });
      if (!response.ok) {
        setError(response.status === 400 ? "Check the activity details and venue coordinates." : "Could not save the activity. Retry with the same details.");
        return;
      }
      form.reset(); retry.current = null;
      setNotice("Private activity saved.");
      setLoading(true); setRevision(value => value + 1);
    } catch { setError("Connection interrupted. Retry with the same details."); }
    finally { setBusy(false); }
  }

  return <section className="card space-y-3 p-4" aria-label="Private activities">
    <h2 className="text-sm font-semibold">Private activities</h2>
    <form className="grid gap-2 sm:grid-cols-3" onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      setLoading(true); setError(""); setQuery({ q: String(values.get("q") ?? ""), category: String(values.get("category") ?? "") });
    }}>
      <label className="text-sm">Search<input name="q" maxLength={160} className={input} /></label>
      <label className="text-sm">Category<input name="category" maxLength={80} className={input} /></label>
      <span className="flex gap-2 self-end">
        <button type="submit" disabled={busy || loading} className="btn-secondary flex-1">Search private activities</button>
        <button type="button" className="btn-secondary" onClick={event => {
          const text = String(new FormData(event.currentTarget.form ?? undefined).get("q") ?? "").trim();
          if (!text) return;
          sessionStorage.setItem(PLANNER_PROMPT_KEY, text);
          router.push("/ai");
        }}>Ask AI</button>
      </span>
    </form>
    {loading && <p role="status">Loading private activities…</p>}
    {error && <p role="alert" className="text-[var(--color-text-error)]">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!loading && !error && !rows.length && <p>No matching private activities.</p>}
    <ul className="divide-y divide-[var(--color-border)]">
      {rows.map(row => <li key={row.id} className="flex flex-wrap gap-2 py-2 text-sm">
        <div className="mr-auto">
          <p className="font-medium">{row.title}</p>
          <p>{row.category} · <LedgerAmount amountMinor={row.costMinor} currency={row.currency} /></p>
          {row.description && <p>{row.description}</p>}
        </div>
        <Link href={"/planner?activity=" + encodeURIComponent(row.id) + "#synced-schedule"} className="btn-secondary self-start">Schedule</Link>
      </li>)}
    </ul>
    {cursor && <button type="button" disabled={busy || loading} className="btn-secondary" onClick={loadMore}>Load more activities</button>}
    <form onSubmit={create} className="space-y-2 border-t border-[var(--color-border)] pt-3">
      <h3 className="text-sm font-semibold">Add private activity</h3>
      <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
        <label className="text-sm">Title<input name="title" required maxLength={160} className={input} /></label>
        <label className="text-sm">Category<input name="category" required maxLength={80} className={input} /></label>
        <label className="text-sm">Description<textarea name="description" maxLength={2000} className={input} /></label>
        <label className="text-sm">Estimated cost (USD)<input name="cost" inputMode="decimal" className={input} /></label>
        <label className="text-sm">Private venue latitude (optional)<input name="latitude" type="number" min={-90} max={90} step="any" className={input} /></label>
        <label className="text-sm">Private venue longitude (optional)<input name="longitude" type="number" min={-180} max={180} step="any" className={input} /></label>
      </fieldset>
      <button type="submit" disabled={busy || loading} className="btn-primary">{busy ? "Working…" : "Save activity"}</button>
    </form>
  </section>;
}

import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
