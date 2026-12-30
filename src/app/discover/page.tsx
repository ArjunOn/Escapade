"use client";

import { CatalogDateTime, CatalogPrice } from "@/components/features/events/CatalogDisplay";
import { compareCatalogPrices } from "@/lib/catalog-price";
import { useCurrentPlannerWeek } from "@/lib/planner-week-preference";
import { expensesInRange, summarizeUsdBudget } from "@/lib/usd-budget";
import { formatLedgerAmount, minorToAmountInput, usdInputToMinor } from "@/lib/budget-display";
import { LocationSearch } from "@/components/features/discovery/LocationSearch";
import { NearbyPlaces } from "@/components/features/discovery/NearbyPlaces";
import { placesEnabled } from "@/lib/nearby-places";
import { readStoredPlace, type Place } from "@/lib/place-search";
import { PrivateActivities } from "@/components/features/discovery/PrivateActivities";
import { useAuth } from "@/contexts/AuthContext";
import type { CatalogEvent } from "@/lib/types/catalog";
import { eventSourceLabel, eventSourceMessage } from "@/lib/event-source";
import { DEFAULT_CATALOG_CENTER, readProfileCoordinates } from "@/lib/catalog-location";
import { EventArt } from "@/components/features/events/EventArt";
import { categoryColor, toneStyle } from "@/lib/category-color";
import { useState, useEffect, useCallback, useRef } from "react";
import { useAppStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { AddToPlannerModal } from "@/components/features/events/AddToPlannerModal";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PLANNER_PROMPT_KEY } from "@/lib/ai-planner-input";
import {
  Search, SlidersHorizontal, MapPin, Star, Compass, X, RefreshCw, ExternalLink, CalendarPlus, Loader2, Sparkles
} from "lucide-react";
import { cn } from "@/lib/utils";

const CATEGORIES = ["All","Music","Sports & Fitness","Arts","Food & Drink","Community","Outdoor","Tech","Family","Wellness"];
const SORT_OPTIONS = [
  { value: "date",       label: "Date"               },
  { value: "price_asc",  label: "Price: Low to High (by currency)" },
  { value: "price_desc", label: "Price: High to Low (by currency)" },
];

const WHEN_OPTIONS = [
  { value: "month",    label: "Next 30 days" },
  { value: "today",    label: "Today" },
  { value: "weekend",  label: "This weekend" },
  { value: "week",     label: "Next 7 days" },
] as const;
type When = typeof WHEN_OPTIONS[number]["value"];
const PAGE_SIZE = 60;
const PLACE_KEY = "escapade-discover-place"; // kept for this browser tab only

