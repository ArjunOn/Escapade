"use client";

import { CatalogDateTime, CatalogPrice } from "@/components/features/events/CatalogDisplay";
import type { CatalogEvent } from "@/lib/types/catalog";
import { useState, useEffect } from "react";
import { useAppStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { AddToPlannerModal } from "@/components/features/events/AddToPlannerModal";
import {
  Star, Clock, MapPin, ExternalLink, Trash2,
  CalendarPlus, Loader2
} from "lucide-react";
import { EventArt } from "@/components/features/events/EventArt";
import { toneStyle } from "@/lib/category-color";
import Link from "next/link";
import { cn } from "@/lib/utils";

export default function SavedPage() {
  const { savedEventIds, toggleSavedEvent } = useAppStore();
  const { toast } = useToast();
  const [events, setEvents] = useState<CatalogEvent[]>([]);
  const [loadedIds, setLoadedIds] = useState<string[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [plannerEvent, setPlannerEvent] = useState<CatalogEvent | null>(null);

  useEffect(() => {
    if (!savedEventIds.length) return;
    const controller = new AbortController();
    async function load() {
      try {
        const found: CatalogEvent[] = [];
        for (let offset = 0; offset < savedEventIds.length; offset += 100) {
          const query = new URLSearchParams();
          for (const id of savedEventIds.slice(offset, offset + 100)) query.append("id", id);
          const res = await fetch(`/api/events?${query}`, { signal: controller.signal });
          if (!res.ok) throw new Error();
          const data: { events: CatalogEvent[] } = await res.json();
          found.push(...data.events);
        }
        if (controller.signal.aborted) return;
        setEvents(found.sort((a, b) => Date.parse(a.startDateTime) - Date.parse(b.startDateTime)));
        setLoadFailed(false);
      } catch {
        if (!controller.signal.aborted) setLoadFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoadedIds(savedEventIds);
      }
    }
    void load();
    return () => controller.abort();
  }, [savedEventIds]);

  const handleUnsave = (id: string, title: string) => {
    toggleSavedEvent(id);
    setEvents(e => e.filter(ev => ev.id !== id));
    toast(`"${title}" removed from saved`, "info");
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-header">Saved Events</h1>
        <p className="page-subtitle">
          {savedEventIds.length} event{savedEventIds.length !== 1 ? "s" : ""} saved
        </p>
      </div>

      {savedEventIds.length > 0 && loadedIds !== savedEventIds ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : savedEventIds.length > 0 && loadFailed ? (
        <p role="alert">Could not load saved events. Refresh the page to try again.</p>
      ) : !savedEventIds.length || events.length === 0 ? (
        <div className="card p-12 text-center">
          <Star className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
          <h3 className="section-title mb-1">
            {savedEventIds.length ? "No upcoming saved events available" : "No saved events yet"}
          </h3>
          <p className="text-sm text-[var(--color-text-secondary)] mb-4">
            Star events on the Discover page to save them here.
          </p>
          <Link href="/discover" className="btn-primary">Browse Events</Link>
        </div>
      ) : (
        <div className="space-y-3">
          {events.map(ev => (
              <div key={ev.id}
                className="card p-4 flex gap-4 items-start ">
                <EventArt event={ev} className="hidden h-24 w-32 flex-shrink-0 rounded-xl sm:block" />

                {/* Info */}
                <div className="flex-1 min-w-0 space-y-1">
                  <h3 className="section-title line-clamp-1">
                    <Link href={"/events/" + encodeURIComponent(ev.id)} className="hover:underline">{ev.title}</Link>
                  </h3>
                  <div className="flex items-center gap-1.5 text-sm text-[var(--color-text-secondary)]">
                    <Clock className="w-4 h-4 flex-shrink-0" />
                    <span><CatalogDateTime startsAt={ev.startDateTime} /></span>
                  </div>
                  {ev.locationName && (
                    <div className="flex items-center gap-1.5 text-sm text-[var(--color-text-secondary)]">
                      <MapPin className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{ev.locationName}</span>
                    </div>
                  )}
                  <div className="flex items-center gap-2 pt-1">
                    <span className={cn("text-sm font-bold",
                      ev.isFree ? "text-[var(--color-free)]" : "text-[var(--color-text-primary)]")}>
                      <CatalogPrice price={ev} />
                    </span>
                    <span className="chip tone" style={toneStyle(ev.category)}>
                      {ev.category}
                    </span>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-col gap-2 flex-shrink-0">
                  <button onClick={() => setPlannerEvent(ev)}
                    title="Add to My Week" aria-label={`Add ${ev.title} to My Week`}
                    className="btn-primary px-3 text-sm">
                    <CalendarPlus className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Add to Planner</span>
                  </button>
                  <a href={ev.url} target="_blank" rel="noopener noreferrer"
                    className="btn-secondary px-3 text-sm">
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">View</span>
                  </a>
                  <button onClick={() => handleUnsave(ev.id, ev.title)}
                    aria-label={`Remove ${ev.title} from saved events`}
                    className="btn-ghost px-3 text-sm">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Remove</span>
                  </button>
                </div>
              </div>
          ))}
        </div>
      )}

      {plannerEvent && (
        <AddToPlannerModal event={plannerEvent} onClose={() => setPlannerEvent(null)} />
      )}
    </div>
  );
}
