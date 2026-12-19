"use client";

import { DashboardSyncedBudgets } from "@/components/features/budget/DashboardSyncedBudgets";
import { DashboardSyncedGoals } from "@/components/features/planner/DashboardSyncedGoals";
import { DashboardSyncedActivities } from "@/components/features/planner/DashboardSyncedActivities";
import { CatalogPrice } from "@/components/features/events/CatalogDisplay";
import { listUpcomingActivities } from "@/lib/planner-schedule";
import { useCurrentPlannerWeek } from "@/lib/planner-week-preference";
import { expensesInRange, formatUsdAmount, summarizeUsdBudget } from "@/lib/usd-budget";
import type { ScoredEvent } from "@/lib/recommendation-engine";
import type { Activity } from "@/lib/types";
import type { CatalogEvent } from "@/lib/types/catalog";
import { useMemo, useEffect, useState, useCallback } from "react";
import { useAppStore } from "@/store";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Calendar, MapPin, Clock, DollarSign, Zap, ChevronRight,
  Plus, Compass, TrendingUp, Star, ArrowRight, CheckCircle2,
  Sparkles, RefreshCw
} from "lucide-react";
import { LoginModal } from "@/components/features/auth/LoginModal";
import { cn } from "@/lib/utils";
import Image from "next/image";
import { format, isToday, isTomorrow, isThisWeek, parseISO } from "date-fns";
import { DEFAULT_CATALOG_CENTER, readProfileCoordinates } from "@/lib/catalog-location";

// ─── Category color map (GCal-style) ──────────────────────────────────────────
const CATEGORY_COLORS: Record<string, string> = {
  "Music":          "#e91e63",
  "Sports & Fitness":"#f57c00",
  "Arts":           "#00838f",
  "Food & Drink":   "#e64a19",
  "Community":      "#7b1fa2",
  "Outdoor":        "#2e7d32",
  "Tech":           "#1565c0",
  "Family":         "#f9a825",
  "Wellness":       "#388e3c",
  "Social":         "#7b1fa2",
  "Events":         "#1a73e8",
  "default":        "#5f6368",
};

function getCategoryColor(category?: string | null) {
  if (!category) return CATEGORY_COLORS.default;
  for (const [key, val] of Object.entries(CATEGORY_COLORS)) {
    if (category.toLowerCase().includes(key.toLowerCase())) return val;
  }
  return CATEGORY_COLORS.default;
}

function getCategoryChipClass(category?: string | null): string {
  const c = (category || "").toLowerCase();
  if (c.includes("music"))   return "chip-music";
  if (c.includes("outdoor") || c.includes("nature")) return "chip-outdoor";
  if (c.includes("sport"))   return "chip-sports";
  if (c.includes("social") || c.includes("community")) return "chip-social";
  if (c.includes("food"))    return "chip-food";
  if (c.includes("art"))     return "chip-arts";
  if (c.includes("wellness") || c.includes("health")) return "chip-wellness";
  if (c.includes("tech"))    return "chip-tech";
  if (c.includes("family"))  return "chip-family";
  return "chip-other";
}

function formatEventDate(dt: string | Date): string {
  const d = typeof dt === "string" ? parseISO(dt) : dt;
  if (isToday(d))    return `Today · ${format(d, "h:mm a")}`;
  if (isTomorrow(d)) return `Tomorrow · ${format(d, "h:mm a")}`;
  if (isThisWeek(d)) return format(d, "EEEE · h:mm a");
  return format(d, "MMM d · h:mm a");
}

// ─── Greeting based on time of day ────────────────────────────────────────────
function getGreeting(name?: string): string {
  const h = new Date().getHours();
  const first = name ? name.split(" ")[0] : "there";
  if (h < 12) return `Good morning, ${first} ☀️`;
  if (h < 17) return `Good afternoon, ${first} 👋`;
  return `Good evening, ${first} 🌙`;
}

