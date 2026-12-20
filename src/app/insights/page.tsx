"use client";

import { SyncedProgress } from "@/components/features/planner/SyncedProgress";
import { useAuth } from "@/contexts/AuthContext";
import { formatUsdAmount, sumUsd } from "@/lib/usd-budget";
import { useMemo } from "react";
import { useAppStore } from "@/store";
import {
  BarChart2, CheckCircle2, DollarSign, Zap,
  Flame, Trophy, Target, Calendar, Star
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  LineChart, Line, CartesianGrid, PieChart, Pie, Cell
} from "recharts";
import { format, parseISO, startOfWeek, isSameMonth } from "date-fns";
import { getLocalGamificationSummary } from "@/services/gamification-service";
import { categoryColor } from "@/lib/category-color";
import { cn } from "@/lib/utils";

function StatTile({ icon: Icon, label, value, sub, tone }: {
  icon: React.ElementType; label: string; value: string; sub?: string; tone: string;
}) {
  return (
    <div className="card p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-[var(--color-text-secondary)]">
        <Icon className="h-4 w-4" style={{ color: `var(--color-${tone})` }} aria-hidden="true" /> {label}
      </p>
      <p className="mt-2 font-display text-3xl font-extrabold">{value}</p>
      {sub && <p className="text-xs text-[var(--color-text-muted)] mt-0.5">{sub}</p>}
    </div>
  );
}

const tooltipStyle = {
  background: "var(--color-surface)", border: "1px solid var(--color-border)", borderRadius: 12, color: "var(--color-text-primary)",
};

export default function InsightsPage() {
  const { user, loading } = useAuth();
  const subject = useAppStore(state => state.currentSubject);
  if (loading || (user && user.id !== subject)) return <p role="status">Loading insights…</p>;
  if (!user) return <p>Sign in to view your insights.</p>;
  return <AccountInsights key={user.id} />;
}

