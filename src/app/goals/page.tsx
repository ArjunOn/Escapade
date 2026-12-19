"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import {
  Target, Plus, Trash2, CheckCircle2, Flag, TrendingUp,
  Calendar, DollarSign, Compass, Heart, Users, X, Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format, parseISO } from "date-fns";
import type { Goal } from "@/lib/types";
import {
  isValidQueuedGoalProgress, markQueuedGoalProgressConflict, pendingQueuedGoalProgress, removeQueuedGoalProgress,
  storeQueuedGoalProgress, submitQueuedGoalProgress,
} from "@/lib/planner-offline";
import type { GoalProgressReplayResult, QueuedGoalProgress } from "@/lib/planner-offline";

// ─── Config ───────────────────────────────────────────────────────────────────

const CATEGORIES = [
  { value: "events",      label: "Events",      icon: Calendar,   color: "#1a73e8" },
  { value: "budget",      label: "Budget",      icon: DollarSign, color: "#34a853" },
  { value: "exploration", label: "Exploration", icon: Compass,    color: "#f57c00" },
  { value: "wellness",    label: "Wellness",    icon: Heart,      color: "#e91e63" },
  { value: "social",      label: "Social",      icon: Users,      color: "#7b1fa2" },
];

const UNITS = ["events", "check-ins", "dollars", "categories", "neighborhoods", "days"];

const SUGGESTED_GOALS = [
  { title: "Attend 4 events this month", type: "short_term" as const, category: "events", targetValue: 4, unit: "events", description: "Explore what your city has to offer" },
  { title: "Save $100 for a weekend plan", type: "short_term" as const, category: "budget", targetValue: 100, unit: "dollars", description: "Log progress toward your savings target" },
  { title: "Try 5 different event categories", type: "long_term" as const, category: "exploration", targetValue: 5, unit: "categories", description: "Broaden your horizons with new experiences" },
  { title: "Check in to 50 events this year", type: "long_term" as const, category: "events", targetValue: 50, unit: "check-ins", description: "Build a rich history of weekend memories" },
] as const;

const CAT_INFO = Object.fromEntries(CATEGORIES.map(c => [c.value, c]));

// ─── Helpers ──────────────────────────────────────────────────────────────────

function progressPct(goal: Goal) {
  return Math.min((goal.currentValue / goal.targetValue) * 100, 100);
}

