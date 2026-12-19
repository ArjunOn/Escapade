import { privateJson } from "@/lib/private-response";
import { catalogUsdUpperPriceMinor, formatCatalogPrice } from "@/lib/catalog-price";
import { parsePlannerConversation, readPlannerRequest, requestedUsdCap } from "@/lib/ai-planner-input";
import { availabilityIntervals } from "@/lib/owned-availability";
import { resolveAppUser } from "@/lib/app-identity";
import { loadItineraryConstraints } from "@/lib/itinerary-constraints";
import { issueItineraryDraft } from "@/lib/itinerary-approval";
import { eventSourceStatus } from "@/lib/event-source";
import { findNearbyCatalog } from "@/lib/nearby-catalog";
import { readPlannerLocation } from "@/lib/planner-location";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { NextRequest } from "next/server";
import { itineraryBudgetMinor, renderItinerary, selectItinerary } from "@/lib/deterministic-itinerary";
import { generateAIResponse } from "@/services/ai-provider";
import { prisma } from "@/lib/db-utils";
import { formatLedgerAmount, isNonnegativeMinorAmount, isSignedMinorAmount } from "@/lib/budget-display";

// ── Intent detection ───────────────────────────────────────────────────────────
type Intent =
  | "planning"
  | "recommendations"
  | "budget_check"
  | "free_events"
  | "category_search"
  | "general_chat";

const CATEGORY_KEYWORDS: Record<string, string[]> = {
  Music:          ["concert", "music", "band", "jazz", "rock", "live", "show", "festival", "sing"],
  Outdoor:        ["outdoor", "nature", "hike", "park", "trail", "walk", "bike", "kayak"],
  Sports:         ["sport", "game", "fitness", "run", "5k", "race", "match", "gym", "workout"],
  "Food & Drink": ["food", "eat", "drink", "wine", "beer", "taste", "market", "restaurant", "dining", "brunch"],
  Arts:           ["art", "museum", "gallery", "theatre", "theater", "film", "movie", "exhibit"],
  Social:         ["social", "meet", "party", "community", "club", "networking", "friends"],
  Wellness:       ["wellness", "yoga", "meditation", "relax", "spa", "mindful", "zen"],
  Family:         ["family", "kids", "children", "kid-friendly"],
  Tech:           ["tech", "coding", "startup", "hackathon", "developer"],
};

function detectIntent(message: string): { intent: Intent; categoryHint?: string } {
  const m = message.toLowerCase();
  const categoryHint = Object.entries(CATEGORY_KEYWORDS).find(([, keywords]) =>
    keywords.some(keyword => m.includes(keyword)))?.[0];
  if (/\b(?:plan|schedule|itinerary|my saturday|my sunday)\b/.test(m)) return { intent: "planning", categoryHint };
  if (/\bfree(?:\s+\w+){0,2}\s+(?:events?|things?|activities|activity|stuff)\b|no.?cost|zero.?cost/.test(m)) {
    return { intent: "free_events", categoryHint };
  }
  if (categoryHint) return { intent: "category_search", categoryHint };
  if (/this weekend/.test(m)) return { intent: "planning" };
  if (/budget|afford|cheap|how much|spent|money|cost|price/.test(m))         return { intent: "budget_check" };
  if (/recommend|suggest|what should|what can i do|ideas|options/.test(m))   return { intent: "recommendations" };
  return { intent: "general_chat" };
}

interface PlannerEvent {
  sourceCheckedAt?: Date | null;
  id?: string;
  title: string;
  startDateTime: Date | string;
  endDateTime?: Date | string | null;
  costMax?: string | null;
  costMinor?: string | bigint | null;
  costMaxMinor?: string | bigint | null;
  currency?: string | null;
  category?: string | null;
  sourceName?: string | null;
  description?: string | null;
  isFree?: boolean;
  isVirtual?: boolean;
  lat?: number | null;
  lng?: number | null;
  cost?: string | null;
  locationName?: string | null;
  location?: string | null;
  url?: string;
}