// ─── Event Card Component ─────────────────────────────────────────────────────
function EventCard({ event, onSave, saved }: { event: CatalogEvent; onSave?: () => void; saved?: boolean }) {
  const color = getCategoryColor(event.category || event.sourceName);
  return (
    <div
      className="event-card card card-interactive p-3.5 flex gap-3.5"
      style={{ "--event-color": color } as React.CSSProperties}
    >
      {event.imageUrl ? (
        <Image
          src={event.imageUrl}
          alt={event.title}
          width={56}
          height={56}
          unoptimized
          className="w-14 h-14 rounded-xl object-cover flex-shrink-0"
        />
      ) : (
        <div
          className="w-14 h-14 rounded-xl flex-shrink-0 flex items-center justify-center"
          style={{ background: color + "15" }}
        >
          <Compass className="w-6 h-6" style={{ color }} />
        </div>
      )}
      <div className="flex-1 min-w-0">
        <h4 className="text-sm font-semibold text-[var(--color-text-primary)] truncate leading-snug">
          <Link href={"/events/" + encodeURIComponent(event.id)} className="hover:underline">
            {event.title}
          </Link>
        </h4>
        <div className="flex items-center gap-1 mt-1 text-[11px] text-[var(--color-text-secondary)]">
          <Clock className="w-3 h-3 flex-shrink-0" />
          <span>{formatEventDate(event.startDateTime)}</span>
        </div>
        {event.locationName && (
          <div className="flex items-center gap-1 mt-0.5 text-[11px] text-[var(--color-text-secondary)]">
            <MapPin className="w-3 h-3 flex-shrink-0" />
            <span className="truncate">{event.locationName}</span>
          </div>
        )}
        <div className="flex items-center justify-between mt-2">
          <span className={cn("event-chip text-[10px]", getCategoryChipClass(event.category))}>
            {event.category || event.sourceName}
          </span>
          <span className={cn(
            "text-xs font-bold",
            event.isFree ? "text-[var(--color-free)]" : "text-[var(--color-text-secondary)]"
          )}>
            <CatalogPrice price={event} />
          </span>
        </div>
      </div>
      {onSave && (
        <button
          type="button"
          aria-label={"Save " + event.title}
          aria-pressed={saved}
          onClick={e => { e.stopPropagation(); onSave(); }}
          className={cn(
            "self-start p-1.5 rounded-full transition-all",
            saved
              ? "text-yellow-500 bg-yellow-50 scale-110"
              : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-alt)] hover:text-yellow-400"
          )}
        >
          <Star className="w-4 h-4" fill={saved ? "currentColor" : "none"} />
        </button>
      )}
    </div>
  );
}

// ─── Stat Card ────────────────────────────────────────────────────────────────
function StatCard({ icon: Icon, label, value, sub, color = "#1a73e8" }: {
  icon: React.ElementType; label: string; value: string; sub?: string; color?: string;
}) {
  return (
    <div className="card p-4 hover:shadow-md transition-all duration-200 hover:-translate-y-0.5">
      <div className="flex items-start justify-between mb-3">
        <div
          className="w-9 h-9 rounded-xl flex items-center justify-center"
          style={{ background: color + "15" }}
        >
          <Icon className="w-4.5 h-4.5" style={{ color }} />
        </div>
      </div>
      <p className="text-2xl font-bold text-[var(--color-text-primary)] tracking-tight">{value}</p>
      <p className="text-xs font-semibold text-[var(--color-text-secondary)] mt-0.5">{label}</p>
      {sub && <p className="text-[11px] text-[var(--color-text-muted)] mt-0.5">{sub}</p>}
    </div>
  );
}

// ─── Activity Row ─────────────────────────────────────────────────────────────
function ActivityRow({ activity }: { activity: Activity }) {
  const color = getCategoryColor(activity.category);
  return (
    <div className="flex items-center gap-3 py-2 px-3 rounded-xl hover:bg-[var(--color-bg-alt)] transition-colors">
      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium", activity.completed ? "line-through text-[var(--color-text-muted)]" : "text-[var(--color-text-primary)]")}>
          {activity.title}
        </p>
        <p className="text-xs text-[var(--color-text-secondary)]">{activity.date} · {activity.startTime}</p>
      </div>
      <span className="text-xs text-[var(--color-text-secondary)]">{formatUsdAmount(activity.cost)}</span>
      {activity.completed && <CheckCircle2 className="w-4 h-4 text-[var(--color-text-success)]" />}
    </div>
  );
}