function AccountInsights() {
  const { activities, expenses, history, weeklySavingsGoal, savedEventIds } = useAppStore();

  const completionRate = useMemo(() => {
    if (!activities.length) return 0;
    return Math.round((activities.filter(a => a.completed).length / activities.length) * 100);
  }, [activities]);

  const totalSpent = useMemo(() => sumUsd(expenses.map(e => e.amount)), [expenses]);

  const gamification = useMemo(
    () => getLocalGamificationSummary({ activities, history }),
    [activities, history]
  );

  const categoryData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) map[e.category] = (map[e.category] || 0) + e.amount;
    return Object.entries(map)
      .map(([name, value]) => ({ name, value: Math.round(value) }))
      .sort((a, b) => b.value - a.value);
  }, [expenses]);

  const weeklySpend = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of expenses) {
      const wk = format(startOfWeek(parseISO(e.date), { weekStartsOn: 1 }), "MMM d");
      map[wk] = (map[wk] || 0) + e.amount;
    }
    return Object.entries(map).map(([week, amount]) => ({ week, amount: Math.round(amount) }));
  }, [expenses]);

  const thisMonthActivities = useMemo(() =>
    activities.filter(a => isSameMonth(parseISO(a.date), new Date())), [activities]);

  const activityBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    for (const a of activities) map[a.category] = (map[a.category] || 0) + 1;
    return Object.entries(map).map(([name, value]) => ({ name, value }));
  }, [activities]);

  const isEmpty = activities.length === 0 && expenses.length === 0 && history.length === 0;

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="page-header">Insights</h1>
        <p className="page-subtitle">Your activity and spending trends</p>
      </div>
      <SyncedProgress />

      {/* Stat tiles */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatTile icon={CheckCircle2} label="Completion" value={`${completionRate}%`}
          sub={`${activities.filter(a=>a.completed).length}/${activities.length} done`} tone="wellness" />
        <StatTile icon={DollarSign} label="Total spent" value={formatUsdAmount(totalSpent)}
          sub={`goal: ${formatUsdAmount(weeklySavingsGoal)}/wk`} tone="food" />
        <StatTile icon={Flame} label="Streak" value={`${gamification.streak} wks`}
          sub="planning streak" tone="sports" />
        <StatTile icon={Trophy} label="Score" value={`${gamification.weekendScore}/100`}
          sub="weekend score" tone="family" />
      </div>

      {/* Score + Badges row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Score visual */}
        <div className="card p-5 space-y-3">
          <h3 className="section-title">Weekend Score</h3>
          <div className="relative h-3 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
            <div className="h-full rounded-full transition-all duration-1000"
              style={{
                width: `${gamification.weekendScore}%`,
                background: gamification.weekendScore >= 70
                  ? "var(--color-success)"
                  : gamification.weekendScore >= 40
                    ? "var(--color-warning)"
                    : "var(--color-error)"
              }} />
          </div>
          <p className="text-xs text-[var(--color-text-secondary)]">
            {gamification.weekendScore >= 70 ? "Great week!" :
             gamification.weekendScore >= 40 ? "Keep going!" : "Plan something to get started."}
          </p>
        </div>

        {/* Badges */}
        <div className="card p-5 space-y-3 lg:col-span-2">
          <h3 className="section-title">Badges</h3>
          <div className="grid grid-cols-3 gap-3">
            {gamification.badges.map(badge => (
              <div key={badge.id}
                className={cn("p-3 rounded-xl text-center border transition-all",
                  badge.unlocked
                    ? "border-[var(--color-warning)] bg-[var(--color-bg-alt)]"
                    : "border-[var(--color-border)] bg-[var(--color-bg-alt)] opacity-70"
                )}>
                <Trophy aria-hidden="true" className={cn("mx-auto mb-1 h-6 w-6", badge.unlocked ? "text-[var(--color-text-warning)]" : "text-[var(--color-text-muted)]")} />
                <p className={cn("text-xs font-semibold",
                  badge.unlocked ? "text-[var(--color-text-primary)]" : "text-[var(--color-text-muted)]")}>
                  {badge.label}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* This month summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <StatTile icon={Calendar} label="This month"
          value={String(thisMonthActivities.length)}
          sub="activities planned" tone="primary" />
        <StatTile icon={Target} label="Completed"
          value={String(thisMonthActivities.filter(a => a.completed).length)}
          sub="this month" tone="wellness" />
        <StatTile icon={Star} label="Saved events"
          value={String(savedEventIds.length)}
          sub="starred to try" tone="family" />
        <StatTile icon={Zap} label="Weekends logged"
          value={String(history.length)}
          sub="mission history" tone="social" />
      </div>

      {/* Charts */}
      {!isEmpty ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {categoryData.length > 0 && (
            <div className="card p-5 space-y-4">
              <h2 className="section-title">Spending by Category</h2>
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={categoryData} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "var(--color-text-secondary)" }} />
                  <YAxis tick={{ fontSize: 12, fill: "var(--color-text-secondary)" }} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-hover)" }} formatter={(v: number) => [`$${v}`, "Spent"]} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {categoryData.map((entry, i) => (
                      <Cell key={i} fill={categoryColor(entry.name)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}

          {weeklySpend.length > 0 && (
            <div className="card p-5 space-y-4">
              <h2 className="section-title">Weekly Spending</h2>
              <ResponsiveContainer width="100%" height={200}>
                <LineChart data={weeklySpend} margin={{ top: 0, right: 0, bottom: 0, left: -20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" />
                  <XAxis dataKey="week" tick={{ fontSize: 12, fill: "var(--color-text-secondary)" }} />
                  <YAxis tick={{ fontSize: 12, fill: "var(--color-text-secondary)" }} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-hover)" }} formatter={(v: number) => [`$${v}`, "Spent"]} />
                  <Line type="monotone" dataKey="amount" stroke="var(--color-primary)" strokeWidth={2}
                    dot={{ fill: "var(--color-primary)", r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}

          {activityBreakdown.length > 0 && (
            <div className="card p-5 space-y-4">
              <h2 className="section-title">Activities by Category</h2>
              <ResponsiveContainer width="100%" height={240}>
                <PieChart>
                  <Pie data={activityBreakdown} dataKey="value" cx="50%" cy="50%"
                    outerRadius={80} label={({ name, value }) => `${name} (${value})`}
                    labelLine={false}>
                    {activityBreakdown.map((entry, i) => (
                      <Cell key={i} fill={categoryColor(entry.name)} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--color-bg-hover)" }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}

          {history.length > 0 && (
            <div className="card p-5 space-y-3">
              <h2 className="section-title">Mission History</h2>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {history.map(h => (
                  <div key={h.id} className="flex items-center justify-between py-2 px-3 rounded-xl hover:bg-[var(--color-bg-alt)]">
                    <div>
                      <p className="text-sm font-medium text-[var(--color-text-primary)]">{h.weekLabel}</p>
                      <p className="text-xs text-[var(--color-text-secondary)]">{h.activitiesCount} activities</p>
                      {h.archivedActivities?.length ? (
                        <details className="mt-1 text-xs">
                          <summary>Archived activities</summary>
                          <ul className="space-y-1 pt-1">
                            {h.archivedActivities.map(activity => (
                              <li key={activity.id}>{activity.title} · {activity.date} · {activity.startTime}</li>
                            ))}
                          </ul>
                        </details>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-[var(--color-text-primary)]">{formatUsdAmount(h.totalSpent)}</p>
                      <p className={cn("text-xs font-medium",
                        h.totalSpent <= h.savingsGoal ? "text-[var(--color-text-success)]" : "text-[var(--color-text-error)]")}>
                        {h.totalSpent <= h.savingsGoal ? "On budget" : "Over budget"}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="card p-10 text-center">
          <BarChart2 className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
          <h3 className="section-title mb-1">Nothing to show yet</h3>
          <p className="text-sm text-[var(--color-text-secondary)]">
            Add activities, log expenses, and complete your week to see insights here.
          </p>
        </div>
      )}
    </div>
  );
}
