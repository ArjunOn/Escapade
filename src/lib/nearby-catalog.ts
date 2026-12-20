import { Prisma, type ExternalEvent } from "@prisma/client";
import { prisma } from "@/lib/db-utils";
import { EVENT_SOURCE_FRESHNESS_MS } from "@/lib/event-source";
import { isNonnegativeMinorAmount, ledgerCurrencyFractionDigits } from "./budget-display.ts";

type NearbyCatalogQuery = {
  lat: number;
  lng: number;
  radius: number;
  from: Date;
  to: Date;
  limit: number;
  free?: boolean;
  maxCostMinor?: string;
  priceCurrency?: string;
  category?: string;
  search?: string;
  offset?: number;
  sourceFreshAt?: Date;
  draftBudgetMinor?: string;
  availableIntervals?: readonly { startsAt: string; endsAt: string }[] | null;
  occupiedIntervals?: readonly { startsAt: string; endsAt: string }[];
};

export function findNearbyCatalog({
  lat, lng, radius, from, to, limit, free, maxCostMinor, priceCurrency, category, search, offset = 0, sourceFreshAt, draftBudgetMinor,
  availableIntervals, occupiedIntervals,
}: NearbyCatalogQuery) {
  const angularRadius = radius / 3958.8;
  const latDelta = angularRadius * 180 / Math.PI;
  const maxHaversine = Math.sin(angularRadius / 2) ** 2;
  const timeFilters = availableIntervals?.map(({ startsAt, endsAt }) => Prisma.sql`
    ("startDateTime" >= (${startsAt}::timestamptz AT TIME ZONE 'UTC')
      AND "endDateTime" <= (${endsAt}::timestamptz AT TIME ZONE 'UTC'))
  `);
  if (timeFilters?.length === 0) return Promise.resolve([]);
  const listedPriceMinor = Prisma.sql`greatest("costMinor", "costMaxMinor")`;
  const exactBudgetMinor = draftBudgetMinor ?? maxCostMinor;
  const exactCurrency = priceCurrency ?? "USD";
  if (exactBudgetMinor !== undefined &&
      (!isNonnegativeMinorAmount(exactBudgetMinor) || ledgerCurrencyFractionDigits(exactCurrency) === null)) {
    return Promise.resolve([]);
  }
  // Compare haversines directly. The periodic longitude term handles the date line.
  return prisma.$queryRaw<ExternalEvent[]>(Prisma.sql`
    SELECT * FROM "ExternalEvent"
    WHERE status = 'active'
      AND "startDateTime" BETWEEN (${from.toISOString()}::timestamptz AT TIME ZONE 'UTC')
                              AND (${to.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      ${free ? Prisma.sql`AND "isFree"` : Prisma.empty}
      ${category ? Prisma.sql`AND strpos(lower(category), lower(${category})) > 0` : Prisma.empty}
      ${search ? Prisma.sql`AND strpos(lower(concat_ws(' ', title, "locationName", city, category)), lower(${search})) > 0` : Prisma.empty}
      ${exactBudgetMinor === undefined ? Prisma.empty : Prisma.sql`
        AND "costMinor" >= 0
        AND ${listedPriceMinor} <= ${exactBudgetMinor}::bigint
        AND ((${listedPriceMinor} = 0 AND "isFree") OR (${listedPriceMinor} > 0 AND currency = ${exactCurrency}))
      `}
      ${timeFilters ? Prisma.sql`AND (${Prisma.join(timeFilters, " OR ")})` : Prisma.empty}
      ${occupiedIntervals?.length ? Prisma.sql`AND NOT EXISTS (
        SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(occupiedIntervals)}::jsonb)
          AS occupied("startsAt" timestamptz, "endsAt" timestamptz)
        WHERE "ExternalEvent"."startDateTime" < (occupied."endsAt" AT TIME ZONE 'UTC')
          AND (occupied."startsAt" AT TIME ZONE 'UTC') < "ExternalEvent"."endDateTime"
      )` : Prisma.empty}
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
    LIMIT ${limit} OFFSET ${offset}
  `);
}