// ─── Main Dashboard ────────────────────────────────────────────────────────────
export default function Dashboard() {
  const { user, loading: authLoading } = useAuth();
  const { userProfile, expenses, weeklySavingsGoal, activities, syncStore, currentSubject, availabilityWindows, savedEventIds, toggleSavedEvent } = useAppStore();
  const router = useRouter();
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [nearbyResult, setNearbyResult] = useState<{ key: string; events: CatalogEvent[] | null } | null>(null);
  const [nearbyRefresh, setNearbyRefresh] = useState(0);
  const hasAccountData = Boolean(user && currentSubject === user.id && userProfile);
  const profileCoordinates = readProfileCoordinates(userProfile);
  const userLat = profileCoordinates?.lat ?? DEFAULT_CATALOG_CENTER.lat;
  const userLng = profileCoordinates?.lng ?? DEFAULT_CATALOG_CENTER.lng;
  const eventCountLabel = profileCoordinates ? "Events nearby" : "Catalog events";
  const refreshEventLabel = profileCoordinates ? "Refresh nearby events" : "Refresh catalog events";
  const nearbyKey = user && hasAccountData ? JSON.stringify([user.id, userLat, userLng, nearbyRefresh]) : null;
  const currentNearby = nearbyResult?.key === nearbyKey ? nearbyResult : null;
  const nearbyEvents = currentNearby?.events ?? [];
  const nearbyUnavailable = currentNearby?.events === null;
  const eventsLoading = nearbyKey !== null && nearbyResult?.key !== nearbyKey;
  const [ranking, setRanking] = useState<{ userId: string; events: ScoredEvent[] } | null>(null);
  const scoredEvents = ranking?.userId === user?.id ? ranking?.events ?? [] : [];
  const currentWeek = useCurrentPlannerWeek();
  const { totalSpent, remaining: budgetRemaining, remainingMinor: budgetRemainingMinor } = useMemo(
    () => summarizeUsdBudget(weeklySavingsGoal, expensesInRange(expenses, currentWeek)),
    [weeklySavingsGoal, expenses, currentWeek],
  );

  useEffect(() => { if (hasAccountData) syncStore(); }, [hasAccountData, currentSubject, syncStore]);

  useEffect(() => {
    // Only redirect to onboarding once auth is settled and profile is loaded
    if (!authLoading && hasAccountData && userProfile && !userProfile.onboardingCompleted) {
      router.push("/onboarding");
    }
  }, [userProfile, router, authLoading, hasAccountData]);

  useEffect(() => {
    if (nearbyKey === null) return;
    const controller = new AbortController();
    async function fetchNearby(key: string) {
      try {
        const params = new URLSearchParams({ lat: String(userLat), lng: String(userLng), days: "14", limit: "6" });
        const res = await fetch("/api/events?" + params, { signal: controller.signal });
        const events = res.ok ? (await res.json())?.events : null;
        if (controller.signal.aborted) return;
        setNearbyResult({ key, events: Array.isArray(events) ? events : null });
      } catch {
        if (!controller.signal.aborted) setNearbyResult({ key, events: null });
      }
    }
    void fetchNearby(nearbyKey);
    return () => controller.abort();
  }, [nearbyKey, userLat, userLng]);

  // Fetch + score personalised recommendations
  const fetchRecommendations = useCallback(async (signal: AbortSignal) => {
    if (!userProfile || !user?.id) return;
    try {
      const { fetchAndScoreRecommendations } = await import("@/services/recommendation-service");
      const results = await fetchAndScoreRecommendations({
        subject: user.id,
        userPreferences: userProfile.preferences || [],
        userVibes: userProfile.vibes || [],
        weeklyBudgetRemainingMinor: budgetRemainingMinor,
        userLat,
        userLng,
        availabilityWindows: availabilityWindows || [],
      }, 4, signal);
      if (!signal.aborted) setRanking({ userId: user.id, events: results });
    } catch {}
  }, [user?.id, userProfile, budgetRemainingMinor, availabilityWindows, userLat, userLng]);

  useEffect(() => {
    if (!hasAccountData || !userProfile?.onboardingCompleted) return;
    const controller = new AbortController();
    fetchRecommendations(controller.signal);
    return () => controller.abort();
  }, [hasAccountData, userProfile, fetchRecommendations]);

  const budgetPct = weeklySavingsGoal > 0 ? Math.min((totalSpent / weeklySavingsGoal) * 100, 100) : 0;
  const upcomingActivities = listUpcomingActivities(activities, currentWeek, new Date());

  if (authLoading || (user && !hasAccountData)) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-2 border-[var(--color-primary)] border-t-transparent rounded-full animate-spin" />
    </div>
  );

  if (!user) return <LandingPage onLogin={() => setIsLoginModalOpen(true)} isLoginOpen={isLoginModalOpen} onLoginClose={() => setIsLoginModalOpen(false)} />;
  if (!userProfile) return null;

  return (
    <div className="space-y-6 animate-fade-up">
      {/* Greeting Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="page-header">{getGreeting(userProfile.name)}</h1>
          <p className="page-subtitle">
            {format(new Date(), "EEEE, MMMM d")} · {profileCoordinates
              ? `Events around ${userProfile.location || "your selected area"}`
              : "Your plan and the curated event catalog"}
          </p>
        </div>
        <Link href="/discover"
          className="hidden md:flex items-center gap-2 btn-primary text-sm rounded-full px-4 py-2">
          <Plus className="w-4 h-4" /> Find Events
        </Link>
      </div>

      {/* Stats Row */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard icon={DollarSign} label="Budget remaining" value={formatUsdAmount(budgetRemaining)}
          sub={`of ${formatUsdAmount(weeklySavingsGoal)} this week`} color="#1a73e8" />
        <StatCard icon={Calendar} label="Browser activities" value={String(upcomingActivities.length)}
          sub="upcoming this week" color="#e91e63" />
        <StatCard icon={TrendingUp} label="Spent so far" value={formatUsdAmount(totalSpent)}
          sub={`${budgetPct.toFixed(0)}% of budget`} color="#f57c00" />
        <StatCard icon={Zap} label={eventCountLabel} value={eventsLoading ? "..." : nearbyUnavailable ? "—" : String(nearbyEvents.length)}
          sub="in the next 14 days" color="#34a853" />
      </div>

      {/* Budget Progress Bar */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-medium text-[var(--color-text-primary)]">Weekly Budget</span>
          <span className="text-sm text-[var(--color-text-secondary)]">{formatUsdAmount(totalSpent)} / {formatUsdAmount(weeklySavingsGoal)}</span>
        </div>
        <div className="h-2 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-700"
            style={{
              width: `${budgetPct}%`,
              background: budgetPct > 90 ? "var(--color-error)" : budgetPct > 70 ? "var(--color-warning)" : "var(--color-primary)"
            }}
          />
        </div>
        <div className="flex justify-between mt-1">
          <span className="text-xs text-[var(--color-text-muted)]">
            {budgetPct > 90 ? "⚠️ Almost at limit" : `${formatUsdAmount(budgetRemaining)} remaining`}
          </span>
          <Link href="/budget" className="text-xs text-[var(--color-primary)] font-medium">Manage →</Link>
        </div>
      </div>

      {/* Picked For You — personalised scored recommendations */}
      {scoredEvents.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[var(--color-primary)]" />
              <h2 className="text-base font-semibold text-[var(--color-text-primary)]">Picked For You</h2>
            </div>
            <Link href="/discover" className="text-xs text-[var(--color-primary)] font-medium flex items-center gap-1">
              See all <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {scoredEvents.map((ev) => {
              const color = getCategoryColor(ev.category);
              return (
                <Link key={ev.id} href={"/events/" + encodeURIComponent(ev.id)} aria-label={ev.title}
                  className="block card card-interactive p-3 space-y-2"
                  style={{ "--event-color": color } as React.CSSProperties}>
                  <div className="flex items-start justify-between gap-2">
                    <span className={cn("event-chip text-[10px]", getCategoryChipClass(ev.category))}>
                      {ev.category || "Event"}
                    </span>
                    <span className={cn("text-xs font-semibold flex-shrink-0", ev.isFree ? "text-[var(--color-free)]" : "text-[var(--color-text-secondary)]")}>
                      <CatalogPrice price={ev} />
                    </span>
                  </div>
                  <p className="text-sm font-medium text-[var(--color-text-primary)] line-clamp-2 leading-snug">{ev.title}</p>
                  <p className="text-xs text-[var(--color-text-muted)] truncate">{ev.reason}</p>
                  <div className="flex items-center gap-1 text-xs text-[var(--color-text-secondary)]">
                    <Clock className="w-3 h-3 flex-shrink-0" />
                    <span>{format(ev.startDateTime instanceof Date ? ev.startDateTime : new Date(ev.startDateTime), "EEE, MMM d")}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Events */}
        <div className="lg:col-span-3 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
              {profileCoordinates ? "Events Near You" : "Curated Catalog Events"}
            </h2>
            <div className="flex items-center gap-2">
              <button type="button" aria-label={refreshEventLabel} onClick={() => setNearbyRefresh(value => value + 1)} className="p-1.5 rounded-full hover:bg-[var(--color-bg-alt)] transition-colors">
                <RefreshCw className={cn("w-4 h-4 text-[var(--color-text-muted)]", eventsLoading && "animate-spin")} />
              </button>
              <Link href="/discover" className="text-xs text-[var(--color-primary)] font-medium flex items-center gap-1">
                See all <ChevronRight className="w-3 h-3" />
              </Link>
            </div>
          </div>
          {eventsLoading ? (
            <div className="space-y-3">
              {[1,2,3].map(i => (
                <div key={i} className="card p-4 h-24 animate-pulse bg-[var(--color-bg-alt)]" />
              ))}
            </div>
          ) : nearbyUnavailable ? (
            <div className="card p-6 text-center">
              <p role="status" className="text-sm text-[var(--color-text-secondary)]">
                {profileCoordinates ? "Nearby events couldn’t be loaded." : "Catalog events couldn’t be loaded."}
              </p>
              <button type="button" className="btn-secondary mt-3" onClick={() => setNearbyRefresh(value => value + 1)}>
                Try again
              </button>
            </div>
          ) : nearbyEvents.length > 0 ? (
            <div className="space-y-2">
              {nearbyEvents.slice(0,6).map(ev => (
                <EventCard key={ev.id} event={ev}
                  saved={savedEventIds.includes(ev.id)}
                  onSave={() => toggleSavedEvent(ev.id)} />
              ))}
            </div>
          ) : (
            <div className="card p-8 text-center">
              <Compass className="w-8 h-8 text-[var(--color-text-muted)] mx-auto mb-3" />
              <p className="text-sm font-medium text-[var(--color-text-primary)] mb-1">
                {profileCoordinates ? "No nearby events found" : "No events found in this catalog region"}
              </p>
              <p className="text-sm text-[var(--color-text-secondary)] mb-4">
                Try a wider area or different dates in Discover.
              </p>
              <a href="/discover" className="btn-primary rounded-full px-5 py-2 text-sm inline-flex items-center gap-2">
                <Compass className="w-4 h-4" /> Go to Discover
              </a>
            </div>
          )}
        </div>

        {/* Right: My Week */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--color-text-primary)]">My Week</h2>
            <Link href="/planner" className="text-xs text-[var(--color-primary)] font-medium flex items-center gap-1">
              Open planner <ChevronRight className="w-3 h-3" />
            </Link>
          </div>
          <div className="card overflow-hidden">
            {upcomingActivities.length > 0 ? (
              <div className="divide-y divide-[var(--color-border-light)]">
                {upcomingActivities.slice(0, 5).map(act => (
                  <div key={act.id} className="px-1 py-0.5">
                    <ActivityRow activity={act} />
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-6 text-center">
                <Calendar className="w-8 h-8 text-[var(--color-text-muted)] mx-auto mb-2" />
                <p className="text-sm text-[var(--color-text-secondary)] mb-3">No browser activities planned this week</p>
                <Link href="/planner" className="btn-ghost text-xs rounded-full px-3 py-1.5 inline-flex items-center gap-1">
                  <Plus className="w-3 h-3" /> Add activity
                </Link>
              </div>
            )}
          </div>

          <DashboardSyncedActivities key={JSON.stringify([user.id, currentWeek.from, currentWeek.to])}
            subject={user.id} from={currentWeek.from.toISOString()} to={currentWeek.to.toISOString()} />

          <DashboardSyncedBudgets key={"budgets-" + user.id} subject={user.id} />

          <DashboardSyncedGoals key={"goals-" + user.id} subject={user.id} />

          {/* Quick AI suggestion */}
          <div className="card p-4 border-[var(--color-primary)] border-opacity-30 bg-[var(--color-primary-light)]">
            <div className="flex items-center gap-2 mb-2">
              <Sparkles className="w-4 h-4 text-[var(--color-primary)]" />
              <span className="text-xs font-semibold text-[var(--color-primary)]">AI Planner</span>
            </div>
            <p className="text-sm text-[var(--color-text-secondary)] mb-3">
              Let AI build a weekend draft from your budget, interests, and available catalog listings.
            </p>
            <Link href="/ai" className="flex items-center gap-2 text-sm font-medium text-[var(--color-primary)]">
              Plan my weekend <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Landing Page (unauthenticated) ──────────────────────────────────────────
function LandingPage({ onLogin, isLoginOpen, onLoginClose }: {
  onLogin: () => void; isLoginOpen: boolean; onLoginClose: () => void;
}) {
  const features = [
    { icon: Compass,   color: "#1a73e8", title: "Explore Event Listings",   desc: "Browse public catalog listings with source and freshness details." },
    { icon: DollarSign,color: "#34a853", title: "Budget-Aware Planning",    desc: "Set a weekly budget and instantly see which events fit — no mental math required." },
    { icon: Sparkles,  color: "#e91e63", title: "AI Weekend Planner",       desc: "Turn your free time and budget into a draft using available catalog listings." },
    { icon: Star,      color: "#f57c00", title: "Goals & Progress Tracking", desc: "Set short and long-term experience goals, check in at events, and track your progress." },
  ];

  const mockEvents = [
    { title: "Community art walk", cat: "Arts",    cost: "Free", color: "#e91e63", time: "Sat · 11:00 AM" },
    { title: "Cooking workshop",   cat: "Food",    cost: "$12",  color: "#e64a19", time: "Sat · 2:00 PM" },
    { title: "Park nature loop",   cat: "Outdoor", cost: "Free", color: "#f57c00", time: "Sun · 9:00 AM"  },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-20 py-10 px-2">

      {/* ── Hero ──────────────────────────────────────────────────────────── */}
      <div className="text-center space-y-6 animate-fade-up">
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-[var(--color-primary-light)] text-[var(--color-primary)] text-xs font-bold tracking-wide">
          <Zap className="w-3.5 h-3.5" />
          Free · Guest catalog browsing · No location permission
        </div>

        <div className="space-y-3">
          <h1 className="text-5xl md:text-6xl font-bold text-[var(--color-text-primary)] leading-[1.1] tracking-tight">
            Stop scrolling.
          </h1>
          <h1 className="text-5xl md:text-6xl font-bold leading-[1.1] tracking-tight gradient-text">
            Start exploring.
          </h1>
        </div>

        <p className="text-lg text-[var(--color-text-secondary)] max-w-lg mx-auto leading-relaxed">
          Explore public event listings, plan a weekend, and keep track of spending — all in one place.
        </p>

        <div className="flex gap-3 justify-center pt-2 flex-wrap">
          <Link
            href="/signup"
            className="btn-primary rounded-full px-8 py-3.5 text-sm font-bold shadow-lg"
          >
            Get started — it&apos;s free
          </Link>
          <button
            onClick={onLogin}
            className="rounded-full px-8 py-3.5 text-sm font-semibold border-2 border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)] hover:border-[var(--color-text-muted)] transition-all"
          >
            Sign in
          </button>
        </div>

        <p className="text-xs text-[var(--color-text-muted)]">
          Browse the catalog as a guest. Sign in to save events and manage your plan.
        </p>
      </div>

      {/* ── App preview mockup ─────────────────────────────────────────────── */}
      <div className="relative mx-auto max-w-2xl animate-fade-up animate-stagger-2">
        {/* Glow behind */}
        <div
          className="absolute -inset-6 -z-10 rounded-[32px] blur-3xl opacity-25"
          style={{ background: "linear-gradient(135deg, #1a73e8 0%, #7c3aed 50%, #e91e63 100%)" }}
        />

        <div className="card overflow-hidden shadow-xl">
          {/* Topbar */}
          <div className="flex items-center gap-2 px-4 py-3 bg-[var(--color-surface)] border-b border-[var(--color-border)]">
            <div className="w-6 h-6 rounded-lg bg-[var(--color-primary)] flex items-center justify-center">
              <Compass className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="text-xs font-bold text-[var(--color-text-primary)]">Escapade</span>
            <div className="flex-1" />
            <div className="text-[10px] px-2.5 py-1 rounded-full bg-[var(--color-bg-alt)] text-[var(--color-text-muted)] font-medium">
              Sample plan
            </div>
          </div>

          {/* Dashboard content */}
          <div className="p-5 bg-[var(--color-bg)] space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-[var(--color-text-primary)]">Good evening, Alex 🌙</p>
              <span className="text-[10px] text-[var(--color-text-muted)]">Friday, Jul 14</span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {[
                { label: "Budget left",  value: "$47",      color: "#1a73e8" },
                { label: "Planned",      value: "3 events", color: "#e91e63" },
                { label: "Spent",        value: "$53",      color: "#f57c00" },
                { label: "Planned",      value: "3",        color: "#34a853" },
              ].map(s => (
                <div key={s.label} className="card p-2.5 text-center">
                  <p className="text-base font-bold" style={{ color: s.color }}>{s.value}</p>
                  <p className="text-[9px] text-[var(--color-text-muted)] mt-0.5 leading-tight">{s.label}</p>
                </div>
              ))}
            </div>

            {/* Budget bar */}
            <div className="card p-3 space-y-1.5">
              <div className="flex justify-between text-[10px]">
                <span className="font-medium text-[var(--color-text-secondary)]">Weekly Budget</span>
                <span className="text-[var(--color-text-muted)]">$53 / $100</span>
              </div>
              <div className="h-1.5 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
                <div className="h-full w-[53%] rounded-full bg-[var(--color-primary)]" />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-text-muted)]">Illustration · not live listings</p>
              {mockEvents.map(ev => (
                <div
                  key={ev.title}
                  className="event-card card p-2.5 flex items-center gap-3"
                  style={{ "--event-color": ev.color } as React.CSSProperties}
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
                    style={{ background: ev.color + "18" }}
                  >
                    <Star className="w-4 h-4" style={{ color: ev.color }} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-[var(--color-text-primary)] truncate">{ev.title}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)] mt-0.5">{ev.time}</p>
                  </div>
                  <span
                    className="text-[11px] font-bold flex-shrink-0"
                    style={{ color: ev.cost === "Free" ? "#34a853" : ev.color }}
                  >
                    {ev.cost}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* ── Features grid ─────────────────────────────────────────────────── */}
      <div className="space-y-6">
        <div className="text-center">
          <h2 className="text-3xl font-bold text-[var(--color-text-primary)] tracking-tight">
            Everything you need for a great weekend
          </h2>
          <p className="text-[var(--color-text-secondary)] mt-2 text-base">
            Built for people who want to get out more, spend smarter, and plan less.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {features.map((f, i) => (
            <div
              key={f.title}
              className={`card p-6 space-y-4 card-interactive animate-fade-up`}
              style={{ animationDelay: `${i * 0.07}s` }}
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center"
                style={{ background: f.color + "15" }}
              >
                <f.icon className="w-6 h-6" style={{ color: f.color }} />
              </div>
              <div>
                <h3 className="text-base font-bold text-[var(--color-text-primary)]">{f.title}</h3>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1.5 leading-relaxed">{f.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Social proof strip ─────────────────────────────────────────────── */}
      <div className="card p-8 text-center bg-gradient-to-br from-[var(--color-primary-light)] to-[var(--color-surface)]">
        <p className="text-sm font-medium text-[var(--color-text-secondary)]">
          Core features are free · Browse without a location permission · Sign in for personal plans
        </p>
      </div>

      {/* ── Bottom CTA ─────────────────────────────────────────────────────── */}
      <div className="text-center space-y-5 py-4">
        <h2 className="text-3xl font-bold text-[var(--color-text-primary)] tracking-tight">
          Ready to own your weekends?
        </h2>
        <p className="text-[var(--color-text-secondary)]">
          Join weekend planners already using Escapade — set up takes 2 minutes.
        </p>
        <Link
          href="/signup"
          className="inline-flex items-center gap-2 btn-primary rounded-full px-10 py-4 text-sm font-bold shadow-lg"
        >
          Start planning for free <ArrowRight className="w-4 h-4" />
        </Link>
        <p className="text-xs text-[var(--color-text-muted)]">No credit card required · Cancel anytime</p>
      </div>

      <LoginModal isOpen={isLoginOpen} onClose={onLoginClose} />
    </div>
  );
}
