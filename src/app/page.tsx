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
  Calendar, ChevronRight, Plus, Compass, Star, ArrowRight, CheckCircle2, Sparkles, RefreshCw
} from "lucide-react";
import { LoginModal } from "@/components/features/auth/LoginModal";
import { EventArt } from "@/components/features/events/EventArt";
import { categoryColor } from "@/lib/category-color";
import { cn } from "@/lib/utils";
import { format, isToday, isTomorrow, isThisWeek, parseISO } from "date-fns";
import { DEFAULT_CATALOG_CENTER, readProfileCoordinates } from "@/lib/catalog-location";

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
  if (h < 12) return `Good morning, ${first}`;
  if (h < 17) return `Good afternoon, ${first}`;
  return `Good evening, ${first}`;
}

// ─── Event Card Component ─────────────────────────────────────────────────────
function EventCard({ event, onSave, saved }: { event: CatalogEvent; onSave?: () => void; saved?: boolean }) {
  return (
    <div className="card card-interactive relative flex gap-4 p-3">
      <EventArt event={event} className="h-24 w-24 flex-shrink-0 rounded-xl sm:w-32" />
      <div className="min-w-0 flex-1 space-y-1 py-0.5">
        <p className="text-sm font-semibold text-[var(--color-primary)]">{formatEventDate(event.startDateTime)}</p>
        <h3 className="line-clamp-2 text-base font-bold">
          <Link href={"/events/" + encodeURIComponent(event.id)} className="after:absolute after:inset-0 hover:underline">
            {event.title}
          </Link>
        </h3>
        <p className="truncate text-sm text-[var(--color-text-secondary)]">
          {event.locationName && `${event.locationName} · `}<CatalogPrice price={event} />
        </p>
      </div>
      {onSave && (
        <button type="button" aria-label={"Save " + event.title} aria-pressed={saved} onClick={onSave}
          className={cn("btn-icon relative z-10", saved && "bg-[var(--color-sun)] text-[var(--color-on-sun)]")}>
          <Star className="h-5 w-5" fill={saved ? "currentColor" : "none"} />
        </button>
      )}
    </div>
  );
}

