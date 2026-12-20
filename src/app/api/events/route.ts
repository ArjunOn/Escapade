import type { ExternalEvent } from "@prisma/client";
import { findNearbyCatalog } from "@/lib/nearby-catalog";
import { amountInputToMinor, isNonnegativeMinorAmount, ledgerCurrencyFractionDigits, minorToAmountInput } from "@/lib/budget-display";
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
    const serialize = (event: ExternalEvent) => {
      const { costMinor, costMaxMinor, ...publicEvent } = event;
      const minimumMinor = costMinor.toString();
      const maximumMinor = costMaxMinor?.toString() ?? null;
      return {
        ...publicEvent,
        url: safeEventUrl(event.url) ?? "", imageUrl: safeEventUrl(event.imageUrl),
        cost: minorToAmountInput(minimumMinor, event.currency),
        costMax: maximumMinor === null ? null : minorToAmountInput(maximumMinor, event.currency),
        costMinor: minimumMinor,
        costMaxMinor: maximumMinor,
        sourceStatus: eventSourceStatus(event.sourceCheckedAt, startDate),
      };
    };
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
    const maxCostInput = searchParams.get("maxCost");
    const maxCostMinorInput = searchParams.get("maxCostMinor");
    const priceCurrency = searchParams.get("priceCurrency");
    const currencyForPrice = priceCurrency ?? "USD";
    const maxCostMinor = maxCostInput !== null && maxCostMinorInput === null
      ? amountInputToMinor(maxCostInput, currencyForPrice)
      : maxCostMinorInput;
    const daysAhead = readNumber(searchParams, "days", 14);
    const limit = readNumber(searchParams, "limit", 50);
    const free = searchParams.get("free");
    const category = searchParams.get("category")?.trim();
    const search = searchParams.get("q")?.trim();
    const offset = readNumber(searchParams, "offset", 0);
    const furthest = new Date(+startDate + 90 * 86_400_000);
    const from = new Date(searchParams.get("from") ?? startDate);
    const to = searchParams.has("to") ? new Date(searchParams.get("to")!) : null;
    if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180 ||
        !Number.isFinite(radius) || radius <= 0 || radius > 500 ||
        (maxCostInput !== null && maxCostMinor === null) ||
        (maxCostMinorInput !== null && maxCostInput !== null) ||
        (maxCostMinor !== null && maxCostMinor !== undefined && !isNonnegativeMinorAmount(maxCostMinor)) ||
        (priceCurrency !== null && (maxCostInput === null && maxCostMinorInput === null ||
          !/^[A-Z]{3}$/.test(priceCurrency) || ledgerCurrencyFractionDigits(priceCurrency) === null)) ||
        !Number.isInteger(daysAhead) || daysAhead < 1 || daysAhead > 90 ||
        !Number.isInteger(limit) || limit < 1 || limit > 100 ||
        (free !== null && free !== "true" && free !== "false") || (category && category.length > 100) || (search && search.length > 100) ||
        !Number.isInteger(offset) || offset < 0 || offset > 10_000 ||
        !Number.isFinite(+from) || (to && (!Number.isFinite(+to) || to <= from || to > furthest))) {
      return NextResponse.json({ error: "Invalid discovery filters" }, { status: 400, headers: privateHeaders });
    }
    const endDate = to ?? new Date(+startDate + daysAhead * 86_400_000);
    const events = await findNearbyCatalog({
      lat, lng, radius, from: from > startDate ? from : startDate, to: endDate, limit, offset, search, free: free === "true",
      maxCostMinor: maxCostMinor ?? undefined, priceCurrency: currencyForPrice, category,
    });
    return NextResponse.json({ events: events.map(serialize), count: events.length }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API/events] Error:", error);
    return NextResponse.json({ error: "Failed to load events" }, { status: 500 });
  }
}
