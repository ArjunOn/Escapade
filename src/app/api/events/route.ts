import { Prisma, type ExternalEvent } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db-utils";
import { eventSourceStatus, safeEventUrl } from "@/lib/event-source";

const DEFAULT_LAT = 42.3314;
const DEFAULT_LNG = -83.0458;
const DEFAULT_RADIUS_MI = 30;
const privateHeaders = { "Cache-Control": "private, no-store" };

function readNumber(params: URLSearchParams, key: string, fallback: number): number {
  const value = params.get(key);
  return value === null ? fallback : value.trim() === "" ? NaN : Number(value);
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const ids = searchParams.getAll("id");
  if (ids.length > 100 || ids.some(id => !/^[A-Za-z0-9_-]{1,100}$/.test(id))) {
    return NextResponse.json({ error: "Invalid event IDs" }, { status: 400 });
  }
  const startDate = new Date();

  try {
    const serialize = (event: ExternalEvent) => ({
      ...event, url: safeEventUrl(event.url) ?? "", imageUrl: safeEventUrl(event.imageUrl),
      sourceStatus: eventSourceStatus(event.sourceCheckedAt, startDate),
    });
    if (ids.length) {
      const events = await prisma.externalEvent.findMany({
        where: { id: { in: ids }, status: "active", startDateTime: { gte: startDate } },
        orderBy: [{ startDateTime: "asc" }, { id: "asc" }],
      });
      return NextResponse.json({ events: events.map(serialize), count: events.length }, { headers: privateHeaders });
    }
    const lat = readNumber(searchParams, "lat", DEFAULT_LAT);
    const lng = readNumber(searchParams, "lng", DEFAULT_LNG);
    const radius = readNumber(searchParams, "radius", DEFAULT_RADIUS_MI);
    const maxCost = searchParams.has("maxCost") ? readNumber(searchParams, "maxCost", 0) : undefined;
    const daysAhead = readNumber(searchParams, "days", 14);
    const limit = readNumber(searchParams, "limit", 50);
    const free = searchParams.get("free");
    const category = searchParams.get("category")?.trim();
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
        !Number.isFinite(radius) || radius <= 0 || radius > 500 ||
        (maxCost !== undefined && (!Number.isFinite(maxCost) || maxCost < 0)) ||
        !Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 90 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100 ||
        (free !== null && free !== "true" && free !== "false") || (category && category.length > 100)) {
      return NextResponse.json({ error: "Invalid discovery filters" }, { status: 400, headers: privateHeaders });
    }
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + daysAhead);
    const angularRadius = radius / 3958.8;
    const latDelta = angularRadius * 180 / Math.PI;
    const maxHaversine = Math.sin(angularRadius / 2) ** 2;
    // Compare haversines directly. The periodic longitude term handles the date line.
    const events = await prisma.$queryRaw<ExternalEvent[]>(Prisma.sql`
      SELECT * FROM "ExternalEvent"
      WHERE status = 'active'
        AND "startDateTime" BETWEEN (${startDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')
                                AND (${endDate.toISOString()}::timestamptz AT TIME ZONE 'UTC')
        ${free === "true" ? Prisma.sql`AND "isFree"` : Prisma.empty}
        ${maxCost === undefined ? Prisma.empty : Prisma.sql`AND cost <= ${maxCost}`}
        ${category ? Prisma.sql`AND strpos(lower(category), lower(${category})) > 0` : Prisma.empty}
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
    return NextResponse.json({ events: events.map(serialize), count: events.length }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API/events] Error:", error);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}
