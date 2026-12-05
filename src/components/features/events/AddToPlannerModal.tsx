"use client";

import { DEFAULT_ACTIVITY_MINUTES } from "@/lib/planner-schedule";
import type { CatalogEvent } from "@/lib/types/catalog";
import { useEffect, useId, useRef, useState } from "react";
import { useAppStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { useAuth } from "@/contexts/AuthContext";
import { storePlannerSlotsIfAbsent } from "@/lib/planner-offline";
import { X, Calendar, Clock, DollarSign, MapPin, ExternalLink, Plus, Check } from "lucide-react";
import { format, addDays } from "date-fns";
import type { Category } from "@/lib/types";

interface AddToPlannerModalProps {
  event: CatalogEvent;
  onClose: () => void;
}

const NEXT_DAYS = Array.from({ length: 14 }, (_, i) => {
  const d = addDays(new Date(), i);
  return { label: format(d, "EEE, MMM d"), value: format(d, "yyyy-MM-dd") };
});

function guessCategoryFromEvent(event: CatalogEvent): Category {
  const cat = (event.category || "").toLowerCase();
  if (cat.includes("music") || cat.includes("concert")) return "Events";
  if (cat.includes("sport") || cat.includes("fitness")) return "Sports";
  if (cat.includes("food") || cat.includes("drink")) return "Social";
  if (cat.includes("outdoor") || cat.includes("nature")) return "Outdoor";
  if (cat.includes("wellness") || cat.includes("yoga")) return "Relaxation";
  return "Events";
}

export function AddToPlannerModal({ event, onClose }: AddToPlannerModalProps) {
  const { addActivity } = useAppStore();
  const { toast } = useToast();
  const { user } = useAuth();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const heading = useId();
  const dateId = useId();
  const timeId = useId();
  const costId = useId();
  const costHelpId = useId();
  const needsUsdEstimate = !event.isFree && (event.currency ?? "USD") !== "USD";

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    closeButton.current?.focus();
  }, []);

  const eventDate = event.startDateTime
    ? format(new Date(event.startDateTime), "yyyy-MM-dd")
    : format(new Date(), "yyyy-MM-dd");
  const validDate = NEXT_DAYS.find(d => d.value === eventDate)?.value || NEXT_DAYS[0].value;

  const [date, setDate] = useState(validDate);
  const [time, setTime] = useState(
    event.startDateTime ? format(new Date(event.startDateTime), "HH:mm") : "10:00"
  );
  const catalogMinutes = event.endDateTime
    ? Math.ceil((Date.parse(event.endDateTime) - Date.parse(event.startDateTime)) / 60_000)
    : 0;
  const [durationMinutes, setDurationMinutes] = useState(catalogMinutes > 0 ? catalogMinutes : DEFAULT_ACTIVITY_MINUTES);
  const [cost, setCost] = useState(needsUsdEstimate ? "" : String(event.isFree ? 0 : event.cost ?? 0));
  const [added, setAdded] = useState(false);
  const [syncing, setSyncing] = useState(false);

  async function saveSyncedEvent() {
    if (!user || !event.endDateTime || syncing || added) return;
    setSyncing(true);
    try {
      const startsAt = new Date(event.startDateTime).toISOString();
      const endsAt = new Date(event.endDateTime).toISOString();
      const key = new TextEncoder().encode(JSON.stringify([event.id, startsAt, endsAt]));
      const digest = await crypto.subtle.digest("SHA-256", key);
      const operationId = "catalog_" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      const listing = { catalogEventId: event.id, operationId, title: event.title, startsAt, endsAt, timeZone: "UTC" };
      const response = navigator.onLine ? await fetch("/api/v1/planner/slots", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...listing, expectedSubject: user.id }),
      }).catch(() => null) : null;
      if (!response || response.status >= 500) {
        const queued = await storePlannerSlotsIfAbsent([{ ...listing, subject: user.id }]);
        toast(queued ? "Listing queued. Open the planner to sync when connected."
          : "A save for this listing is already in your planner queue.", "info");
        dialog.current?.close();
        return;
      }
      if (!response.ok) {
        const { code } = await response.json();
        const message = code === "slot_travel_conflict" ? "There is too little estimated travel time between venues."
          : code === "slot_overlaps" ? "This event overlaps a synced activity."
          : code === "catalog_event_changed" || code === "catalog_event_not_found" ? "This listing changed. Refresh the page to review it."
          : "Could not save this synced event.";
        toast(message, "error");
        return;
      }
      toast(`"${event.title}" saved to your synced planner.`);
      dialog.current?.close();
    } catch {
      toast("Could not verify the save. Try saving the same event again.", "error");
    } finally {
      setSyncing(false);
    }
  }

  const handleAdd = () => {
    if (needsUsdEstimate && !cost.trim()) return;
    const costVal = cost.trim() === "" ? 0 : Number(cost);
    const category = guessCategoryFromEvent(event);

    const problem = addActivity({
      id: crypto.randomUUID(),
      title: event.title,
      category,
      date,
      startTime: time,
      durationMinutes,
      cost: costVal,
      completed: false,
      location: event.locationName || event.city || undefined,
      originalEventId: event.id,
    });

    if (problem) {
      toast(problem, "error");
      return;
    }

    setAdded(true);
    toast(`"${event.title}" added to your planner!`);
    setTimeout(() => dialog.current?.close(), 900);
  };

  return (
    <dialog ref={dialog} onClose={onClose} aria-labelledby={heading}
      className="fixed inset-0 m-auto max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-2xl
        bg-[var(--color-surface)] p-0 text-[var(--color-text-primary)] shadow-2xl backdrop:bg-black/40">
        {/* Preview header */}
        <div className="relative h-28 overflow-hidden bg-[var(--color-bg-alt)]">
          {event.imageUrl
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={event.imageUrl} alt={event.title} className="w-full h-full object-cover" />
            : <div className="w-full h-full flex items-center justify-center bg-[var(--color-primary-light)] text-5xl">🎪</div>
          }
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          <div className="absolute bottom-3 left-4 right-10">
            <p className="text-white font-semibold text-sm line-clamp-1">{event.title}</p>
            {event.locationName && (
              <p className="text-white/80 text-xs flex items-center gap-1 mt-0.5">
                <MapPin className="w-3 h-3" />{event.locationName}
              </p>
            )}
          </div>
          <button ref={closeButton} type="button" aria-label="Close listing" onClick={() => dialog.current?.close()}
            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/30 text-white hover:bg-black/50">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <h3 id={heading} className="text-base font-semibold text-[var(--color-text-primary)]">Add to My Week</h3>
          {user && event.endDateTime && <div className="space-y-2">
            <p className="text-sm text-[var(--color-text-secondary)]">Save the listed time and venue to your synced schedule.</p>
            <button type="button" className="btn-secondary" disabled={syncing || added} onClick={() => void saveSyncedEvent()}>
              {syncing ? "Saving synced event…" : "Save listed event to synced planner"}
            </button>
          </div>}

          <div className="space-y-1.5">
            <label htmlFor={dateId} className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" /> Date
            </label>
            <select id={dateId} value={date} onChange={e => setDate(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]">
              {NEXT_DAYS.map(d => (
                <option key={d.value} value={d.value}>
                  {d.label}{d.value === eventDate ? " (event date)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor={timeId} className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" /> Start time
              </label>
              <input id={timeId} type="time" value={time} onChange={e => setTime(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
            </div>
            <div className="space-y-1.5">
              <label htmlFor={costId} className="text-xs font-medium text-[var(--color-text-secondary)] flex items-center gap-1.5">
                <DollarSign className="w-3.5 h-3.5" /> Cost ($)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[var(--color-text-muted)]">$</span>
                <input id={costId} type="number" min={0} step="0.01" value={cost}
                  aria-describedby={needsUsdEstimate ? costHelpId : undefined} onChange={e => setCost(e.target.value)}
                  className="w-full pl-7 pr-3 py-2.5 rounded-xl border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
              </div>
              {needsUsdEstimate && <p id={costHelpId} className="text-xs text-[var(--color-text-secondary)]">
                Enter your own USD amount for this listing. The listed price is in {event.currency}.
              </p>}
            </div>
          </div>

          <label className="block text-xs text-[var(--color-text-secondary)]">
            Duration (minutes)
            <input className="mt-1 w-full px-3 py-2.5 rounded-xl border border-[var(--color-border)] text-sm"
              type="number" min={1} step={1} value={durationMinutes}
              onChange={e => setDurationMinutes(Number(e.target.value))} />
          </label>

          {event.url && (
            <a href={event.url} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-2 text-xs text-[var(--color-primary)] font-medium hover:underline">
              <ExternalLink className="w-3.5 h-3.5" /> View original event page
            </a>
          )}

          <p className="text-xs text-[var(--color-text-secondary)]">
            Adding to this browser keeps the cost as an estimate. Record payments separately in Budget.
          </p>
          <div className="flex gap-3 pt-1">
            <button type="button" onClick={() => dialog.current?.close()}
              className="flex-1 py-2.5 rounded-xl border border-[var(--color-border)] text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)]">
              Cancel
            </button>
            <button type="button" onClick={handleAdd} disabled={added || syncing || (needsUsdEstimate && !cost.trim())}
              className="btn-primary flex-1 gap-2 rounded-xl">
              {added ? <><Check className="w-4 h-4" /> Added!</> : <><Plus className="w-4 h-4" /> Add to this browser</>}
            </button>
          </div>
        </div>
    </dialog>
  );
}
