import type { ExternalEvent } from "@prisma/client";
import { findNearbyCatalog } from "@/lib/nearby-catalog";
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
    const priceCurrency = searchParams.get("priceCurrency");
    const daysAhead = readNumber(searchParams, "days", 14);
    const limit = readNumber(searchParams, "limit", 50);
    const free = searchParams.get("free");
    const category = searchParams.get("category")?.trim();
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
        !Number.isFinite(radius) || radius <= 0 || radius > 500 ||
        (maxCost !== undefined && (!Number.isFinite(maxCost) || maxCost < 0)) ||
        (priceCurrency !== null && (maxCost === undefined || !/^[A-Z]{3}$/.test(priceCurrency))) ||
        !Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 90 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100 ||
        (free !== null && free !== "true" && free !== "false") || (category && category.length > 100)) {
      return NextResponse.json({ error: "Invalid discovery filters" }, { status: 400, headers: privateHeaders });
    }
    const endDate = new Date(startDate);
    endDate.setUTCDate(endDate.getUTCDate() + daysAhead);
    const events = await findNearbyCatalog({
      lat, lng, radius, from: startDate, to: endDate, limit, free: free === "true", maxCost, priceCurrency: priceCurrency ?? undefined, category,
    });
    return NextResponse.json({ events: events.map(serialize), count: events.length }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API/events] Error:", error);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}
