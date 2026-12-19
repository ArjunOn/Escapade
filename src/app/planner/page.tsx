"use client";

import { formatUsdAmount, parseBrowserUsd, summarizePlannerBudget } from "@/lib/usd-budget";
import { Suspense, useState, useMemo, useEffect, useRef, useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { SyncedPreferences } from "@/components/features/planner/SyncedPreferences";
import { SyncedAvailability } from "@/components/features/planner/SyncedAvailability";
import { PlannerReservations } from "@/components/features/planner/PlannerReservations";
import { PrivatePlanningGroups } from "@/components/features/planner/PrivatePlanningGroups";
import { SyncedPlannerSlots } from "@/components/features/planner/SyncedPlannerSlots";
import { AccountDeletionRequest } from "@/components/features/profile/AccountDeletionRequest";
import { AvailabilityGrants } from "@/components/features/profile/AvailabilityGrants";
import { PlannerBudgetPanel } from "@/components/features/planner/PlannerBudgetPanel";
import { useAppStore } from "@/store";
import { cn } from "@/lib/utils";
import {
  Plus, Trash2, CheckCircle2, Circle, Clock, MapPin,
  ChevronLeft, ChevronRight, DollarSign, CloudRain
} from "lucide-react";
import { getWeatherForecast, isRainy, isOutdoorEvent, plannerWeatherEnabled, type WeatherDay } from "@/services/weather-service";
import {
  format, startOfWeek, addDays, isSameDay, parseISO, addWeeks, subWeeks
} from "date-fns";
import { DEFAULT_ACTIVITY_MINUTES } from "@/lib/planner-schedule";
import { setPlannerWeekStart, usePlannerWeekStart, weekdays } from "@/lib/planner-week-preference";
import { useBrowserLocales } from "@/lib/browser-locales";
import type { Category } from "@/lib/types";

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 6am–11pm
const temperatureUnitKey = "escapade-planner-temperature-unit";
const plannerPresentationChanged = "escapade-planner-presentation-changed";
type TemperatureUnit = "fahrenheit" | "celsius";
function readTemperatureUnit(): TemperatureUnit {
  return localStorage.getItem(temperatureUnitKey) === "celsius" ? "celsius" : "fahrenheit";
}

function subscribePlannerPresentation(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(plannerPresentationChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(plannerPresentationChanged, listener);
  };
}
const CATEGORY_COLORS: Record<string, string> = {
  Relaxation: "#60a5fa", Social: "#34d399", Outdoor: "#86efac",
  Sports: "#f87171", Events: "#1a73e8", Other: "#a78bfa",
  Budget: "#fbbf24", Traveling: "#f97316",
};

function getCatColor(cat?: string) { return CATEGORY_COLORS[cat || "Other"] || "#9aa0a6"; }

import { useToast } from "@/components/ui/Toast";

export default function PlannerPage() {
  const { user, loading } = useAuth();
  const subject = useAppStore(state => state.currentSubject);
  if (loading || (subject !== null && subject !== user?.id)) return <p role="status">Loading planner…</p>;
  return <AccountPlanner key={user?.id ?? "guest"} user={user} />;
}

function AccountPlanner({ user }: { user: ReturnType<typeof useAuth>["user"] }) {
  const { activities, addActivity, removeActivity, toggleActivity, weeklySavingsGoal, expenses, completeMission, userProfile } = useAppStore();
  const { toast } = useToast();
  const browserLocales = useBrowserLocales();
  const temperatureUnit = useSyncExternalStore<TemperatureUnit>(subscribePlannerPresentation, readTemperatureUnit, () => "fahrenheit");
  const presentation = useMemo(() => {
    const locales = browserLocales ? browserLocales.split(",") : ["en-US"];
    return {
      week: new Intl.DateTimeFormat(locales, { calendar: "gregory", month: "short", day: "numeric", year: "numeric" }),
      weekday: new Intl.DateTimeFormat(locales, { weekday: "short" }),
      fullWeekday: new Intl.DateTimeFormat(locales, { weekday: "long", timeZone: "UTC" }),
      day: new Intl.NumberFormat(locales, { useGrouping: false }),
      time: new Intl.DateTimeFormat(locales, { hour: "numeric", minute: "2-digit" }),
      forecastDay: new Intl.DateTimeFormat(locales, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }),
      precipitation: new Intl.NumberFormat(locales, { style: "percent" }),
      temperature: new Intl.NumberFormat(locales, {
        style: "unit", unit: temperatureUnit, unitDisplay: "short", maximumFractionDigits: 0,
      }),
    };
  }, [browserLocales, temperatureUnit]);
  const weekStartsOn = usePlannerWeekStart();
  const [weekDate, setWeekDate] = useState(() => new Date());
  const weekStart = useMemo(() => startOfWeek(weekDate, { weekStartsOn }), [weekDate, weekStartsOn]);
  const nextWeekStart = useMemo(() => addDays(weekStart, 7), [weekStart]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", date: format(new Date(), "yyyy-MM-dd"), startTime: "09:00", durationMinutes: DEFAULT_ACTIVITY_MINUTES, cost: "0.00", category: "Events" as Category, location: "" });
  const forecastRequest = useRef<AbortController | null>(null);
  const [forecast, setForecast] = useState<{ scope: string; days: WeatherDay[] } | null>(null);
  const [loadingForecast, setLoadingForecast] = useState<string | null>(null);
  const location = userProfile?.lat != null && userProfile.lng != null ? userProfile : null;
  const latitude = location?.lat ?? 42.3314;
  const longitude = location?.lng ?? -83.0458;
  const scope = JSON.stringify([user?.id, latitude, longitude]);
  const currentForecast = forecast?.scope === scope ? forecast : null;
  const weather = currentForecast?.days ?? [];
  const forecastLoading = loadingForecast === scope;

  useEffect(() => () => {
    forecastRequest.current?.abort();
    forecastRequest.current = null;
  }, [scope]);

  async function loadForecast() {
    if (forecastRequest.current) return;
    const controller = new AbortController();
    forecastRequest.current = controller;
    setLoadingForecast(scope);
    const days = await getWeatherForecast(latitude, longitude, controller.signal);
    if (controller.signal.aborted) return;
    forecastRequest.current = null;
    setLoadingForecast(null);
    setForecast({ scope, days });
  }

  function hideForecast() {
    forecastRequest.current?.abort();
    forecastRequest.current = null;
    setLoadingForecast(null);
    setForecast(null);
  }

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart]);

  const activitiesInWeek = useMemo(() =>
    activities.filter(a => {
      const d = parseISO(a.date);
      return d >= weekStart && d < nextWeekStart;
    }), [activities, weekStart, nextWeekStart]);

  const { outstanding, remaining, overBudget } = useMemo(
    () => summarizePlannerBudget(weeklySavingsGoal, expenses, activitiesInWeek, { from: weekStart, to: nextWeekStart }),
    [weeklySavingsGoal, expenses, activitiesInWeek, weekStart, nextWeekStart],
  );

  const submit = () => {
    if (!form.title) return;
    const cost = parseBrowserUsd(form.cost);
    if (cost === null) {
      toast("Enter a nonnegative USD cost with no more than two decimal places.", "error");
      return;
    }
    const problem = addActivity({ id: crypto.randomUUID(), ...form, cost, completed: false });
    if (problem) {
      toast(problem, "error");
      return;
    }
    toast(`"${form.title}" added to your week!`);
    setShowForm(false);
    setForm({ title: "", date: format(new Date(), "yyyy-MM-dd"), startTime: "09:00", durationMinutes: DEFAULT_ACTIVITY_MINUTES, cost: "0.00", category: "Events", location: "" });
  };

  const activitiesOnDay = (day: Date) =>
    activitiesInWeek.filter(a => isSameDay(parseISO(a.date), day));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="page-header">My Week</h1>
          <p id="planner-week" aria-live="polite" className="page-subtitle">
            {presentation.week.formatRange(weekStart, addDays(weekStart, 6))}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-sm text-[var(--color-text-secondary)]">Week starts on{" "}
            <select value={weekStartsOn} aria-controls="planner-week" className="btn-secondary" onChange={event => setPlannerWeekStart(event.target.value)}>
              {weekdays.map(day => <option key={day} value={day}>
                {presentation.fullWeekday.format(Date.UTC(2024, 0, 7 + day))}
              </option>)}
            </select>
          </label>
          <button aria-label="Previous week" aria-controls="planner-week" onClick={() => setWeekDate(w => subWeeks(w, 1))}
            className="p-2 rounded-full hover:bg-[var(--color-bg-alt)]"><ChevronLeft className="w-4 h-4" /></button>
          <button onClick={() => setWeekDate(new Date())} className="px-3 py-1.5 rounded-full text-xs font-medium text-[var(--color-primary)] hover:bg-[var(--color-primary-light)]">Today</button>
          <button aria-label="Next week" aria-controls="planner-week" onClick={() => setWeekDate(w => addWeeks(w, 1))}
            className="p-2 rounded-full hover:bg-[var(--color-bg-alt)]"><ChevronRight className="w-4 h-4" /></button>
          <button onClick={() => setShowForm(true)} className="flex items-center gap-1.5 btn-primary text-sm rounded-full px-4 py-2 ml-2">
            <Plus className="w-4 h-4" /> Add Activity
          </button>
          {activitiesInWeek.length > 0 && (
            <button
              onClick={() => {
                if (confirm("Archive this week’s browser activities? Expenses and journal entries stay in place.") &&
                    completeMission(weekStart, nextWeekStart)) {
                  toast("Week archived to history.");
                }
              }}
              className="flex items-center gap-1.5 text-sm rounded-full px-4 py-2 ml-1 border border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)]">
              Complete Week
            </button>
          )}
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-3 text-center">
          <p className="text-lg font-medium text-[var(--color-text-primary)]">{activitiesInWeek.length}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">activities</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-lg font-medium text-[var(--color-text-primary)]">{formatUsdAmount(outstanding)}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">unpaid planned spend</p>
        </div>
        <div className="card p-3 text-center">
          <p className={cn("text-lg font-medium", overBudget ? "text-[var(--color-text-error)]" : "text-[var(--color-text-success)]")}>
            {formatUsdAmount(remaining)}
          </p>
          <p className="text-xs text-[var(--color-text-secondary)]">budget left after plans</p>
        </div>
      </div>

      {plannerWeatherEnabled && <section className="card space-y-2 p-3" aria-label="Planner forecast">
        <p className="text-sm">Loading a forecast sends {location ? "your approximate saved location" : "approximate Detroit coordinates"} to Open-Meteo.</p>
        {forecastLoading || weather.length > 0
          ? <button type="button" className="btn-secondary" onClick={hideForecast}>Hide forecast</button>
          : <button type="button" className="btn-secondary" onClick={() => void loadForecast()}>{location ? "Load local forecast" : "Load Detroit forecast"}</button>}
        {forecastLoading && <p role="status">Loading forecast…</p>}
        {!forecastLoading && currentForecast && !weather.length && <p role="status">Forecast unavailable.</p>}
      </section>}
      {/* Weather Strip */}
      {weather.length > 0 && (
        <section className="card p-3 space-y-2" aria-label="Seven-day forecast">
          <p className="text-xs font-medium text-[var(--color-text-secondary)] mb-2">7-Day Forecast · {location?.location || (location ? "Saved location" : "Detroit")}</p>
          <label className="text-sm text-[var(--color-text-secondary)]">Temperature unit{" "}
            <select className="btn-secondary" value={temperatureUnit}
              onChange={event => {
                localStorage.setItem(temperatureUnitKey, event.target.value);
                window.dispatchEvent(new Event(plannerPresentationChanged));
              }}>
              <option value="fahrenheit">Fahrenheit (°F)</option>
              <option value="celsius">Celsius (°C)</option>
            </select>
          </label>
          <div className="grid grid-cols-7 gap-1">
            {weather.map(day => {
              const date = new Date(day.date + "T00:00:00");
              const hasOutdoor = activitiesInWeek.some(a =>
                isSameDay(parseISO(a.date), date) && isOutdoorEvent(a.category)
              );
              const rainy = isRainy(day);
              return (
                <div key={day.date} className={cn(
                  "flex flex-col items-center gap-0.5 p-1.5 rounded-lg text-center",
                  rainy && hasOutdoor ? "bg-amber-50 border border-amber-200" : "bg-[var(--color-bg-alt)]"
                )}>
                  <time dateTime={day.date} className="text-[10px] font-medium text-[var(--color-text-secondary)]">
                    {presentation.forecastDay.format(new Date(day.date + "T00:00:00Z"))}
                  </time>
                  <span className="text-base" role="img" aria-label={day.description}>{day.icon}</span>
                  <span className="text-[10px] text-[var(--color-text-primary)] font-medium">
                    {presentation.temperature.format(temperatureUnit === "celsius" ? day.temperatureMaxCelsius
                      : day.temperatureMaxCelsius * 9 / 5 + 32)}
                  </span>
                  {rainy && (
                    <span className="text-[9px] text-blue-500 font-medium">{presentation.precipitation.format(day.precipitationProbability / 100)}</span>
                  )}
                  {rainy && hasOutdoor && (
                    <CloudRain className="w-3 h-3 text-amber-500" aria-label="Rain warning for outdoor activity" />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Completion bar */}
      {activitiesInWeek.length > 0 && (() => {
        const done = activitiesInWeek.filter(a => a.completed).length;
        const pct = Math.round((done / activitiesInWeek.length) * 100);
        return (
          <div className="card p-4">
            <div className="flex justify-between text-xs text-[var(--color-text-secondary)] mb-2">
              <span>Week completion</span>
              <span className="font-medium text-[var(--color-text-primary)]">{done}/{activitiesInWeek.length} done · {pct}%</span>
            </div>
            <div className="h-2 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-500"
                style={{ width: `${pct}%`, background: pct === 100 ? "var(--color-success)" : "var(--color-primary)" }} />
            </div>
          </div>
        );
      })()}

      {/* Calendar Grid */}
      <div className="card overflow-hidden">
        {/* Day headers */}
        <div className="grid grid-cols-8 border-b border-[var(--color-border)]">
          <div className="p-3 text-xs text-[var(--color-text-muted)]" />
          {weekDays.map(day => (
            <div key={day.toISOString()} className={cn(
              "p-3 text-center border-l border-[var(--color-border-light)]",
              isSameDay(day, new Date()) && "bg-[var(--color-primary-light)]"
            )}>
              <p className="text-xs text-[var(--color-text-secondary)] font-medium">{presentation.weekday.format(day)}</p>
              <p className={cn("text-lg font-medium mt-0.5",
                isSameDay(day, new Date()) ? "text-[var(--color-primary)]" : "text-[var(--color-text-primary)]"
              )}>
                {presentation.day.format(day.getDate())}
              </p>
            </div>
          ))}
        </div>

        {/* Time slots */}
        <div className="overflow-y-auto max-h-[480px]">
          {HOURS.map(hour => (
            <div key={hour} className="grid grid-cols-8 border-b border-[var(--color-border-light)] min-h-[52px]">
              <div className="p-2 text-[11px] text-[var(--color-text-muted)] font-medium text-right pr-3 pt-2">
                {presentation.time.format(new Date().setHours(hour, 0, 0, 0))}
              </div>
              {weekDays.map(day => {
                const slots = activitiesOnDay(day).filter(a => {
                  const h = parseInt(a.startTime?.split(":")[0] || "0");
                  return h === hour;
                });
                return (
                  <div key={day.toISOString()} className={cn(
                    "border-l border-[var(--color-border-light)] p-1 relative",
                    isSameDay(day, new Date()) && "bg-[var(--color-primary-light)]/30"
                  )}>
                    {slots.map(act => (
                      <div key={act.id}
                        className="rounded-md px-2 py-1 text-white text-[10px] font-medium mb-1 cursor-pointer group relative"
                        style={{ background: getCatColor(act.category) }}>
                        <div className="truncate">{act.title}</div>
                        <div className="text-[9px] opacity-80">{formatUsdAmount(act.cost)}</div>
                        {/* Hover actions */}
                        <div className="absolute top-0.5 right-0.5 hidden group-hover:flex gap-0.5">
                          <button
                            onClick={() => { toggleActivity(act.id); if (!act.completed) toast(`Checked in: ${act.title} ✓`, "success"); }}
                            className="p-0.5 bg-white/20 rounded hover:bg-white/40"
                            title={act.completed ? "Undo check-in" : "Check in"}
                          >
                            {act.completed ? <CheckCircle2 className="w-3 h-3 text-green-300" /> : <Circle className="w-3 h-3" />}
                          </button>
                          <button onClick={() => { removeActivity(act.id); toast("Activity removed", "info"); }} className="p-0.5 bg-white/20 rounded hover:bg-red-400">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        {act.completed && act.checkedInAt && (
                          <div className="text-[8px] opacity-70 mt-0.5">
                            ✓ {presentation.time.format(new Date(act.checkedInAt))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Activity list for this week */}
      {activitiesInWeek.length > 0 && (
        <div className="card p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[var(--color-text-primary)]">All activities this week</h3>
          <div className="space-y-2">
            {activitiesInWeek.map(act => (
              <div key={act.id} className="flex items-center gap-3 py-2 px-3 rounded-xl hover:bg-[var(--color-bg-alt)] group">
                <button aria-label={`${act.completed ? "Undo check-in for" : "Check in for"} ${act.title}`} onClick={() => toggleActivity(act.id)}>
                  {act.completed
                    ? <CheckCircle2 className="w-5 h-5 text-[var(--color-text-success)]" />
                    : <Circle className="w-5 h-5 text-[var(--color-text-muted)]" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={cn("text-sm font-medium", act.completed && "line-through text-[var(--color-text-muted)]")}>{act.title}</p>
                  <div className="flex items-center gap-3 text-xs text-[var(--color-text-secondary)]">
                    <span className="flex items-center gap-1"><Clock className="w-3 h-3" />{act.date} · {act.startTime} · {act.durationMinutes ?? DEFAULT_ACTIVITY_MINUTES} min</span>
                    {act.location && <span className="flex items-center gap-1"><MapPin className="w-3 h-3" />{act.location}</span>}
                    <span className="flex items-center gap-1"><DollarSign className="w-3 h-3" />{formatUsdAmount(act.cost)}</span>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full text-white" style={{ background: getCatColor(act.category) }}>{act.category}</span>
                <button aria-label={`Remove ${act.title}`} onClick={() => removeActivity(act.id)}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-full text-[var(--color-text-error)] hover:bg-[var(--color-bg-hover)]">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sibling keys must differ: shared keys leave dead panels behind when the week changes. */}
      {user && <Suspense fallback={null}><SyncedPlannerSlots key={user.id + weekStart.toISOString()}
        subject={user.id} from={weekStart.toISOString()} to={nextWeekStart.toISOString()} /></Suspense>}
      {user && <PrivatePlanningGroups key={"planning-groups-" + user.id} subject={user.id}
        from={weekStart.toISOString()} to={nextWeekStart.toISOString()} />}
      {user && <PlannerReservations key={"reservations-" + user.id} subject={user.id} />}
      {user && <SyncedAvailability key={"availability-" + user.id} subject={user.id} />}
      {user && <SyncedPreferences key={"preferences-" + user.id} subject={user.id} />}
      {user && <PlannerBudgetPanel key={"budget-" + user.id} />}
      {user && <AccountDeletionRequest key={"account-deletion-" + user.id} subject={user.id}
        verifiedEmail={user.email_confirmed_at ? user.email : undefined} />}
      {user && <AvailabilityGrants key={"availability-grants-" + user.id} subject={user.id} />}

      {/* Add Activity Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">Add Activity</h2>
            <div className="space-y-3">
              <label htmlFor="manual-activity-name" className="block text-xs text-[var(--color-text-secondary)] mb-1">Activity name</label>
              <input id="manual-activity-name" className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="manual-activity-date" className="text-xs text-[var(--color-text-secondary)] mb-1 block">Date</label>
                  <input id="manual-activity-date" type="date" className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                    value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="manual-activity-start" className="text-xs text-[var(--color-text-secondary)] mb-1 block">Start time</label>
                  <input id="manual-activity-start" type="time" className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                    value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} />
                </div>
              </div>
              <label className="block text-xs text-[var(--color-text-secondary)]">
                Duration (minutes)
                <input className="mt-1 w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm"
                  type="number" min={1} step={1} value={form.durationMinutes}
                  onChange={e => setForm(f => ({ ...f, durationMinutes: Number(e.target.value) }))} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="manual-activity-cost" className="text-xs text-[var(--color-text-secondary)] mb-1 block">Cost (USD)</label>
                  <input id="manual-activity-cost" type="text" inputMode="decimal" aria-label="Activity cost in USD"
                    className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                    value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="manual-activity-category" className="text-xs text-[var(--color-text-secondary)] mb-1 block">Category</label>
                  <select id="manual-activity-category" className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none"
                    value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value as Category }))}>
                    {["Events","Relaxation","Social","Outdoor","Sports","Traveling","Budget","Other"].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <input aria-label="Activity location, optional" className="w-full px-3 py-2 rounded-lg border border-[var(--color-border)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
                placeholder="Location (optional)" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setShowForm(false)} className="flex-1 py-2.5 rounded-xl border border-[var(--color-border)] text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)]">Cancel</button>
              <button onClick={submit} className="flex-1 py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)]">Add Activity</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