function GoalCard({ goal, busy, pending, pendingNotice, savedCurrentValue, onDelete, onCheckIn, onRetry, onDiscardDraft }: {
  busy: boolean;
  goal: Goal;
  pending?: QueuedGoalProgress;
  pendingNotice?: string;
  savedCurrentValue?: number;
  onDelete: (id: string) => void;
  onCheckIn: (id: string, delta: number) => void;
  onRetry: (entry: QueuedGoalProgress) => void;
  onDiscardDraft: (entry: QueuedGoalProgress) => void;
}) {
  const cat = CAT_INFO[goal.category ?? ""] ?? { color: "#9aa0a6", icon: Target };
  const CatIcon = cat.icon ?? Target;
  const pct = progressPct(goal);
  const done = goal.status === "completed" || pct >= 100;

  return (
    <section aria-label={goal.title} className={cn("card p-4 space-y-3 transition-all", done && "opacity-80")}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
            style={{ background: cat.color + "18" }}>
            <CatIcon className="w-4 h-4" style={{ color: cat.color }} />
          </div>
          <div className="min-w-0">
            <p className={cn("text-sm font-semibold text-[var(--color-text-primary)] truncate", done && "line-through text-[var(--color-text-muted)]")}>
              {goal.title}
            </p>
            {goal.description && (
              <p className="text-xs text-[var(--color-text-muted)] truncate">{goal.description}</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {done
            ? <CheckCircle2 className="w-4 h-4 text-[var(--color-text-success)]" />
            : (
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
                style={{ background: cat.color + "18", color: cat.color }}>
                {goal.type === "short_term" ? "This month" : "Long-term"}
              </span>
            )
          }
          <button disabled={busy || Boolean(pending)} aria-label={`Delete ${goal.title}`} onClick={() => onDelete(goal.id)}
            className="p-1 rounded-full hover:bg-red-50 hover:text-red-500 text-[var(--color-text-muted)] transition-colors">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {pending && <div className="space-y-1 rounded-lg bg-[var(--color-bg-alt)] p-2 text-xs">
        <p role={pending.conflict ? "alert" : "status"} className="text-[var(--color-text-secondary)]">
          {pendingNotice ?? pending.conflict ?? "Progress is saved on this device and waiting to sync."}
        </p>
        {pending.conflict && <>
          {savedCurrentValue !== undefined && <p className="text-[var(--color-text-muted)]">
            Current saved progress: {savedCurrentValue.toFixed(0)} / {goal.targetValue} {goal.unit}
          </p>}
          <button type="button" disabled={busy} onClick={() => onDiscardDraft(pending)}
            className="underline text-[var(--color-primary)]">Discard device draft and use saved progress</button>
        </>}
        {!pending.conflict && <button type="button" disabled={busy} onClick={() => onRetry(pending)}
          className="underline text-[var(--color-primary)]">Retry goal progress sync</button>}
      </div>}

      {/* Progress bar */}
      <div>
        <div className="flex justify-between text-xs mb-1.5">
          <span className="text-[var(--color-text-secondary)]">
            {goal.currentValue.toFixed(0)} / {goal.targetValue} {goal.unit}
          </span>
          <span className="font-semibold" style={{ color: done ? "var(--color-success)" : cat.color }}>
            {pct.toFixed(0)}%
          </span>
        </div>
        <div className="h-2 bg-[var(--color-bg-alt)] rounded-full overflow-hidden">
          <div className="h-full rounded-full transition-all duration-700"
            style={{ width: `${pct}%`, background: done ? "var(--color-success)" : cat.color }} />
        </div>
      </div>

      <div className="flex items-center justify-between">
        {goal.deadline && (
          <span className="text-xs text-[var(--color-text-muted)] flex items-center gap-1">
            <Flag className="w-3 h-3" />
            {format(parseISO(goal.deadline), "MMM d, yyyy")}
          </span>
        )}
        {goal.syncedCompletion && <span className="text-xs">Counts synced completions</span>}
        {!done && !goal.syncedCompletion && (
          <div className="flex items-center gap-1 ml-auto">
            <button disabled={busy || Boolean(pending)} aria-label={`Decrease progress for ${goal.title}`} onClick={() => onCheckIn(goal.id, -1)}
              className="px-2 py-1 text-xs rounded-lg border border-[var(--color-border)] hover:bg-[var(--color-bg-alt)] text-[var(--color-text-secondary)]">
              −1
            </button>
            <button disabled={busy || Boolean(pending)} aria-label={`Increase progress for ${goal.title}`} onClick={() => onCheckIn(goal.id, 1)}
              className="px-2 py-1 text-xs rounded-lg font-medium text-white transition-colors"
              style={{ background: cat.color }}>
              +1 {goal.unit.split("-")[0]}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Add Goal Modal ───────────────────────────────────────────────────────────

type GoalTemplate = typeof SUGGESTED_GOALS[number];

function AddGoalModal({ template, onClose, onAdd }: {
  template?: GoalTemplate;
  onClose: () => void;
  onAdd: (data: Omit<Goal, "id" | "currentValue" | "status" | "createdAt">) => Promise<void>;
}) {
  const [title, setTitle] = useState<string>(template?.title ?? "");
  const [type, setType] = useState<"short_term" | "long_term">(template?.type ?? "short_term");
  const [category, setCategory] = useState<Goal['category']>(template?.category ?? "events");
  const [targetValue, setTargetValue] = useState<number>(template?.targetValue ?? 4);
  const [unit, setUnit] = useState<string>(template?.unit ?? "events");
  const [syncedCompletion, setSyncedCompletion] = useState(false);
  const [deadline, setDeadline] = useState("");
  const [description, setDescription] = useState<string>(template?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const submit = async () => {
    if (!title.trim()) return;
    setSaving(true);
    setSaveError("");
    try {
      await onAdd({ title, type, category, targetValue, unit, syncedCompletion: unit === "check-ins" && syncedCompletion, deadline: deadline || undefined, description: description || undefined });
      onClose();
    } catch {
      setSaveError("Could not create the goal. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-[var(--color-surface)] rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[var(--color-text-primary)]">New Goal</h2>
          <button type="button" aria-label="Close new goal dialog" onClick={onClose} className="p-1.5 rounded-full hover:bg-[var(--color-bg-alt)]">
            <X className="w-4 h-4 text-[var(--color-text-muted)]" />
          </button>
        </div>

        {/* Title */}
        <div>
          <label htmlFor="new-goal-title" className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">Goal title</label>
          <input id="new-goal-title" value={title} onChange={e => setTitle(e.target.value)}
            placeholder="e.g. Attend 4 events this month"
            className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
        </div>

        {/* Type */}
        <div>
          <p className="text-xs font-medium text-[var(--color-text-secondary)] mb-1.5">Timeframe</p>
          <div role="group" aria-label="Goal timeframe" className="flex gap-2">
            {(["short_term", "long_term"] as const).map(t => (
              <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}
                className={cn("flex-1 py-2 rounded-xl text-sm font-medium border transition-colors",
                  type === t
                    ? "bg-[var(--color-primary)] text-white border-[var(--color-primary)]"
                    : "border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)]"
                )}>
                {t === "short_term" ? "Short-term (weeks)" : "Long-term (months+)"}
              </button>
            ))}
          </div>
        </div>

        {/* Category */}
        <div>
          <p className="text-xs font-medium text-[var(--color-text-secondary)] mb-1.5">Category</p>
          <div role="group" aria-label="Goal category" className="grid grid-cols-5 gap-1.5">
            {CATEGORIES.map(cat => {
              const CatIcon = cat.icon;
              return (
                <button key={cat.value} type="button" aria-pressed={category === cat.value} onClick={() => setCategory(cat.value as Goal['category'])}
                  className={cn("flex flex-col items-center gap-1 p-2 rounded-xl border text-xs transition-colors",
                    category === cat.value
                      ? "border-transparent text-white"
                      : "border-[var(--color-border)] text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)]"
                  )}
                  style={category === cat.value ? { background: cat.color } : {}}>
                  <CatIcon className="w-4 h-4" />
                  <span>{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Target */}
        <div className="flex gap-2">
          <div className="flex-1">
            <label htmlFor="new-goal-target" className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">Target</label>
            <input id="new-goal-target" type="number" value={targetValue} min={1}
              onChange={e => setTargetValue(Number(e.target.value))}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
          </div>
          <div className="flex-1">
            <label htmlFor="new-goal-unit" className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">Unit</label>
            <select id="new-goal-unit" value={unit} onChange={e => setUnit(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]">
              {UNITS.map(u => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
        </div>

        {unit === "check-ins" && <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={syncedCompletion} onChange={event => setSyncedCompletion(event.target.checked)} />
          Count synced planner completions automatically
        </label>}

        {/* Deadline */}
        <div>
          <label htmlFor="new-goal-deadline" className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">Deadline (optional)</label>
          <input id="new-goal-deadline" type="date" value={deadline} onChange={e => setDeadline(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
        </div>

        {/* Description */}
        <div>
          <label htmlFor="new-goal-note" className="text-xs font-medium text-[var(--color-text-secondary)] mb-1 block">Note (optional)</label>
          <input id="new-goal-note" value={description} onChange={e => setDescription(e.target.value)}
            placeholder="Why does this goal matter?"
            className="w-full px-3 py-2 text-sm rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]" />
        </div>

        {saveError && <p role="alert" className="text-sm text-[var(--color-text-error)]">{saveError}</p>}
        <div className="flex gap-2 pt-1">
          <button onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--color-border)] text-sm text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)] transition-colors">
            Cancel
          </button>
          <button onClick={submit} disabled={!title.trim() || saving}
            className="flex-1 py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-sm font-medium hover:bg-[var(--color-primary-dark)] transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
            {saving && <Loader2 className="w-4 h-4 animate-spin" />}
            Create Goal
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Main Goals Page ──────────────────────────────────────────────────────────

export default function GoalsPage() {
  const { user } = useAuth();
  return <AccountGoals key={user?.id ?? "guest"} subject={user?.id ?? null} />;
}

function AccountGoals({ subject }: { subject: string | null }) {
  const signedIn = Boolean(subject);
  const { activities } = useAppStore();
  const [goals, setGoals] = useState<Goal[]>([]);
  const [queuedProgress, setQueuedProgress] = useState<QueuedGoalProgress[]>([]);
  const [queueNotices, setQueueNotices] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [goalDraft, setGoalDraft] = useState<GoalTemplate | null>();
  const [mutationError, setMutationError] = useState("");
  const [busy, setBusy] = useState(false);
  const mutating = useRef(false);
  const activeSubject = useRef(subject);
  const inFlight = useRef(new Set<string>());
  activeSubject.current = subject;

  const fetchGoals = useCallback(async (signal?: AbortSignal) => {
    if (!subject) return false;
    try {
      const res = await fetch("/api/goals", { signal, cache: "no-store", headers: { "X-Escapade-Subject": subject } });
      if (!res.ok) return false;
      const data = await res.json();
      if (activeSubject.current !== subject || signal?.aborted) return false;
      setGoals(data.goals || []);
      return true;
    } catch { return false; }
    finally { setLoading(false); }
  }, [subject]);

  const refreshQueue = useCallback(async (owner: string) => {
    const entries = await pendingQueuedGoalProgress(owner);
    if (activeSubject.current === owner) setQueuedProgress(entries);
    return entries;
  }, []);

  const replayEntry = useCallback(async (entry: QueuedGoalProgress, signal?: AbortSignal) => {
    const key = `${entry.subject}:${entry.operationId}`;
    if (inFlight.current.has(key)) return;
    inFlight.current.add(key);
    if (activeSubject.current === entry.subject) setBusy(true);
    try {
      const result: GoalProgressReplayResult = await submitQueuedGoalProgress(entry, signal);
      if (signal?.aborted || activeSubject.current !== entry.subject) return;
      const current = await pendingQueuedGoalProgress(entry.subject);
      if (signal?.aborted || activeSubject.current !== entry.subject ||
          !current.some(item => item.operationId === entry.operationId)) return;
      if (result === "pending") {
        setQueuedProgress(current);
        setQueueNotices(previous => ({ ...previous, [entry.operationId]: "Progress is saved on this device and waiting to sync." }));
        return;
      }
      if (result === "session_changed") {
        setQueuedProgress(current);
        setQueueNotices(previous => ({ ...previous, [entry.operationId]: "Your session changed. This draft remains with its original account." }));
        return;
      }
      if (result === "rejected") {
        await markQueuedGoalProgressConflict(entry, "The server rejected this update. Review the saved goal before discarding this device draft.");
        setQueueNotices(previous => { const next = { ...previous }; delete next[entry.operationId]; return next; });
        await refreshQueue(entry.subject);
        return;
      }
      if (result.status === "saved") {
        await removeQueuedGoalProgress(entry);
        setQueueNotices(previous => { const next = { ...previous }; delete next[entry.operationId]; return next; });
        setGoals(previous => previous.map(goal => goal.id === entry.goalId
          ? { ...goal, currentValue: result.state.currentValue, status: result.state.status } : goal));
        await refreshQueue(entry.subject);
        await fetchGoals(signal);
        return;
      }
      await markQueuedGoalProgressConflict(entry, result.message);
      setQueueNotices(previous => { const next = { ...previous }; delete next[entry.operationId]; return next; });
      await refreshQueue(entry.subject);
      await fetchGoals(signal);
    } catch {
      if (!signal?.aborted && activeSubject.current === entry.subject) {
        const current = await pendingQueuedGoalProgress(entry.subject).catch(() => []);
        setQueuedProgress(current);
        setQueueNotices(previous => ({ ...previous, [entry.operationId]: "Progress is saved on this device and waiting to sync." }));
      }
    } finally {
      inFlight.current.delete(key);
      if (activeSubject.current === entry.subject) setBusy(false);
    }
  }, [fetchGoals, refreshQueue]);

  const retryPending = useCallback(async (signal?: AbortSignal) => {
    if (!subject) return;
    const entries = await pendingQueuedGoalProgress(subject).catch(() => []);
    if (signal?.aborted || activeSubject.current !== subject) return;
    setQueuedProgress(entries);
    for (const entry of entries) {
      if (signal?.aborted || entry.conflict) continue;
      if (typeof navigator !== "undefined" && !navigator.onLine && isValidQueuedGoalProgress(entry)) continue;
      await replayEntry(entry, signal);
    }
  }, [replayEntry, subject]);

  useEffect(() => {
    const controller = new AbortController();
    setGoals([]);
    setQueuedProgress([]);
    setQueueNotices({});
    setMutationError("");
    setLoading(Boolean(subject));
    if (subject) {
      void (async () => {
        const entries = await pendingQueuedGoalProgress(subject).catch(() => []);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        setQueuedProgress(entries);
        for (const entry of entries) {
          if (entry.conflict) continue;
          setQueueNotices(previous => ({ ...previous, [entry.operationId]: "Progress is saved on this device and waiting to sync." }));
        }
        await fetchGoals(controller.signal);
        if (controller.signal.aborted || activeSubject.current !== subject) return;
        await retryPending(controller.signal);
      })();
    }
    const onOnline = () => { void retryPending(controller.signal); };
    window.addEventListener("online", onOnline);
    return () => {
      controller.abort();
      window.removeEventListener("online", onOnline);
    };
  }, [fetchGoals, retryPending, subject]);

  const visibleGoals = goals.map(goal => {
    const pending = queuedProgress.find(entry => entry.goalId === goal.id);
    return pending && isValidQueuedGoalProgress(pending)
      ? { ...goal, currentValue: pending.currentValue, status: pending.status } : goal;
  });
  const completed = visibleGoals.filter(goal => goal.status === "completed" || progressPct(goal) >= 100);
  const active = visibleGoals.filter(goal => goal.status === "active" && progressPct(goal) < 100);
  const shortTerm = active.filter(goal => goal.type === "short_term");
  const longTerm = active.filter(goal => goal.type === "long_term");

  const handleAdd = async (data: Omit<Goal, "id" | "currentValue" | "status" | "createdAt">) => {
    const res = await fetch("/api/goals", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    if (!res.ok) throw new Error("Goal creation failed");
    await fetchGoals();
  };

  async function mutateGoal(id: string, delta?: number) {
    const goal = goals.find(entry => entry.id === id);
    if (!goal || mutating.current) return;
    const deleting = delta === undefined;
    if (!deleting && queuedProgress.some(entry => entry.goalId === id)) return;
    const currentValue = Math.max(0, Math.min(goal.currentValue + (delta ?? 0), goal.targetValue));
    mutating.current = true;
    setBusy(true);
    setMutationError("");
    try {
      if (!deleting && subject) {
        const entry: QueuedGoalProgress = {
          kind: "goal-progress", version: 1, subject, operationId: `goal-progress:${crypto.randomUUID()}`,
          goalId: goal.id, expectedCurrentValue: goal.currentValue, currentValue,
          status: currentValue >= goal.targetValue ? "completed" : "active",
        };
        const stored = await storeQueuedGoalProgress(entry);
        if (!stored) {
          await refreshQueue(subject);
          setMutationError("A progress update for this goal is already waiting on this device. Review it before trying again.");
          return;
        }
        setQueuedProgress(previous => [...previous, entry]);
        setQueueNotices(previous => ({ ...previous, [entry.operationId]: "Progress is saved on this device and waiting to sync." }));
        if (navigator.onLine) await replayEntry(entry);
        return;
      }
      const response = await fetch(`/api/goals/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (response.ok || response.status === 404) {
        setGoals(previous => previous.filter(entry => entry.id !== id));
        return;
      }
      throw new Error("Goal deletion failed");
    } catch {
      setMutationError(deleting ? "Could not delete the goal. Try again." : "Could not save goal progress on this device. No server update was sent.");
    } finally {
      mutating.current = false;
      setBusy(false);
    }
  }

  async function discardGoalDraft(entry: QueuedGoalProgress) {
    if (activeSubject.current !== entry.subject || !entry.conflict) return;
    try {
      await removeQueuedGoalProgress(entry);
      setQueueNotices(previous => { const next = { ...previous }; delete next[entry.operationId]; return next; });
      await refreshQueue(entry.subject);
      await fetchGoals();
    } catch {
      setMutationError("Could not remove the device draft. It remains saved on this device.");
    }
  }

  const renderGoalCard = (goal: Goal) => {
    const pending = queuedProgress.find(entry => entry.goalId === goal.id);
    const savedGoal = goals.find(entry => entry.id === goal.id);
    return <GoalCard key={goal.id} goal={goal} busy={busy} pending={pending}
      pendingNotice={pending && queueNotices[pending.operationId]}
      savedCurrentValue={savedGoal?.currentValue}
      onDelete={id => { void mutateGoal(id); }}
      onCheckIn={(id, delta) => { void mutateGoal(id, delta); }}
      onRetry={entry => { void replayEntry(entry); }}
      onDiscardDraft={entry => { void discardGoalDraft(entry); }} />;
  };

  if (!signedIn) {
    return (
      <div className="flex flex-col items-center justify-center h-64 gap-3">
        <Target className="w-10 h-10 text-[var(--color-text-muted)]" />
        <p className="text-[var(--color-text-secondary)]">Sign in to set and track your goals</p>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-header flex items-center gap-2">
            <Target className="w-6 h-6 text-[var(--color-primary)]" /> Goals
          </h1>
          <p className="page-subtitle">Track short-term wins and long-term ambitions</p>
        </div>
        <button onClick={() => setGoalDraft(null)}
          className="flex items-center gap-1.5 btn-primary text-sm rounded-full px-4 py-2">
          <Plus className="w-4 h-4" /> Add Goal
        </button>
      </div>

      {mutationError && <p role="alert" className="text-sm text-[var(--color-text-error)]">{mutationError}</p>}

      {!loading && queuedProgress.filter(entry => !goals.some(goal => goal.id === entry.goalId)).map(entry => (
        <section key={entry.operationId} aria-label="Unavailable goal progress draft" className="card space-y-2 p-4">
          <p className="text-sm font-medium">A saved progress draft belongs to a goal that is not available.</p>
          <p role={entry.conflict ? "alert" : "status"} className="text-xs text-[var(--color-text-secondary)]">
            {queueNotices[entry.operationId] ?? entry.conflict ?? "Waiting to check this draft with the server."}
          </p>
          {!entry.conflict && <button type="button" disabled={busy} onClick={() => { void replayEntry(entry); }}
            className="underline text-sm text-[var(--color-primary)]">Retry goal progress sync</button>}
          {entry.conflict && <button type="button" disabled={busy} onClick={() => { void discardGoalDraft(entry); }}
            className="underline text-sm text-[var(--color-primary)]">Discard device draft</button>}
        </section>
      ))}

      {/* Stats strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="card p-3 text-center">
          <p className="text-xl font-semibold text-[var(--color-primary)]">{shortTerm.length + longTerm.length}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">Active goals</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-xl font-semibold text-[var(--color-text-success)]">{completed.length}</p>
          <p className="text-xs text-[var(--color-text-secondary)]">Completed</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-xl font-semibold text-[var(--color-text-primary)]">
            {activities.filter(a => a.completed).length}
          </p>
          <p className="text-xs text-[var(--color-text-secondary)]">Check-ins</p>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--color-primary)]" />
        </div>
      ) : (
        <>
          {/* Short-term goals */}
          {shortTerm.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--color-text-secondary)] flex items-center gap-2">
                <TrendingUp className="w-4 h-4" /> Short-Term Goals
              </h2>
              {shortTerm.map(renderGoalCard)}
            </section>
          )}

          {/* Long-term goals */}
          {longTerm.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--color-text-secondary)] flex items-center gap-2">
                <Flag className="w-4 h-4" /> Long-Term Goals
              </h2>
              {longTerm.map(renderGoalCard)}
            </section>
          )}

          {/* Completed */}
          {completed.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-[var(--color-text-success)] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> Completed 🎉
              </h2>
              {completed.map(renderGoalCard)}
            </section>
          )}

          {/* Empty state + suggestions */}
          {shortTerm.length === 0 && longTerm.length === 0 && (
            <div className="space-y-4">
              <div className="card p-8 text-center">
                <Target className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
                <p className="text-sm font-medium text-[var(--color-text-primary)] mb-1">No active goals yet</p>
                <p className="text-sm text-[var(--color-text-secondary)] mb-4">Set a goal and track your progress automatically as you check in to events.</p>
                <button onClick={() => setGoalDraft(null)} className="btn-primary rounded-full px-5 py-2 text-sm">
                  Create your first goal
                </button>
              </div>

              {/* Suggested goals */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--color-text-secondary)]">Quick start — tap to add:</p>
                {SUGGESTED_GOALS.map(tpl => {
                  const cat = CAT_INFO[tpl.category];
                  const CatIcon = cat?.icon ?? Target;
                  return (
                    <button key={tpl.title} onClick={() => setGoalDraft(tpl)}
                      className="w-full card p-3.5 text-left hover:shadow-md transition-all group flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: cat?.color + "18" }}>
                        <CatIcon className="w-4 h-4" style={{ color: cat?.color }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-[var(--color-text-primary)]">{tpl.title}</p>
                        <p className="text-xs text-[var(--color-text-muted)]">{tpl.description}</p>
                      </div>
                      <Plus className="w-4 h-4 text-[var(--color-text-muted)] group-hover:text-[var(--color-primary)] transition-colors" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}

      {goalDraft !== undefined && (
        <AddGoalModal template={goalDraft ?? undefined} onClose={() => setGoalDraft(undefined)} onAdd={handleAdd} />
      )}
    </div>
  );
}