// The weekend runs from Friday 5 PM to the end of Sunday, in the viewer's own time zone.
function whenRange(when: When, now = new Date()) {
  const midnight = (days: number, hour = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
  if (when === "today") return { from: now, to: midnight(1) };
  if (when === "weekend") {
    const daysToMonday = (8 - now.getDay()) % 7 || 7;
    return { from: midnight(daysToMonday - 3, 17), to: midnight(daysToMonday) };
  }
  return { from: now, to: midnight(when === "week" ? 7 : 30) };
}

function EventGridCard({ event, onSave, saved, onAddToPlanner, allowPersonalActions, moreDates, timeZone }: {
  event: CatalogEvent; onSave: () => void; saved: boolean; onAddToPlanner: () => void;
  allowPersonalActions: boolean; moreDates: number; timeZone?: string;
}) {
  return (
    <div className="card card-interactive group relative flex flex-col overflow-hidden">
      <EventArt event={event} className="h-44 w-full flex-shrink-0" />
      {allowPersonalActions && (
        <button aria-label={saved ? "Remove from saved events" : "Save event"} onClick={onSave}
          className={cn("absolute right-3 top-3 z-10 flex h-10 w-10 items-center justify-center rounded-full shadow-[var(--shadow-card)]",
            saved ? "bg-[var(--color-sun)] text-[var(--color-on-sun)]" : "bg-[var(--color-surface)] text-[var(--color-text-secondary)]")}>
          <Star className="h-5 w-5" fill={saved ? "currentColor" : "none"} />
        </button>
      )}

      <div className="flex flex-1 flex-col gap-2 p-4">
        <p className="text-sm font-semibold text-[var(--color-primary)]"><CatalogDateTime startsAt={event.startDateTime} timeZone={timeZone} />
          {moreDates > 0 && ` + ${moreDates} more date${moreDates === 1 ? "" : "s"}`}</p>
        <h3 className="line-clamp-2 text-lg font-bold">
          {/* The stretched link makes the whole card open the details; the buttons sit above it. */}
          <Link href={"/events/" + encodeURIComponent(event.id) + (timeZone ? "?" + new URLSearchParams({ tz: timeZone }) : "")} className="after:absolute after:inset-0 group-hover:underline">
            {event.title}
          </Link>
        </h3>
        {event.locationName && (
          <p className="flex items-center gap-1.5 text-sm text-[var(--color-text-secondary)]">
            <MapPin className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            <span className="truncate">{event.locationName}{event.city ? `, ${event.city}` : ""}</span>
          </p>
        )}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="flex min-w-0 items-center gap-2">
            {event.category && <span className="chip tone truncate" style={toneStyle(event.category)}>{event.category}</span>}
            <span className={cn("whitespace-nowrap text-sm font-bold", event.isFree && "text-[var(--color-free)]")}>
              <CatalogPrice price={event} />
            </span>
          </span>
          <span className="relative z-10 flex items-center gap-1">
            {event.url && <a href={event.url} target="_blank" rel="noopener noreferrer" className="btn-icon"
              title="View event page" aria-label={`View ${event.title} on ${eventSourceLabel(event.sourceName)}`}>
              <ExternalLink className="h-4 w-4" />
            </a>}
            {allowPersonalActions && <button onClick={onAddToPlanner} title="Add to My Week"
              className="btn-icon bg-[var(--color-primary-light)] text-[var(--color-primary)]">
              <CalendarPlus className="h-4 w-4" />
            </button>}
          </span>
        </div>
        <p className="text-xs text-[var(--color-text-muted)]">
          {eventSourceLabel(event.sourceName)}{event.sourceStatus && ` · ${eventSourceMessage(event.sourceStatus)}`}
        </p>
      </div>
    </div>
  );
}

export default function DiscoverPage() {
  const { user } = useAuth();
  const { weeklySavingsGoal, expenses, userProfile, savedEventIds, toggleSavedEvent } = useAppStore();
  const { toast } = useToast();
  const router = useRouter();

  const [showPlaces, setShowPlaces] = useState(false);
  const [events, setEvents] = useState<CatalogEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [when, setWhen] = useState<When>("month");
  const request = useRef<AbortController | null>(null);
  const [category, setCategory] = useState("All");
  const [freeOnly, setFreeOnly] = useState(false);
  const [maxCost, setMaxCost] = useState("");
  const [priceError, setPriceError] = useState("");
  const [sortBy, setSortBy] = useState("date");
  const [showFilters, setShowFilters] = useState(false);
  const [plannerEvent, setPlannerEvent] = useState<CatalogEvent | null>(null);
  const [place, setPlace] = useState<Place | null>(() =>
    typeof window === "undefined" ? null : readStoredPlace(sessionStorage.getItem(PLACE_KEY)));
  const [placeImport, setPlaceImport] = useState<"idle" | "loading" | "failed">("idle");
  const [catalogVersion, setCatalogVersion] = useState(0);
  const latestPlace = useRef(place?.id);

  const currentWeek = useCurrentPlannerWeek();
  const budget = user ? summarizeUsdBudget(weeklySavingsGoal, expensesInRange(expenses, currentWeek)) : null;
  const budgetRemainingMinor = budget?.remainingMinor ?? "0";

  // Guest discovery uses the curated default region and never reads a persisted profile location.
  const profile = user ? userProfile : null;
  const coordinates = readProfileCoordinates(profile);
  const lat = place?.lat ?? coordinates?.lat ?? DEFAULT_CATALOG_CENTER.lat;
  const lng = place?.lng ?? coordinates?.lng ?? DEFAULT_CATALOG_CENTER.lng;
  const placeLabel = place?.label ?? (coordinates && profile?.location ? profile.location : "Detroit");
  const cityLabel = coordinates ? profile?.location || "Selected area" : "Curated catalog · default region";

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchEvents = useCallback(async (offset = 0) => {
    request.current?.abort();
    const controller = request.current = new AbortController();
    setLoading(true);
    const { from, to } = whenRange(when);
    const p = new URLSearchParams({
      lat: String(lat), lng: String(lng), from: from.toISOString(), to: to.toISOString(),
      radius: "50", limit: String(PAGE_SIZE), offset: String(offset),
    });
    if (query) p.set("q", query);
    if (freeOnly) p.set("free", "true");
    if (maxCost !== "") {
      const maximumMinor = usdInputToMinor(maxCost);
      if (maximumMinor === null) {
        setPriceError("Enter a nonnegative USD amount with at most two decimal places.");
        setLoading(false);
        return;
      }
      p.set("maxCostMinor", maximumMinor);
    }
    setPriceError("");
    if (category !== "All") p.set("category", category);
    try {
      const res = await fetch(`/api/events?${p}`, { signal: controller.signal });
      if (res.ok) {
        const found: CatalogEvent[] = (await res.json()).events || [];
        if (controller.signal.aborted) return;
        setEvents(shown => offset ? [...shown, ...found.filter(event => !shown.some(other => other.id === event.id))] : found);
        setHasMore(found.length === PAGE_SIZE);
      }
      setLoadFailed(!res.ok);
    } catch { if (!controller.signal.aborted) setLoadFailed(true); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }, [freeOnly, maxCost, category, lat, lng, when, query]);

  useEffect(() => {
    void fetchEvents();
    return () => request.current?.abort();
  }, [fetchEvents, catalogVersion]);

  async function choosePlace(next: Place | null) {
    latestPlace.current = next?.id;
    setPlace(next);
    setEvents([]);
    setPlaceImport(next ? "loading" : "idle");
    if (!next) { sessionStorage.removeItem(PLACE_KEY); return; }
    sessionStorage.setItem(PLACE_KEY, JSON.stringify(next));
    const imported = await fetch("/api/locations", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: next.id }),
    }).then(response => response.ok, () => false);
    if (latestPlace.current !== next.id) return;
    setPlaceImport(imported ? "idle" : "failed");
    if (imported) setCatalogVersion(version => version + 1);
  }
  const searching = loading || placeImport === "loading";

  const filtered = [...events].sort((a, b) => {
      if (sortBy === "price_asc") return compareCatalogPrices(a, b, "asc");
      if (sortBy === "price_desc") return compareCatalogPrices(a, b, "desc");
      return new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime();
    });

  // One card per show: the earliest listed date, with a count of the others.
  const shows = new Map<string, { event: CatalogEvent; moreDates: number }>();
  for (const event of filtered) {
    const key = JSON.stringify([event.title, event.locationName]);
    const show = shows.get(key);
    if (show) show.moreDates++;
    else shows.set(key, { event, moreDates: 0 });
  }

  return (
    <div className="space-y-6">
      {!user && (
        <aside aria-label="Guest browsing" className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-[var(--color-text-primary)]">You’re browsing as a guest</p>
            <p className="text-sm text-[var(--color-text-secondary)]">Explore the public catalog. Create an account to save events and build a plan. No location permission is needed.</p>
          </div>
          <Link href="/signup" className="btn-primary shrink-0">Create a free account</Link>
        </aside>
      )}
      {/* Header */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="page-header">{showPlaces ? "Food & Places" : "Discover Events"}</h1>
          <p className="page-subtitle">
            {(place || coordinates) && <MapPin className="mr-1 inline h-4 w-4" aria-hidden="true" />}
            {showPlaces ? placeLabel : `${place?.label ?? cityLabel} · ${WHEN_OPTIONS.find(option => option.value === when)?.label}`}
          </p>
        </div>
        {!showPlaces && <button onClick={() => void fetchEvents()} disabled={loading} className="btn-secondary">
          <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} aria-hidden="true" />
          <span className="max-sm:sr-only">{loading ? "Refreshing…" : "Refresh events"}</span>
        </button>}
      </div>

      {placesEnabled && <div role="group" aria-label="What to look for" className="flex gap-2">
        <button type="button" className="pill" aria-pressed={!showPlaces} onClick={() => setShowPlaces(false)}>Events</button>
        <button type="button" className="pill" aria-pressed={showPlaces} onClick={() => setShowPlaces(true)}>Food &amp; places</button>
      </div>}

      {showPlaces ? <>
        <LocationSearch place={place} onChange={next => void choosePlace(next)} />
        <NearbyPlaces key={lat + "," + lng} lat={lat} lng={lng} near={placeLabel} />
      </> : <>

      {/* Search + Filters */}
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--color-text-muted)]" aria-hidden="true" />
            <input type="text" aria-label="Search events, venues, and categories" maxLength={100} value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Search events, venues, categories…" className="input-field rounded-full pl-12 pr-11" />
            {search && (
              <button type="button" aria-label="Clear event search" onClick={() => setSearch("")}
                className="btn-icon absolute right-1 top-1/2 -translate-y-1/2">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {user && search.trim() && (
            <button type="button" className="btn-secondary" onClick={() => {
              sessionStorage.setItem(PLANNER_PROMPT_KEY, search.trim());
              router.push("/ai");
            }}>
              <Sparkles className="h-4 w-4" aria-hidden="true" /> Ask AI
            </button>
          )}
          <LocationSearch place={place} onChange={next => void choosePlace(next)} />
          <button type="button" aria-expanded={showFilters} aria-controls={showFilters ? "discovery-filters" : undefined}
            onClick={() => setShowFilters(!showFilters)} className="btn-secondary">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Filters
          </button>
          <select aria-label="Sort event listings" value={sortBy} onChange={e => setSortBy(e.target.value)}
            className="input-field w-auto max-w-full rounded-full">
            {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>

        <div role="group" aria-label="When" className="flex flex-wrap gap-2">
          {WHEN_OPTIONS.map(option => (
            <button key={option.value} type="button" aria-pressed={when === option.value} onClick={() => setWhen(option.value)} className="pill">
              {option.label}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Category" className="scrollbar-hide -mx-1 flex gap-2 overflow-x-auto p-1">
          {CATEGORIES.map(cat => (
            <button key={cat} type="button" aria-pressed={category === cat} onClick={() => setCategory(cat)} className="pill">
              {cat !== "All" && <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full"
                style={{ background: category === cat ? "currentColor" : categoryColor(cat) }} />}
              {cat}
            </button>
          ))}
        </div>

        {showFilters && (
          <div id="discovery-filters" className="card flex flex-wrap items-center gap-5 p-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold">
              <input type="checkbox" checked={freeOnly} onChange={e => setFreeOnly(e.target.checked)} className="h-4 w-4" />
              Free events only
            </label>
            <input type="text" inputMode="decimal" aria-label="Maximum price in USD" placeholder="Max price (USD)" value={maxCost}
              onChange={e => { setMaxCost(e.target.value); setPriceError(""); }} className="input-field w-44" />
            {user && BigInt(budgetRemainingMinor) > BigInt(0) && (
              <button onClick={() => setMaxCost(minorToAmountInput(budgetRemainingMinor, "USD"))} className="link text-sm">
                Use my budget ({formatLedgerAmount(budgetRemainingMinor, "USD")})
              </button>
            )}
            {priceError && <p role="alert" className="basis-full text-sm text-[var(--color-text-error)]">{priceError}</p>}
          </div>
        )}
      </div>

      <p role="status" className="text-sm text-[var(--color-text-secondary)]">
        {searching && !events.length ? (place ? `Finding events near ${place.label}…` : "Loading…") : `${filtered.length}${hasMore ? "+" : ""} event${filtered.length !== 1 ? "s" : ""} found`}
        {placeImport === "loading" && events.length > 0 && " · checking for more"}
        {placeImport === "failed" && " · We couldn’t check for new events here, so this shows the ones we already have."}
      </p>

      {/* Grid */}
      {searching && !events.length ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[1,2,3,4,5,6].map(i => (
            <div key={i} className="card h-80 animate-pulse bg-[var(--color-bg-alt)]" />
          ))}
        </div>
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {[...shows.values()].map(({ event: ev, moreDates }) => (
            <EventGridCard key={ev.id} event={ev} moreDates={moreDates} timeZone={place?.timeZone}
              saved={Boolean(user && savedEventIds.includes(ev.id))}
              allowPersonalActions={Boolean(user)}
              onSave={() => {
                toggleSavedEvent(ev.id);
                toast(savedEventIds.includes(ev.id) ? "Removed from saved" : "Saved!", savedEventIds.includes(ev.id) ? "info" : "success");
              }}
              onAddToPlanner={() => setPlannerEvent(ev)}
            />
          ))}
        </div>
      ) : (
        <div className="card p-12 text-center">
          <Compass className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
          <h3 className="section-title mb-1">{loadFailed ? "Events are unavailable" : "No events yet"}</h3>
          <p className="text-sm text-[var(--color-text-secondary)] mb-4">
            {loadFailed ? "We couldn’t load events. Try again in a few minutes." : place ? `No events within 50 miles of ${place.label} match these filters.` : "No catalog events match these filters."}
          </p>
          <button onClick={() => void fetchEvents()} disabled={loading}
            className="btn-primary mx-auto">
            {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Refreshing…</> : "Refresh events"}
          </button>
        </div>
      )}

      {hasMore && filtered.length > 0 && (
        <div className="text-center">
          <button type="button" className="btn-secondary" disabled={loading} onClick={() => void fetchEvents(events.length)}>
            {loading ? "Loading…" : "Show more events"}
          </button>
        </div>
      )}

      {user && <PrivateActivities key={user.id} />}
      </>}

      {/* Add to Planner modal */}
      {plannerEvent && (
        <AddToPlannerModal event={plannerEvent} onClose={() => setPlannerEvent(null)} />
      )}
    </div>
  );
}