// ── Multi-factor event scoring ─────────────────────────────────────────────────
function scoreEvent(
  event: PlannerEvent,
  message: string,
  userPrefs: string[],
  vibes: string[],
  budgetRemainingMinor: string,
  categoryHint?: string,
): number {
  const m          = message.toLowerCase();
  const titleLower = (event.title       || "").toLowerCase();
  const catLower   = (event.category    || event.sourceName || "").toLowerCase();
  const descLower  = (event.description || "").toLowerCase();
  let score = 0;

  if (categoryHint && catLower.includes(categoryHint.toLowerCase())) score += 35;

  const stopWords  = new Set(["what", "when", "where", "with", "that", "this", "have", "some", "from"]);
  const queryWords = m.split(/\s+/).filter((w: string) => w.length > 3 && !stopWords.has(w));
  score += queryWords.filter((w: string) => titleLower.includes(w)).length * 12;
  score += queryWords.filter((w: string) => descLower.includes(w)).length * 4;

  for (const pref of userPrefs) {
    const prefLower = pref.toLowerCase();
    if (catLower.includes(prefLower) || titleLower.includes(prefLower)) score += 20;
  }

  const VIBE_AFFINITY: Record<string, string[]> = {
    Outdoor:    ["outdoor", "sports", "nature"],
    Social:     ["social", "community", "food"],
    Relaxation: ["wellness", "arts", "family"],
    Culture:    ["arts", "music", "food"],
    Sports:     ["sports", "outdoor", "fitness"],
    Creative:   ["arts", "tech", "music"],
  };
  for (const vibe of vibes) {
    const related = VIBE_AFFINITY[vibe] || [];
    if (related.some((rc: string) => catLower.includes(rc))) score += 10;
  }

  if (event.isFree) {
    score += 6;
    if (BigInt(budgetRemainingMinor) < BigInt(2500)) score += 22;
    if (m.includes("free"))   score += 28;
  }

  const usdPriceMinor = catalogUsdUpperPriceMinor(event);
  if (usdPriceMinor !== null && !event.isFree) {
    if (BigInt(usdPriceMinor) <= BigInt(budgetRemainingMinor)) score += 10;
    else                             score -= 28;
  }

  const eventDate = new Date(event.startDateTime);
  const dayName   = eventDate.toLocaleDateString("en-US", { weekday: "long" }).toLowerCase();
  if (m.includes(dayName))   score += 20;
  if (m.includes("weekend") && [0, 6].includes(eventDate.getDay())) score += 12;
  if (m.includes("today") && eventDate.toDateString() === new Date().toDateString()) score += 22;
  if (m.includes("tomorrow")) {
    const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
    if (eventDate.toDateString() === tomorrow.toDateString()) score += 22;
  }
  return score;
}

