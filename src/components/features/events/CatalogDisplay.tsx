"use client";

import { useBrowserLocales } from "@/lib/browser-locales";
import { formatCatalogPrice } from "@/lib/catalog-price";

export function CatalogPrice({ price }: { price: Parameters<typeof formatCatalogPrice>[0] }) {
  const locales = useBrowserLocales();
  return <>{formatCatalogPrice(price, locales ? locales.split(",") : "en-US")}</>;
}

/** Shows the viewer's own time, or the event's local time with its zone named when `timeZone` is given. */
export function CatalogDateTime({ startsAt, endsAt, detailed = false, timeZone: eventZone }: {
  startsAt: string; endsAt?: string | null; detailed?: boolean; timeZone?: string;
}) {
  const locales = useBrowserLocales();
  const start = new Date(startsAt);
  const end = endsAt ? new Date(endsAt) : null;
  if (!Number.isFinite(+start)) return <>Date unavailable</>;

  const locale = locales ? locales.split(",") : "en-US";
  const timeZone = eventZone ?? (locales ? undefined : "UTC");
  const timeZoneName = eventZone ? "short" : undefined;
  if (!detailed) {
    const formatter = new Intl.DateTimeFormat(locale, {
      weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, timeZoneName,
    });
    return <time dateTime={startsAt}>{formatter.format(start)}</time>;
  }

  const formatter = new Intl.DateTimeFormat(locale, eventZone
    ? { weekday: "long", year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, timeZoneName }
    : { dateStyle: "full", timeStyle: "short", timeZone });
  return <span className="font-medium text-[var(--color-text-primary)]">
    <time dateTime={startsAt}>{formatter.format(start)}</time>
    {end && Number.isFinite(+end) && <>{" – "}<time dateTime={endsAt ?? undefined}>{formatter.format(end)}</time></>}
  </span>;
}
