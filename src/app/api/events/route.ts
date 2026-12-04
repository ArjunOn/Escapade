import type { Prisma } from "@prisma/client";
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

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const ids = searchParams.getAll("id");
  if (ids.length > 100 || ids.some(id => !/^[A-Za-z0-9_-]{1,100}$/.test(id))) {
    return NextResponse.json({ error: "Invalid event IDs" }, { status: 400 });
  }
  const startDate = new Date();

  try {
    const serialize = (event: Awaited<ReturnType<typeof prisma.externalEvent.findMany>>[number]) => ({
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
    const where: Prisma.ExternalEventWhereInput = {
      status: "active",
      startDateTime: { gte: startDate, lte: endDate },
    };

    if (free === "true") where.isFree = true;
    if (maxCost !== undefined) where.cost = { lte: maxCost };
    if (category) where.category = { contains: category, mode: "insensitive" };

    const latDelta = radius / 69;
    const lngDelta = radius / (69 * Math.cos((lat * Math.PI) / 180));
    where.lat = { gte: lat - latDelta, lte: lat + latDelta };
    where.lng = { gte: lng - lngDelta, lte: lng + lngDelta };

    const events = await prisma.externalEvent.findMany({
      where,
      orderBy: { startDateTime: "asc" },
      take: limit * 2,
    });

    const filtered = events
      .filter(e => {
        if (e.lat === null || e.lng === null) return e.isVirtual;
        return haversineMiles(lat, lng, e.lat, e.lng) <= radius;
      })
      .slice(0, limit)
      .map(serialize);

    return NextResponse.json({ events: filtered, count: filtered.length }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API/events] Error:", error);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}