function retrieveRelevantEvents(
  events: PlannerEvent[],
  message: string,
  userPrefs: string[],
  vibes: string[],
  budgetRemainingMinor: string,
  categoryHint?: string,
  topK = 10,
): PlannerEvent[] {
  return events
    .map(e => ({ event: e, score: scoreEvent(e, message, userPrefs, vibes, budgetRemainingMinor, categoryHint) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(x => x.event);
}

const INTENT_INSTRUCTIONS: Record<Intent, string> = {
  planning:
    "Build a concrete weekend plan using only catalog listings that were supplied. Include specific time slots and known costs. Do not claim the catalog is live or that listings are near the user unless user coordinates were supplied. Format with ## Saturday / ## Sunday headers and - bullet points.",
  recommendations:
    "Recommend 3-5 events that best match the user interests and budget. For each: state the name, cost, and one sentence on why it suits them. Use **Event Name** formatting.",
  budget_check:
    "Lead with: 'You have $X left this week.' Then list what fits, starting with free events, then cheapest to most expensive.",
  free_events:
    "Only mention free listings from the catalog list. Do not imply that listings are near the user unless user coordinates were supplied. Do not mention paid events.",
  category_search:
    "Focus on events in the requested category. If fewer than 3 match, briefly note it and suggest 1-2 closest alternatives.",
  general_chat:
    "Answer conversationally in under 150 words. Weave in 1-2 relevant events naturally. Friendly tone.",
};

export async function POST(request: NextRequest) {
  try {
    const payload = await readPlannerRequest(request.body);
    if (payload.outcome === "too_large") return privateJson({ error: "Planner request is too large" }, { status: 413 });
    if (payload.outcome === "invalid") return privateJson({ error: "Invalid planner conversation" }, { status: 400 });
    const { body } = payload;
    const conversation = parsePlannerConversation(body);
    if (!conversation) return privateJson({ error: "Invalid planner conversation" }, { status: 400 });
    const { message, preferences: userPrefs, vibes, conversationHistory } = conversation;
    const weeklyBudgetMinor = body.weeklyBudgetMinor === undefined ? "10000" : body.weeklyBudgetMinor;
    const totalSpentMinor = body.totalSpentMinor === undefined ? "0" : body.totalSpentMinor;
    if (!isNonnegativeMinorAmount(weeklyBudgetMinor) || !isSignedMinorAmount(totalSpentMinor) ||
        (body.budgetRemainingMinor !== undefined && !isNonnegativeMinorAmount(body.budgetRemainingMinor))) {
      return privateJson({ error: "Invalid budget amounts" }, { status: 400 });
    }
    const computedRemaining = BigInt(weeklyBudgetMinor) - BigInt(totalSpentMinor);
    const budgetRemainingMinor = body.budgetRemainingMinor === undefined
      ? (computedRemaining > BigInt(0) ? computedRemaining.toString() : "0")
      : body.budgetRemainingMinor;
    if (!isNonnegativeMinorAmount(budgetRemainingMinor)) {
      return privateJson({ error: "Invalid budget amounts" }, { status: 400 });
    }
    const location = readPlannerLocation(body);
    if (!location.ok) return privateJson({ error: "Invalid coordinates" }, { status: 400 });
    const { lat, lng } = location.coordinates;
    const { intent, categoryHint } = detectIntent(message);
    const explicitUsdCap = requestedUsdCap(message);
    const expectedSubject = request.headers.get("X-Escapade-Subject");
    const session = intent === "planning" || expectedSubject !== null
      ? await (await createServerSupabaseClient()).auth.getUser()
      : null;
    if (session?.error && session.error.name !== "AuthSessionMissingError") {
      return privateJson({ error: "Could not verify planner session" }, { status: 503 });
    }
    const user = session?.data.user ?? null;
    if (expectedSubject !== null && expectedSubject !== (user?.id ?? "")) {
      return privateJson({ code: "session_changed" }, { status: 403 });
    }


    const now = new Date();
    const twoWeeksOut = new Date(now.getTime() + 14 * 86_400_000);

    if (intent === "planning") {
      const budgetId = body.budgetId ?? null;
      if (budgetId !== null && (typeof budgetId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(budgetId))) {
        return privateJson({ error: "Invalid budget" }, { status: 400 });
      }
      const actor = user ? await resolveAppUser(prisma.user, user) : null;
      const constraints = actor ? await loadItineraryConstraints(prisma, actor.id, budgetId, now, twoWeeksOut) : null;
      if (budgetId && !constraints?.budget) {
        return privateJson({ error: "Synced USD budget unavailable" }, { status: 404 });
      }
      const localOccupied = Array.isArray(body.occupied) ? body.occupied.flatMap((slot: unknown) => {
        if (!slot || typeof slot !== "object" || !("startsAt" in slot) || !("endsAt" in slot) ||
            typeof slot.startsAt !== "string" || typeof slot.endsAt !== "string") return [];
        const start = Date.parse(slot.startsAt);
        const end = Date.parse(slot.endsAt);
        return Number.isFinite(start) && Number.isFinite(end) && start < end
          ? [{ startsAt: new Date(start).toISOString(), endsAt: new Date(end).toISOString() }]
          : [];
      }) : [];
      const occupied = [...localOccupied, ...(constraints?.occupied ?? [])];
      const budget = constraints?.budget;
      const availableMinor = itineraryBudgetMinor(budget?.remainingMinor ?? budgetRemainingMinor);
      const draftBudgetMinor = explicitUsdCap !== null && BigInt(explicitUsdCap) < BigInt(availableMinor)
        ? explicitUsdCap : availableMinor;
      const from = new Date(Math.max(now.getTime(), budget?.startsAt.getTime() ?? now.getTime()));
      const to = new Date(Math.min(twoWeeksOut.getTime(), budget?.endsAt.getTime() ?? twoWeeksOut.getTime()));
      const candidates = from < to
        ? await findNearbyCatalog({
          lat, lng, radius: 30, from, to, limit: 150, sourceFreshAt: now,
          availableIntervals: availabilityIntervals(from, to, constraints?.availability ?? null),
          occupiedIntervals: occupied,
          draftBudgetMinor,
        })
        : [];
      const eligible = candidates.filter(event => eventSourceStatus(event.sourceCheckedAt, now).freshness === "recent");
      const interests = [...new Set([...(constraints?.preferences?.interests ?? userPrefs), ...(constraints?.memoryInterests ?? [])])];
      const ranked = retrieveRelevantEvents(eligible, message, interests,
        constraints?.preferences?.vibes ?? vibes, draftBudgetMinor, categoryHint, 150);
      const itinerary = selectItinerary(ranked, draftBudgetMinor,
        occupied, now, constraints?.travelStops, constraints?.travelMode);
      const approvedItems = itinerary.items.flatMap(item => item.eventId ? [{ ...item, eventId: item.eventId }] : []);
      const approval = actor && budget && approvedItems.length && approvedItems.length === itinerary.items.length
        ? await issueItineraryDraft(prisma, actor.id, budget.id, approvedItems, now) : null;
      return privateJson({
        success: true, plan: renderItinerary(itinerary, constraints?.travelMode), itinerary, intent,
        approvalBudgetId: approval ? budget?.id : null, approvalId: approval?.id ?? null,
        eventsUsed: itinerary.items.length, totalEvents: candidates.length,
        provider: "deterministic", timestamp: new Date().toISOString(),
      });
    }

    let allEvents: PlannerEvent[];
    try {
      allEvents = await findNearbyCatalog({ lat, lng, radius: 30, from: now, to: twoWeeksOut, limit: 150 });
    } catch {
      allEvents = [];
    }
    const effectiveBudgetMinor = explicitUsdCap === null || BigInt(budgetRemainingMinor) < BigInt(explicitUsdCap)
      ? budgetRemainingMinor : explicitUsdCap;
    const candidates = allEvents.filter(event => {
      if (intent === "free_events") return event.isFree;
      if (intent !== "recommendations" && explicitUsdCap === null) return true;
      const priceMinor = catalogUsdUpperPriceMinor(event);
      return priceMinor !== null && BigInt(priceMinor) <= BigInt(effectiveBudgetMinor);
    });
    const relevantEvents = retrieveRelevantEvents(
      candidates, message, userPrefs, vibes, effectiveBudgetMinor, categoryHint, 10,
    );

    const formatEvent = (e: PlannerEvent) => {
      const dateStr  = new Date(e.startDateTime).toLocaleDateString("en-US", {
        weekday: "short", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit",
      });
      const priceMinor = catalogUsdUpperPriceMinor(e);
      const costStr = e.isFree ? "Free" : priceMinor === null
        ? formatCatalogPrice({ ...e, isFree: false }, "en-US") : formatLedgerAmount(priceMinor, "USD", "en-US");
      const location = e.locationName || e.location || "Local venue";
      const category = e.category || e.sourceName || "";
      const ticketLine = e.url ? ` | Tickets: ${e.url}` : "";
      return `- **${e.title}** | ${costStr} | ${location} | ${dateStr}${category ? ` | ${category}` : ""}${ticketLine}`;
    };

    const eventsBlock = relevantEvents.length > 0
      ? `\n\nCatalog listings (${relevantEvents.length} most relevant of ${allEvents.length} in this region):\n${relevantEvents.map(formatEvent).join("\n")}`
      : `\n\nNo matching catalog listings were found in this region. Offer general ideas only if clearly labeled as not catalog listings.`;

    const systemPrompt = `You are Escapade's AI weekend planner — warm and helpful. You can refer only to supplied catalog listings. Do not imply listings are live, current, or near the user unless coordinates were explicitly supplied.

User context:
- Interests: ${userPrefs.join(", ") || "open to anything"}
- Weekend vibes: ${vibes.join(", ") || "flexible"}
- Weekly budget: ${formatLedgerAmount(weeklyBudgetMinor, "USD")} | Spent: ${formatLedgerAmount(totalSpentMinor, "USD")} | Remaining: ${formatLedgerAmount(effectiveBudgetMinor, "USD")}
- Location context: ${location.source === "user coordinates" ? "user coordinates were supplied" : "curated default catalog region; user location is unknown"}
${eventsBlock}

Detected query intent: ${intent}
Your task: ${INTENT_INSTRUCTIONS[intent]}

Rules:
- Only reference events from the list above. Never invent events.
- Compare only known USD prices with the USD budget. Identify other currencies and unknown prices without comparing them.
- Keep response under 450 words.
- Use markdown: **bold** for event names, ## for day headers, - for bullet points.`;

    const useLocalModel = process.env.ESCAPADE_LOCAL_AI_ENABLED === "true" &&
      body.useLocalModel === true && user !== null && expectedSubject === user.id;
    const response = await generateAIResponse({
      messages: [
        { role: "system", content: systemPrompt },
        ...conversationHistory,
        { role: "user", content: message },
      ],
      temperature: 0.72,
      maxTokens: 750,
    }, useLocalModel ? "ollama" : "mock");

    return privateJson({
      success:     true,
      plan:        response.content,
      intent,
      eventsUsed:  relevantEvents.length,
      totalEvents: allEvents.length,
      provider:    response.provider,
      timestamp:   new Date().toISOString(),
    });
  } catch (error) {
    console.error("[AI RAG] Error:", error);
    return privateJson(
      { error: "Failed to generate response" },
      { status: 500 },
    );
  }
}
