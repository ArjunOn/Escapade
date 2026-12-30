import { CatalogDateTime, CatalogPrice } from "@/components/features/events/CatalogDisplay";
import { db } from "@/lib/db";
import { eventSourceLabel, eventSourceMessage, eventSourceStatus, safeEventUrl } from "@/lib/event-source";
import { isTimeZone } from "@/lib/place-search";
import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { Calendar, MapPin, Ticket, ExternalLink, ArrowLeft } from "lucide-react";
import { EventArt } from "@/components/features/events/EventArt";
import { NearbyPlaces } from "@/components/features/discovery/NearbyPlaces";
import { placesEnabled } from "@/lib/nearby-places";
import { toneStyle } from "@/lib/category-color";

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tz?: string | string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const event = await db.externalEvent.findUnique({ where: { id } });
  if (!event) return { title: "Event not found — Escapade" };
  const imageUrl = safeEventUrl(event.imageUrl);
  return {
    title: `${event.title} — Escapade`,
    description: event.description?.slice(0, 160) ?? `${event.title} in ${event.city ?? "your area"}`,
    openGraph: {
      title: event.title,
      description: event.description?.slice(0, 200) ?? "",
      images: imageUrl ? [{ url: imageUrl }] : [],
      type: "article",
    },
  };
}

export default async function EventPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { tz } = await searchParams;
  const event = await db.externalEvent.findUnique({ where: { id } });
  if (!event) notFound();
  const imageUrl = safeEventUrl(event.imageUrl);
  const sourceUrl = safeEventUrl(event.url);
  const sourceLabel = eventSourceLabel(event.sourceName);

  const place = [event.locationName, event.address, event.city, event.state].filter(Boolean).join(", ");
  const directionsUrl = !event.isVirtual && place
    ? "https://www.google.com/maps/search/?" + new URLSearchParams({ api: "1", query: place }) : null;

  return (
    <article className="mx-auto max-w-5xl space-y-6">
      <Link href="/discover" aria-label="Back to Discover" className="link inline-flex items-center gap-1.5 text-sm">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Discover
      </Link>

      <EventArt event={{ ...event, imageUrl }} className="h-56 w-full rounded-[24px] sm:h-80" />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <header className="space-y-3">
            {event.category && <span className="chip tone" style={toneStyle(event.category)}>{event.category}</span>}
            <h1 className="page-header">{event.title}</h1>
          </header>
          {event.description && (
            <section>
              <h2 className="section-title mb-2">About this event</h2>
              <p className="max-w-[68ch] whitespace-pre-line leading-relaxed [overflow-wrap:anywhere] text-[var(--color-text-secondary)]">
                {event.description.slice(0, 2000)}
                {event.description.length > 2000 && "…"}
              </p>
            </section>
          )}
          {placesEnabled && !event.isVirtual && event.lat !== null && event.lng !== null && (
            <section>
              <h2 className="section-title mb-2">Eat, drink and explore nearby</h2>
              <NearbyPlaces lat={event.lat} lng={event.lng} near={event.locationName ?? "the venue"} atVenue />
            </section>
          )}
        </div>

        <aside aria-label="Event details" className="card h-fit space-y-4 p-5">
          <div className="flex gap-3">
            <Calendar className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
            <CatalogDateTime startsAt={event.startDateTime.toISOString()} endsAt={event.endDateTime?.toISOString()} detailed
              timeZone={isTimeZone(tz) ? tz : undefined} />
          </div>
          {(event.locationName || event.address) && (
            <div className="flex gap-3">
              <MapPin className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
              <div>
                {event.locationName && <p className="font-semibold">{event.locationName}</p>}
                <p className="text-sm text-[var(--color-text-secondary)]">
                  {[event.address, event.city, event.state].filter(Boolean).join(", ")}
                </p>
                {directionsUrl && <a href={directionsUrl} target="_blank" rel="noopener noreferrer" className="link text-sm">
                  Open in Google Maps
                </a>}
              </div>
            </div>
          )}
          <div className="flex gap-3">
            <Ticket className="mt-0.5 h-5 w-5 flex-shrink-0 text-[var(--color-primary)]" aria-hidden="true" />
            <div>
              <p className={event.isFree ? "font-bold text-[var(--color-free)]" : "font-semibold"}>
                {event.isFree ? "Free" : <CatalogPrice price={event} />}
              </p>
              {!event.isFree && <p className="text-sm text-[var(--color-text-secondary)]">
                Check {sourceLabel} for current prices.
              </p>}
            </div>
          </div>
          <div className="space-y-2 pt-1">
            {sourceUrl && <a href={sourceUrl} target="_blank" rel="noopener noreferrer" className="btn-primary w-full">
              <ExternalLink className="h-4 w-4" aria-hidden="true" /> View listing on {sourceLabel}
            </a>}
            <Link href="/discover" className="btn-secondary w-full">Find more events</Link>
          </div>
          <p className="text-sm text-[var(--color-text-muted)]">
            {sourceLabel} · {eventSourceMessage(eventSourceStatus(event.sourceCheckedAt))}
          </p>
        </aside>
      </div>
    </article>
  );
}
