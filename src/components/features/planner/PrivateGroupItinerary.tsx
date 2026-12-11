"use client";

import { useEffect, useState } from "react";
import { useBrowserLocales } from "@/lib/browser-locales";

type Item = { id: string; title: string; startsAt: string; endsAt: string; timeZone: string };
type SharedItem = Item & { canRetract: boolean };
const endpoint = "/api/v1/planning-groups/itinerary";

export function PrivateGroupItinerary({ groupId, role, subject, from, to }: {
  groupId: string; role: "OWNER" | "EDITOR" | "VIEWER"; subject: string; from: string; to: string;
}) {
  const browserLocales = useBrowserLocales();
  const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
  const [items, setItems] = useState<SharedItem[] | null>(null);
  const [slots, setSlots] = useState<Item[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState("");
  const [retract, setRetract] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const range = new URLSearchParams({ from, to }).toString();
  const itineraryUrl = endpoint + "?" + range + "&groupId=" + encodeURIComponent(groupId);

  useEffect(() => {
    const controller = new AbortController();
    const options = { headers: { "X-Escapade-Subject": subject }, cache: "no-store" as const, signal: controller.signal };
    fetch(itineraryUrl, options).then(async response => {
      if (!response.ok) throw new Error();
      const { items } = await response.json();
      if (!controller.signal.aborted) setItems(items);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load the shared itinerary."); });
    if (role !== "VIEWER") {
      fetch("/api/v1/planner/slots?" + range, options).then(async response => {
        if (!response.ok) throw new Error();
        const page = await response.json();
        if (!controller.signal.aborted) {
          setSlots(page.slots);
          setCursor(page.nextCursor);
        }
      }).catch(() => { if (!controller.signal.aborted) setError("Could not load your synced activities."); });
    }
    return () => controller.abort();
  }, [itineraryUrl, range, role, subject]);

  async function loadMore() {
    if (!cursor) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/v1/planner/slots?" + range + "&after=" + encodeURIComponent(cursor), {
        headers: { "X-Escapade-Subject": subject }, cache: "no-store",
      });
      if (!response.ok) throw new Error();
      const page = await response.json();
      setSlots(previous => [...previous, ...page.slots]);
      setCursor(page.nextCursor);
    } catch {
      setError("Could not load more synced activities.");
    } finally {
      setBusy(false);
    }
  }

  async function modify(method: "POST" | "DELETE", id: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const headers = { "X-Escapade-Subject": subject, "Content-Type": "application/json" };
      const response = await fetch(endpoint, { method, headers, body: JSON.stringify({
        groupId, confirmed: true, ...(method === "POST" ? { slotId: id } : { itemId: id }),
      }) });
      if (!response.ok) throw new Error();
      const refreshed = await fetch(itineraryUrl, { headers, cache: "no-store" });
      if (!refreshed.ok) throw new Error();
      setItems((await refreshed.json()).items);
      setSelected("");
      setRetract(null);
      setNotice(method === "POST" ? "Activity shared." : "Shared activity withdrawn.");
    } catch {
      setError("Could not confirm the itinerary change. Reload to check the latest itinerary.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3 border-t border-[var(--color-border)] pt-2">
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {!items && !error && <p role="status">Loading shared itinerary…</p>}
    {items?.length === 0 && <p>No shared activities this week.</p>}
    {!!items?.length && <ul className="space-y-2">{items.map(item => <li key={item.id}>
      <p>{item.title}</p>
      <p className="text-sm text-[var(--color-text-secondary)]">
        <time dateTime={item.startsAt}>{formatTime(item.startsAt, item.timeZone, locales)}</time>
        {" to "}
        <time dateTime={item.endsAt}>{formatTime(item.endsAt, item.timeZone, locales)}</time>
      </p>
      {item.canRetract && (retract === item.id ? <div>
        <p>Remove this activity from the group itinerary?</p>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => void modify("DELETE", item.id)}>Confirm withdraw activity</button>
        <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setRetract(null)}>Keep shared activity</button>
      </div> : <button type="button" className="btn-secondary" disabled={busy}
        onClick={() => setRetract(item.id)}>Withdraw {item.title}</button>)}
    </li>)}</ul>}
    {role !== "VIEWER" && <form className="space-y-2" onSubmit={event => {
      event.preventDefault();
      if (selected && !busy) void modify("POST", selected);
    }}>
      <label className="block">Synced activity to share
        <select className="block rounded border px-2 py-1" disabled={busy} value={selected}
          onChange={event => setSelected(event.target.value)}>
          <option value="">Choose an activity</option>
          {slots.map(slot => <option key={slot.id} value={slot.id}>{slot.title} · {formatTime(slot.startsAt, slot.timeZone, locales)}</option>)}
        </select>
      </label>
      {cursor && <button type="button" className="btn-secondary" disabled={busy} onClick={() => void loadMore()}>Load more synced activities</button>}
      <p className="text-sm">Sharing copies the activity’s title and time to this group.</p>
      <button className="btn-primary" type="submit" disabled={busy || !selected}>Share selected activity</button>
    </form>}
  </div>;
}

function formatTime(instant: string, timeZone: string, locales: string[]) {
  return new Date(instant).toLocaleString(locales, {
    timeZone, calendar: "gregory", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
}