// ─── Activity Row ─────────────────────────────────────────────────────────────
function ActivityRow({ activity }: { activity: Activity }) {
  return (
    <div className="flex items-center gap-3 py-2 px-3 rounded-xl hover:bg-[var(--color-bg-alt)] transition-colors">
      <div className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: categoryColor(activity.category) }} />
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
        const params = new URLSearchParams({ lat: String(userLat), lng: String(userLng), radius: "50", days: "14", limit: "6" });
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
    <div className="space-y-8 animate-fade-up">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-header">{getGreeting(userProfile.name)}</h1>
          <p className="page-subtitle">
            {format(new Date(), "EEEE, MMMM d")} · {profileCoordinates
              ? `Events around ${userProfile.location || "your selected area"}`
              : "Your plan and the curated event catalog"}
          </p>
        </div>
        <Link href="/discover" className="btn-primary"><Compass className="h-4 w-4" aria-hidden="true" /> Find Events</Link>
      </div>

      {/* This week: money left leads, the other figures follow */}
      <section aria-label="This week" className="card grid gap-6 p-6 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] md:items-center">
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base">Weekly Budget</h2>
            <Link href="/budget" className="link text-sm">Manage</Link>
          </div>
          <p className="mt-1">
            <span className="font-display text-4xl font-extrabold">{formatUsdAmount(budgetRemaining)}</span>{" "}
            <span className="text-[var(--color-text-secondary)]">left of {formatUsdAmount(weeklySavingsGoal)}</span>
          </p>
          <div className="meter mt-3">
            <div style={{
              width: `${budgetPct}%`,
              background: budgetPct > 90 ? "var(--color-error)" : budgetPct > 70 ? "var(--color-warning)" : "var(--color-primary)",
            }} />
          </div>
          {budgetPct > 90 && <p className="mt-2 text-sm font-semibold text-[var(--color-text-error)]">Almost at your limit</p>}
        </div>
        <dl className="grid grid-cols-3 gap-4 md:border-l md:border-[var(--color-border)] md:pl-6">
          {[
            { label: "Spent so far", value: formatUsdAmount(totalSpent) },
            { label: "Browser activities", value: String(upcomingActivities.length) },
            { label: eventCountLabel, value: eventsLoading ? "…" : nearbyUnavailable ? "—" : String(nearbyEvents.length) },
          ].map(stat => (
            <div key={stat.label} className="flex flex-col-reverse justify-end">
              <dt className="text-sm text-[var(--color-text-secondary)]">{stat.label}</dt>
              <dd className="font-display text-2xl font-bold">{stat.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Picked For You — personalised scored recommendations */}
      {scoredEvents.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2>Picked For You</h2>
            <Link href="/discover" className="link flex items-center gap-1 text-sm">See all <ChevronRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {scoredEvents.map(ev => (
              <Link key={ev.id} href={"/events/" + encodeURIComponent(ev.id)} aria-label={ev.title}
                className="card card-interactive flex flex-col overflow-hidden">
                <EventArt event={ev} className="h-32 w-full" />
                <span className="flex flex-1 flex-col gap-1 p-4">
                  <span className="text-sm font-semibold text-[var(--color-primary)]">
                    {format(new Date(ev.startDateTime), "EEE, MMM d")} · <CatalogPrice price={ev} />
                  </span>
                  <span className="line-clamp-2 font-display font-bold leading-snug">{ev.title}</span>
                  <span className="line-clamp-2 text-sm text-[var(--color-text-secondary)]">{ev.reason}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Two-column layout */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Left: Events */}
        <div className="lg:col-span-3 space-y-4">
          <div className="flex items-center justify-between">
            <h2>
              {profileCoordinates ? "Events Near You" : "Curated Catalog Events"}
            </h2>
            <div className="flex items-center gap-2">
              <button type="button" aria-label={refreshEventLabel} onClick={() => setNearbyRefresh(value => value + 1)} className="btn-icon">
                <RefreshCw className={cn("h-4 w-4", eventsLoading && "animate-spin")} />
              </button>
              <Link href="/discover" className="link flex items-center gap-1 text-sm">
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
              <a href="/discover" className="btn-primary">
                <Compass className="w-4 h-4" /> Go to Discover
              </a>
            </div>
          )}
        </div>

        {/* Right: My Week */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h2>My Week</h2>
            <Link href="/planner" className="link flex items-center gap-1 text-sm">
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
                <Link href="/planner" className="btn-ghost">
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
          <div className="sunset rounded-[var(--radius-lg)] p-5 pb-24">
            <h2 className="flex items-center gap-2 text-lg"><Sparkles className="h-5 w-5" aria-hidden="true" /> AI Planner</h2>
            <p className="mb-4 mt-1 max-w-sm text-sm text-white/90">
              Let AI build a weekend draft from your budget, interests, and available catalog listings.
            </p>
            <Link href="/ai" className="btn-primary bg-[var(--color-sun)] text-[var(--color-on-sun)] hover:bg-white">
              Plan my weekend <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Landing Page (unauthenticated) ──────────────────────────────────────────
const landingPoints = [
  { title: "Find what’s on", text: "Concerts, markets, talks and tours from public listings, each with its source and when it was last checked." },
  { title: "Keep it in budget", text: "Set a weekly amount and see which events fit before you commit to anything." },
  { title: "Draft a weekend", text: "Give the AI planner your free time and budget. It suggests a plan from real listings for you to approve." },
  { title: "Follow through", text: "Set goals, check in at events and keep a journal of the weekends you want to remember." },
];

function LandingPage({ onLogin, isLoginOpen, onLoginClose }: {
  onLogin: () => void; isLoginOpen: boolean; onLoginClose: () => void;
}) {
  return (
    <div className="space-y-14">
      <section className="sunset rounded-[28px] px-6 pb-56 pt-14 text-center sm:px-12 sm:pb-72 sm:pt-20">
        <h1 className="mx-auto max-w-3xl text-5xl font-extrabold sm:text-7xl">Stop scrolling. Start exploring.</h1>
        <p className="mx-auto mt-5 max-w-xl text-lg text-white/90">
          See what’s happening near Detroit, plan a weekend around it, and keep track of what you spend.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/discover" className="btn-primary min-h-12 bg-[var(--color-sun)] px-6 text-[var(--color-on-sun)] hover:bg-white">
            <Compass className="h-5 w-5" aria-hidden="true" /> See what’s on
          </Link>
          <Link href="/signup" className="btn-secondary min-h-12 border-white/70 bg-[#3d1437] px-6 text-white hover:bg-[#64204f]">
            Create a free account
          </Link>
        </div>
      </section>

      <section>
        <h2 className="text-3xl font-extrabold">Everything you need for a great weekend</h2>
        <dl className="mt-6 grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {landingPoints.map(point => (
            <div key={point.title} className="border-t-2 border-[var(--color-primary)] pt-4">
              <dt className="font-display text-xl font-bold">{point.title}</dt>
              <dd className="mt-1.5 max-w-[48ch] text-[var(--color-text-secondary)]">{point.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="card flex flex-wrap items-center justify-between gap-5 p-7">
        <div>
          <h2 className="text-2xl">Ready to own your weekends?</h2>
          <p className="mt-1 text-[var(--color-text-secondary)]">
            Core features are free. Browse without an account or a location permission.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/signup" className="btn-primary">Get started</Link>
          <button type="button" onClick={onLogin} className="btn-secondary">Sign in</button>
        </div>
      </section>

      <LoginModal isOpen={isLoginOpen} onClose={onLoginClose} />
    </div>
  );
}
