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
import { toneStyle } from "@/lib/category-color";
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
          <span className="flex items-center gap-1">
          <button aria-label="Previous week" aria-controls="planner-week" onClick={() => setWeekDate(w => subWeeks(w, 1))}
            className="btn-icon"><ChevronLeft className="w-4 h-4" /></button>
          <button onClick={() => setWeekDate(new Date())} className="btn-ghost px-3">Today</button>
          <button aria-label="Next week" aria-controls="planner-week" onClick={() => setWeekDate(w => addWeeks(w, 1))}
            className="btn-icon"><ChevronRight className="w-4 h-4" /></button>
          </span>
          <button onClick={() => setShowForm(true)} className="btn-primary">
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
              className="btn-secondary">
              Complete Week
            </button>
          )}
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-3 text-center">
          <p className="font-display text-xl font-bold text-[var(--color-text-primary)]">{activitiesInWeek.length}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">activities</p>
        </div>
        <div className="card p-3 text-center">
          <p className="font-display text-xl font-bold text-[var(--color-text-primary)]">{formatUsdAmount(outstanding)}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">unpaid planned spend</p>
        </div>
        <div className="card p-3 text-center">
          <p className={cn("font-display text-xl font-bold", overBudget ? "text-[var(--color-text-error)]" : "text-[var(--color-text-success)]")}>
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
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
            {weather.map(day => {
              const date = new Date(day.date + "T00:00:00");
              const hasOutdoor = activitiesInWeek.some(a =>
                isSameDay(parseISO(a.date), date) && isOutdoorEvent(a.category)
              );
              const rainy = isRainy(day);
              return (
                <div key={day.date} className={cn(
                  "flex flex-col items-center gap-0.5 p-1.5 rounded-lg text-center",
                  rainy && hasOutdoor ? "border border-[var(--color-text-warning)]" : "bg-[var(--color-bg-alt)]"
                )}>
                  <time dateTime={day.date} className="text-xs font-medium text-[var(--color-text-secondary)]">
                    {presentation.forecastDay.format(new Date(day.date + "T00:00:00Z"))}
                  </time>
                  <span className="text-base" role="img" aria-label={day.description}>{day.icon}</span>
                  <span className="text-xs text-[var(--color-text-primary)] font-medium">
                    {presentation.temperature.format(temperatureUnit === "celsius" ? day.temperatureMaxCelsius
                      : day.temperatureMaxCelsius * 9 / 5 + 32)}
                  </span>
                  {rainy && (
                    <span className="text-xs text-[var(--color-tech)] font-medium">{presentation.precipitation.format(day.precipitationProbability / 100)}</span>
                  )}
                  {rainy && hasOutdoor && (
                    <CloudRain className="w-3 h-3 text-[var(--color-text-warning)]" aria-label="Rain warning for outdoor activity" />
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
            <div className="meter">
              <div className="h-full"
                style={{ width: `${pct}%`, background: pct === 100 ? "var(--color-success)" : "var(--color-primary)" }} />
            </div>
          </div>
        );
      })()}

      {/* Calendar Grid */}
      <div className="card overflow-x-auto">
        {/* Day headers */}
        <div className="grid min-w-[760px] grid-cols-8 border-b border-[var(--color-border)]">
          <div className="p-3 text-xs text-[var(--color-text-muted)]" />
          {weekDays.map(day => (
            <div key={day.toISOString()} className={cn(
              "p-3 text-center border-l border-[var(--color-border-light)]",
              isSameDay(day, new Date()) && "bg-[var(--color-primary-light)]"
            )}>
              <p className="text-xs text-[var(--color-text-secondary)] font-medium">{presentation.weekday.format(day)}</p>
              <p className={cn("font-display text-xl font-bold mt-0.5",
                isSameDay(day, new Date()) ? "text-[var(--color-primary)]" : "text-[var(--color-text-primary)]"
              )}>
                {presentation.day.format(day.getDate())}
              </p>
            </div>
          ))}
        </div>

        {/* Time slots */}
        <div className="max-h-[480px] min-w-[760px] overflow-y-auto">
          {HOURS.map(hour => (
            <div key={hour} className="grid grid-cols-8 border-b border-[var(--color-border-light)] min-h-[52px]">
              <div className="p-2 text-xs text-[var(--color-text-muted)] font-medium text-right pr-3 pt-2">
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
                        className="tone mb-1 rounded-md border-l-[3px] border-[var(--tone)] px-2 py-1 text-xs font-semibold"
                        style={toneStyle(act.category)}>
                        <div className="truncate">{act.title}</div>
                        <div className="text-xs font-medium">{formatUsdAmount(act.cost)}</div>
                        {/* Hover actions */}
                        <div className="mt-1 flex gap-1">
                          <button
                            onClick={() => { toggleActivity(act.id); if (!act.completed) toast(`Checked in: ${act.title} ✓`, "success"); }}
                            className="rounded p-1 hover:bg-[var(--color-surface)]"
                            title={act.completed ? "Undo check-in" : "Check in"}
                            aria-label={`${act.completed ? "Undo check-in for" : "Check in for"} ${act.title}, calendar`}
                          >
                            {act.completed ? <CheckCircle2 className="w-3 h-3" /> : <Circle className="w-3 h-3" />}
                          </button>
                          <button aria-label={`Remove ${act.title}, calendar`} onClick={() => { removeActivity(act.id); toast("Activity removed", "info"); }} className="rounded p-1 hover:bg-[var(--color-surface)]">
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                        {act.completed && act.checkedInAt && (
                          <div className="mt-0.5 text-xs font-medium">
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
          <h3 className="section-title">All activities this week</h3>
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
                <span className="chip tone" style={toneStyle(act.category)}>{act.category}</span>
                <button aria-label={`Remove ${act.title}`} onClick={() => removeActivity(act.id)}
                  className="btn-icon hover:text-[var(--color-text-error)]">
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
        <div className="dialog-backdrop">
          <div className="dialog-panel max-w-md p-6 space-y-4">
            <h2 className="section-title">Add Activity</h2>
            <div className="space-y-3">
              <label htmlFor="manual-activity-name" className="field-label">Activity name</label>
              <input id="manual-activity-name" className="input-field"
                value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} />
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="manual-activity-date" className="field-label">Date</label>
                  <input id="manual-activity-date" type="date" className="input-field"
                    value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="manual-activity-start" className="field-label">Start time</label>
                  <input id="manual-activity-start" type="time" className="input-field"
                    value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} />
                </div>
              </div>
              <label className="field-label">
                Duration (minutes)
                <input className="input-field mt-1"
                  type="number" min={1} step={1} value={form.durationMinutes}
                  onChange={e => setForm(f => ({ ...f, durationMinutes: Number(e.target.value) }))} />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="manual-activity-cost" className="field-label">Cost (USD)</label>
                  <input id="manual-activity-cost" type="text" inputMode="decimal" aria-label="Activity cost in USD"
                    className="input-field"
                    value={form.cost} onChange={e => setForm(f => ({ ...f, cost: e.target.value }))} />
                </div>
                <div>
                  <label htmlFor="manual-activity-category" className="field-label">Category</label>
                  <select id="manual-activity-category" className="input-field"
                    value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value as Category }))}>
                    {["Events","Relaxation","Social","Outdoor","Sports","Traveling","Budget","Other"].map(c => <option key={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <input aria-label="Activity location, optional" className="input-field"
                placeholder="Location (optional)" value={form.location} onChange={e => setForm(f => ({ ...f, location: e.target.value }))} />
            </div>
            <div className="flex gap-3 pt-2">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={submit} className="btn-primary flex-1">Add Activity</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
