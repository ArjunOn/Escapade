import { Prisma, type ExternalEvent } from "@prisma/client";
import { prisma } from "@/lib/db-utils";
import { EVENT_SOURCE_FRESHNESS_MS } from "@/lib/event-source";

type NearbyCatalogQuery = {
  lat: number;
  lng: number;
  radius: number;
  from: Date;
  to: Date;
  limit: number;
  free?: boolean;
  maxCost?: number;
  category?: string;
  sourceFreshAt?: Date;
  availableIntervals?: readonly { startsAt: string; endsAt: string }[] | null;
};

export function findNearbyCatalog({
  lat, lng, radius, from, to, limit, free, maxCost, category, sourceFreshAt, availableIntervals,
}: NearbyCatalogQuery) {
  const angularRadius = radius / 3958.8;
  const latDelta = angularRadius * 180 / Math.PI;
  const maxHaversine = Math.sin(angularRadius / 2) ** 2;
  const timeFilters = availableIntervals?.map(({ startsAt, endsAt }) => Prisma.sql`
    ("startDateTime" >= (${startsAt}::timestamptz AT TIME ZONE 'UTC')
      AND "endDateTime" <= (${endsAt}::timestamptz AT TIME ZONE 'UTC'))
  `);
  if (timeFilters?.length === 0) return Promise.resolve([]);
  // Compare haversines directly. The periodic longitude term handles the date line.
  return prisma.$queryRaw<ExternalEvent[]>(Prisma.sql`
    SELECT * FROM "ExternalEvent"
    WHERE status = 'active'
      AND "startDateTime" BETWEEN (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
                              AND (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      ${free ? Prisma.sql`AND "isFree"` : Prisma.empty}
      ${maxCost === undefined ? Prisma.empty : Prisma.sql`AND cost <= ${maxCost}`}
      ${category ? Prisma.sql`AND strpos(lower(category), lower(${category})) > 0` : Prisma.empty}
      ${timeFilters ? Prisma.sql`AND (${Prisma.join(timeFilters, " OR ")})` : Prisma.empty}
      ${sourceFreshAt ? Prisma.sql`AND "sourceCheckedAt" BETWEEN
        ${new Date(sourceFreshAt.getTime() - EVENT_SOURCE_FRESHNESS_MS)}::timestamptz
        AND ${sourceFreshAt}::timestamptz
        AND "endDateTime" > "startDateTime"
        AND "endDateTime" <= (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')` : Prisma.empty}
      AND (
        ("isVirtual" AND (lat IS NULL OR lng IS NULL))
        OR (
          lat BETWEEN ${lat - latDelta} AND ${lat + latDelta}
          AND lng BETWEEN -180 AND 180
          AND power(sin(radians(lat - ${lat}) / 2), 2)
            + cos(radians(${lat})) * cos(radians(lat)) * power(sin(radians(lng - ${lng}) / 2), 2)
            <= ${maxHaversine}
        )
      )
    ORDER BY "startDateTime", id
    LIMIT ${limit}
  `);
}
