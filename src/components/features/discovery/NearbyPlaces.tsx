"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Loader2, Search, Star } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { findPlacesNearby, type NearbyPlace } from "@/lib/nearby-places";

const IDEAS = ["Restaurants", "Coffee", "Bars", "Brunch", "Dessert", "Vegetarian food", "Museums", "Parks"];

/** Google's results, with the credit and links its terms require beside them. */
export function PlaceResults({ places }: { places: NearbyPlace[] }) {
  return (
    <div className="@container space-y-3">
      <p translate="no" className="whitespace-nowrap font-[Roboto,Arial,sans-serif] text-sm font-normal [color:light-dark(#1f1f1f,#fff)]">Google Maps</p>
      <ul className="grid gap-3 @xl:grid-cols-2">
        {places.map(place => (
          <li key={place.id} className="card space-y-1.5 p-4 text-sm">
            <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer" className="text-base font-bold hover:underline">{place.name}</a>
            <p className="flex flex-wrap items-center gap-x-2 text-[var(--color-text-secondary)]">
              {place.rating !== null && <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-text-primary)]">
                <Star className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true" />
                <span><span className="sr-only">Rated </span>{place.rating.toFixed(1)} ({place.ratingCount.toLocaleString("en-US")})</span>
              </span>}
              {[place.price, place.type, place.miles !== null && `${place.miles.toFixed(1)} mi`].filter(Boolean).map(fact => <span key={String(fact)}>{fact}</span>)}
            </p>
            {place.summary && <p>{place.summary}</p>}
            {place.features.length > 0 && <p className="text-[var(--color-text-secondary)]">{place.features.join(" · ")}</p>}
            <p className="text-[var(--color-text-secondary)]">{place.address}</p>
            {place.hours.length > 0 ? <details>
              <summary className="cursor-pointer font-semibold">{place.openNow === null ? "Hours" : place.openNow ? "Open now" : "Closed now"}</summary>
              <ul className="mt-1 text-[var(--color-text-secondary)]">{place.hours.map(day => <li key={day}>{day}</li>)}</ul>
            </details> : place.openNow !== null && <p className="font-semibold">{place.openNow ? "Open now" : "Closed now"}</p>}
            <p className="flex flex-wrap gap-x-4">
              {place.website && <a href={place.website} target="_blank" rel="noopener noreferrer" className="link">Website</a>}
              {place.phone && <a href={"tel:" + place.phone.replace(/[^\d+]/g, "")} className="link">{place.phone}</a>}
              <a href={place.mapsUrl} target="_blank" rel="noopener noreferrer" className="link">Directions and reviews</a>
            </p>
            {place.sources.map(source => <p key={source.name} className="text-xs text-[var(--color-text-secondary)]">
              Google Maps, {source.url ? <a href={source.url} target="_blank" rel="noopener noreferrer" className="underline">{source.name}</a> : source.name}
            </p>)}
          </li>
        ))}
      </ul>
      <p className="text-xs text-[var(--color-text-secondary)]">
        Place details come from Google Maps. <a className="underline" href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener noreferrer">Google Maps terms</a>
        {" and "}<a className="underline" href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google Privacy Policy</a> apply.
      </p>
    </div>
  );
}

/** Give it a `key` that changes with the location, so old results do not stay on screen. */
export function NearbyPlaces({ lat, lng, near, atVenue = false }: { lat: number; lng: number; near: string; atVenue?: boolean }) {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [searched, setSearched] = useState("");
  const [loading, setLoading] = useState(false);
  const [found, setFound] = useState<NearbyPlace[] | string | null>(null);
  const request = useRef<AbortController | null>(null);

  if (!user) return <p className="text-sm text-[var(--color-text-secondary)]">
    <Link href="/login" className="link">Sign in</Link> to look up food, drinks and places near {near}.
  </p>;

  async function search(query: string) {
    if (query.trim().length < 2) return;
    request.current?.abort();
    const controller = request.current = new AbortController();
    setSearched(query.trim());
    setLoading(true);
    const result = await findPlacesNearby({ query: query.trim(), lat, lng, atVenue }, controller.signal)
      .catch(() => "Couldn't reach Escapade. Check your connection and try again.");
    if (controller.signal.aborted) return;
    setFound(result);
    setLoading(false);
  }

  return (
    <div className="space-y-4">
      <form role="search" className="flex gap-2" onSubmit={event => { event.preventDefault(); void search(text); }}>
        <input type="text" aria-label={"Search places near " + near} maxLength={100} value={text} onChange={event => setText(event.target.value)}
          placeholder="Sushi, rooftop bar, bowling…" className="input-field flex-1 rounded-full" />
        <button type="submit" className="btn-primary" disabled={loading || text.trim().length < 2}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Search className="h-4 w-4" aria-hidden="true" />} Search
        </button>
      </form>
      <div role="group" aria-label="Place ideas" className="flex flex-wrap gap-2">
        {IDEAS.map(idea => <button key={idea} type="button" className="pill" aria-pressed={searched === idea} disabled={loading}
          onClick={() => void search(idea)}>{idea}</button>)}
      </div>
      <p role="status" className="text-sm text-[var(--color-text-secondary)]">
        {loading ? `Looking for ${searched} near ${near}…` : typeof found === "string" ? found
          : found && (found.length ? `${found.length} places for “${searched}” near ${near}` : `Nothing found for “${searched}” near ${near}.`)}
      </p>
      {!loading && Array.isArray(found) && found.length > 0 && <PlaceResults places={found} />}
    </div>
  );
}
