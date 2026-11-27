import { fitsOwnedAvailability } from "@/lib/owned-availability";
import { resolveAppUser } from "@/lib/app-identity";
import { loadItineraryConstraints } from "@/lib/itinerary-constraints";
import { issueItineraryDraft } from "@/lib/itinerary-approval";
import { eventSourceStatus } from "@/lib/event-source";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { NextRequest, NextResponse } from "next/server";
import { renderItinerary, selectItinerary } from "@/lib/deterministic-itinerary";
import { generateAIResponse } from "@/services/ai-provider";
import { prisma } from "@/lib/db-utils";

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
  for (const [cat, keywords] of Object.entries(CATEGORY_KEYWORDS)) {
    if (keywords.some(kw => m.includes(kw))) {
      if (/plan|schedule|itinerary/.test(m)) return { intent: "planning", categoryHint: cat };
      return { intent: "category_search", categoryHint: cat };
    }
  }
  if (/plan|schedule|itinerary|my saturday|my sunday|this weekend/.test(m)) return { intent: "planning" };
  if (/free\s*(event|thing|activity|stuff)|no.?cost|zero.?cost/.test(m))    return { intent: "free_events" };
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
  costMax?: number | null;
  currency?: string | null;
  category?: string | null;
  sourceName?: string | null;
  description?: string | null;
  isFree?: boolean;
  cost?: number | null;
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
  budgetRemaining: number,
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
    if (budgetRemaining < 25) score += 22;
    if (m.includes("free"))   score += 28;
  }

  const cost = event.cost ?? 0;
  if (!event.isFree) {
    if (cost <= budgetRemaining) score += 10;
    else                          score -= 28;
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
  budgetRemaining: number,
  categoryHint?: string,
  topK = 10,
): PlannerEvent[] {
  return events
    .map(e => ({ event: e, score: scoreEvent(e, message, userPrefs, vibes, budgetRemaining, categoryHint) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(x => x.event);
}

const INTENT_INSTRUCTIONS: Record<Intent, string> = {
  planning:
    "Build a concrete weekend plan using the real events listed. Include specific time slots and costs. Sum the total and confirm it fits the user budget. Format with ## Saturday / ## Sunday headers and - bullet points.",
  recommendations:
    "Recommend 3-5 events that best match the user interests and budget. For each: state the name, cost, and one sentence on why it suits them. Use **Event Name** formatting.",
  budget_check:
    "Lead with: 'You have $X left this week.' Then list what fits, starting with free events, then cheapest to most expensive.",
  free_events:
    "Only mention free events from the list. Lead with 'Here are free events happening near you:'. Do not mention paid events.",
  category_search:
    "Focus on events in the requested category. If fewer than 3 match, briefly note it and suggest 1-2 closest alternatives.",
  general_chat:
    "Answer conversationally in under 150 words. Weave in 1-2 relevant events naturally. Friendly tone.",
};

function haversineMiles(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R    = 3958.8;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
    Math.cos((lat2 * Math.PI) / 180) *
    Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    const message: string     = body.message || "";
    const userPrefs: string[] = body.preferences || [];
    const vibes: string[]     = body.vibes || [];
    const weeklyBudget        = body.weeklyBudget ?? 100;
    const totalSpent          = body.totalSpent   || 0;
    const budgetRemaining     = body.budgetRemaining ?? Math.max(weeklyBudget - totalSpent, 0);
    const lat                 = body.lat ?? body.userLat ?? 42.3314;
    const lng                 = body.lng ?? body.userLng ?? -83.0458;
    const conversationHistory: { role: "user" | "assistant"; content: string }[] =
      (body.conversationHistory || []).slice(-6);

    const { intent, categoryHint } = detectIntent(message);

    const now = new Date();
    const twoWeeksOut = new Date(now.getTime() + 14 * 86_400_000);

    // Fetch events from DB (falls back to client-provided events)
    let allEvents: PlannerEvent[] = [];
    let catalogVerified = false;
    try {
      const radius   = 30;
      const latDelta = radius / 69;
      const lngDelta = radius / (69 * Math.cos((lat * Math.PI) / 180));

      const dbEvents = await prisma.externalEvent.findMany({
        where: {
          status: "active",
          startDateTime: { gte: now, lte: twoWeeksOut },
          lat: { gte: lat - latDelta, lte: lat + latDelta },
          lng: { gte: lng - lngDelta, lte: lng + lngDelta },
        },
        orderBy: { startDateTime: "asc" },
        take: 150,
      });

      allEvents = dbEvents.filter((e) =>
        e.lat && e.lng ? haversineMiles(lat, lng, e.lat, e.lng) <= radius : !!e.isVirtual
      );
      catalogVerified = true;
    } catch {
      allEvents = body.nearbyEvents || [];
    }

    if (intent === "planning") {
      const budgetId = body.budgetId ?? null;
      if (budgetId !== null && (typeof budgetId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(budgetId))) {
        return NextResponse.json({ error: "Invalid budget" }, { status: 400 });
      }
      const supabase = await createServerSupabaseClient();
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError && authError.name !== "AuthSessionMissingError") {
        return NextResponse.json({ error: "Could not verify planner session" }, { status: 503 });
      }
      const actor = user ? await resolveAppUser(prisma.user, user) : null;
      const constraints = actor ? await loadItineraryConstraints(prisma, actor.id, budgetId, now, twoWeeksOut) : null;
      if (budgetId && !constraints?.budget) {
        return NextResponse.json({ error: "Synced USD budget unavailable" }, { status: 404 });
      }
      const occupied = Array.isArray(body.occupied)
        ? body.occupied.filter((slot: unknown) => slot && typeof slot === "object" &&
          "startsAt" in slot && typeof slot.startsAt === "string" && "endsAt" in slot && typeof slot.endsAt === "string")
        : [];
      const budget = constraints?.budget;
      const from = Math.max(now.getTime(), budget?.startsAt.getTime() ?? now.getTime());
      const to = Math.min(twoWeeksOut.getTime(), budget?.endsAt.getTime() ?? twoWeeksOut.getTime());
      const eligible = catalogVerified ? allEvents.filter(event => eventSourceStatus(event.sourceCheckedAt, now).freshness === "recent" &&
        new Date(event.startDateTime).getTime() >= from &&
        event.endDateTime && new Date(event.endDateTime).getTime() <= to &&
        fitsOwnedAvailability(event.startDateTime, event.endDateTime, constraints?.availability ?? null)) : [];
      const interests = [...new Set([...(constraints?.preferences?.interests ?? userPrefs), ...(constraints?.memoryInterests ?? [])])];
      const ranked = retrieveRelevantEvents(eligible, message, interests,
        constraints?.preferences?.vibes ?? vibes, budget ? Number(budget.remainingMinor) / 100 : budgetRemaining, categoryHint, 150);
      const itinerary = selectItinerary(ranked, budget?.remainingMinor ?? budgetRemaining,
        [...occupied, ...(constraints?.occupied ?? [])], now);
      const approvedItems = itinerary.items.flatMap(item => item.eventId ? [{ ...item, eventId: item.eventId }] : []);
      const approval = actor && budget && approvedItems.length && approvedItems.length === itinerary.items.length
        ? await issueItineraryDraft(prisma, actor.id, budget.id, approvedItems, now) : null;
      return NextResponse.json({
        success: true, plan: renderItinerary(itinerary), itinerary, intent,
        approvalBudgetId: approval ? budget?.id : null, approvalId: approval?.id ?? null,
        eventsUsed: itinerary.items.length, totalEvents: allEvents.length,
        provider: "deterministic", timestamp: new Date().toISOString(),
      });
    }

    const relevantEvents = retrieveRelevantEvents(
      allEvents, message, userPrefs, vibes, budgetRemaining, categoryHint, 10,
    );

    const formatEvent = (e: PlannerEvent) => {
      const dateStr  = new Date(e.startDateTime).toLocaleDateString("en-US", {
        weekday: "short", month: "short", day: "numeric",
        hour: "numeric", minute: "2-digit",
      });
      const costStr = e.isFree ? "Free" : (e.cost || e.costMax) ? `$${e.costMax ?? e.cost}` : "Price unavailable";
      const location = e.locationName || e.location || "Local venue";
      const category = e.category || e.sourceName || "";
      const ticketLine = e.url ? ` | Tickets: ${e.url}` : "";
      return `- **${e.title}** | ${costStr} | ${location} | ${dateStr}${category ? ` | ${category}` : ""}${ticketLine}`;
    };

    const eventsBlock = relevantEvents.length > 0
      ? `\n\nEvents retrieved (${relevantEvents.length} most relevant of ${allEvents.length} nearby):\n${relevantEvents.map(formatEvent).join("\n")}`
      : `\n\nNo nearby events in DB. Tell the user the catalog has no nearby events, then offer general ideas.`;

    const currentPlanned = (body.currentActivities || [])
      .map((a: { title: string; date: string; cost: number }) => `- ${a.title} (${a.date}, $${a.cost})`)
      .join("\n");

    const systemPrompt = `You are Escapade's AI weekend planner — warm, knowledgeable, helping users discover real local events.

User context:
- Interests: ${userPrefs.join(", ") || "open to anything"}
- Weekend vibes: ${vibes.join(", ") || "flexible"}
- Weekly budget: $${weeklyBudget} | Spent: $${totalSpent} | Remaining: $${budgetRemaining}
- Already planned: ${currentPlanned || "nothing yet"}
${eventsBlock}

Detected query intent: ${intent}
Your task: ${INTENT_INSTRUCTIONS[intent]}

Rules:
- Only reference events from the list above. Never invent events.
- If an event costs more than $${budgetRemaining}, flag it as over-budget.
- Keep response under 450 words.
- Use markdown: **bold** for event names, ## for day headers, - for bullet points.`;

    const response = await generateAIResponse({
      messages: [
        { role: "system", content: systemPrompt },
        ...conversationHistory,
        { role: "user", content: message },
      ],
      temperature: 0.72,
      maxTokens: 750,
    });

    return NextResponse.json({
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
    return NextResponse.json(
      { error: "Failed to generate response" },
      { status: 500 },
    );
  }
}
