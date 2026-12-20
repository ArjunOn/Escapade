"use client";

import { maxPlannerMessageLength, readSpendingRequest, type SpendingRequest } from "@/lib/ai-planner-input";
import { formatLedgerAmount } from "@/lib/budget-display";
import Link from "next/link";
import { useCurrentPlannerWeek } from "@/lib/planner-week-preference";
import { expensesInRange, formatUsdAmount, summarizeUsdBudget } from "@/lib/usd-budget";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
import { PlannerMemorySettings } from "@/components/features/planner/PlannerMemorySettings";
import { localSlotInstants } from "@/lib/planner-timezone";
import { DEFAULT_ACTIVITY_MINUTES } from "@/lib/planner-schedule";
import { readProfileCoordinates } from "@/lib/catalog-location";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { Sparkles, Send, User, RefreshCw, Calendar, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils";
import { format, subDays } from "date-fns";

type DraftApproval = {
  budgetId: string;
  operationId: string;
  items: { eventId: string; title: string; startsAt: string; endsAt: string; amountMinor: string }[];
};

interface Message {
  role: "user" | "assistant"; content: string; timestamp: Date; approval?: DraftApproval; localModel?: boolean; spending?: SpendingRequest;
}

// The planner proposes the expense and nothing is recorded until the person confirms it.
function ConfirmSpending({ spending }: { spending: SpendingRequest }) {
  const addExpense = useAppStore(state => state.addExpense);
  const [status, setStatus] = useState<"ready" | "added" | "cancelled">("ready");
  if (status !== "ready") return <p role="status" className="mt-3">
    {status === "added" ? <>Added to your budget. <Link href="/budget" className="link">Open Budget</Link></> : "Not added."}
  </p>;
  return <div className="mt-3 flex flex-wrap gap-2">
    <button type="button" className="btn-primary" onClick={() => {
      setStatus("added");
      addExpense({ amount: Number(spending.amountMinor) / 100, category: spending.category, description: spending.description,
        date: format(subDays(new Date(), spending.daysAgo), "yyyy-MM-dd") });
    }}>Add to budget</button>
    <button type="button" className="btn-secondary" onClick={() => setStatus("cancelled")}>Cancel</button>
  </div>;
}

function ApproveItinerary({ draft, subject }: { draft: DraftApproval; subject: string }) {
  const [status, setStatus] = useState<"ready" | "saving" | "saved" | "rejected">("ready");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(() => draft.items.map(item => item.eventId));
  const [attempted, setAttempted] = useState(false);
  const items = draft.items.filter(item => selected.includes(item.eventId));
  const total = items.reduce((sum, item) => sum + BigInt(item.amountMinor), BigInt(0));
  const scheduleTime = new Intl.DateTimeFormat(undefined, {
    month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
  });
  async function approve() {
    if (status !== "ready" || items.length === 0) return;
    setAttempted(true);
    setStatus("saving");
    setError("");
    try {
      const response = await fetch("/api/v1/planner/itineraries", {
        method: "POST", headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject },
        body: JSON.stringify({ ...draft, items }),
      });
      if (!response.ok) {
        const rejected = [400, 401, 403, 404, 409].includes(response.status);
        setError(response.status === 409 || response.status === 404
          ? "This draft is no longer available or its listings, schedule, or budget changed. Generate a new draft."
          : response.status === 401 || response.status === 403
            ? "Your session changed. Sign in again before generating another draft."
            : rejected ? "This draft could not be approved. Generate a new draft."
              : "Could not save the draft. Retry to confirm the same save.");
        setStatus(rejected ? "rejected" : "ready");
        return;
      }
      setStatus("saved");
    } catch {
      setError("Connection interrupted. Retry to confirm the same save.");
      setStatus("ready");
    }
  }

  return <div className="mt-3 space-y-1">
    {status === "saved" ? <p role="status">Saved to your synced planner and budget.</p>
      : status !== "rejected" && <>
        <fieldset disabled={attempted} className="space-y-1">
          <legend className="font-medium">Activities to save</legend>
          {draft.items.map(item => <label key={item.eventId} className="flex items-center gap-2">
            <input type="checkbox" checked={selected.includes(item.eventId)} onChange={event => {
              const checked = event.target.checked;
              setSelected(ids => checked ? [...ids, item.eventId] : ids.filter(id => id !== item.eventId));
            }} />
            <span>
              {item.title} · <LedgerAmount amountMinor={item.amountMinor} currency="USD" />
              <span className="block text-xs text-[var(--color-text-secondary)]">
                <time dateTime={item.startsAt}>{scheduleTime.format(new Date(item.startsAt))}</time>
                {" to "}
                <time dateTime={item.endsAt}>{scheduleTime.format(new Date(item.endsAt))}</time>
              </span>
            </span>
          </label>)}
        </fieldset>
        <p role="status">Selected total <LedgerAmount amountMinor={total.toString()} currency="USD" /></p>
        <p>Approval schedules the selected activities and commits their costs in your budget.</p>
        <button type="button" className="btn-primary" disabled={status === "saving" || items.length === 0} onClick={approve}>
          {status === "saving" ? "Saving…" : "Approve and save itinerary"}
        </button>
      </>}
    {error && <p role="alert" className="text-[var(--color-text-error)]">{error}</p>}
  </div>;
}

// ── Inline markdown: **bold**, *italic*, `code` ──────────────────────────────
function renderInline(text: string): React.ReactNode {
  const parts: React.ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*|`([^`]+)`/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    if (m[1]) parts.push(<strong key={m.index} className="font-semibold">{m[1]}</strong>);
    else if (m[2]) parts.push(<em key={m.index}>{m[2]}</em>);
    else if (m[3]) parts.push(<code key={m.index} className="text-xs bg-[var(--color-bg-hover)] px-1 py-0.5 rounded font-mono">{m[3]}</code>);
    last = re.lastIndex;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts.length === 1 && typeof parts[0] === "string" ? parts[0] : <>{parts}</>;
}

// ── Block markdown renderer ───────────────────────────────────────────────────
function MarkdownContent({ content }: { content: string }) {
  const lines = content.split("\n");
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Headings
    if (line.startsWith("### ")) {
      nodes.push(<p key={i} className="text-sm font-semibold mt-2 mb-0.5">{renderInline(line.slice(4))}</p>);
      i++; continue;
    }
    if (line.startsWith("## ")) {
      nodes.push(<p key={i} className="text-sm font-bold mt-3 mb-1 first:mt-0 border-b border-[var(--color-border)] pb-0.5">{renderInline(line.slice(3))}</p>);
      i++; continue;
    }
    if (line.startsWith("# ")) {
      nodes.push(<p key={i} className="text-base font-bold mt-2 mb-1 first:mt-0">{renderInline(line.slice(2))}</p>);
      i++; continue;
    }

    // Divider
    if (/^[-*_]{3,}$/.test(line.trim())) {
      nodes.push(<hr key={i} className="my-2 border-[var(--color-border)]" />);
      i++; continue;
    }

    // List (bullet or numbered) — collect consecutive items
    if (/^[-*+] /.test(line) || /^\d+\.\s/.test(line)) {
      const ordered = /^\d+\.\s/.test(line);
      const items: string[] = [];
      while (i < lines.length && (/^[-*+] /.test(lines[i]) || /^\d+\.\s/.test(lines[i]))) {
        items.push(lines[i].replace(/^[-*+] /, "").replace(/^\d+\.\s/, ""));
        i++;
      }
      const Tag = ordered ? "ol" : "ul";
      nodes.push(
        <Tag key={i} className={cn("my-1 pl-4 space-y-0.5 text-sm", ordered ? "list-decimal" : "list-disc")}>
          {items.map((it, j) => <li key={j}>{renderInline(it)}</li>)}
        </Tag>
      );
      continue;
    }

    // Blank line → small gap
    if (line.trim() === "") {
      nodes.push(<div key={i} className="h-1" />);
      i++; continue;
    }

    // Regular paragraph
    nodes.push(<p key={i} className="text-sm leading-relaxed">{renderInline(line)}</p>);
    i++;
  }

  return <div className="space-y-0.5">{nodes}</div>;
}

const STARTER_PROMPTS = [
  "Plan my perfect Saturday with $50",
  "What free events are happening this weekend?",
  "I have Sunday afternoon free — what should I do?",
  "Find me outdoor activities under $30",
];

export default function AIPage() {
  const { user, loading } = useAuth();
  const subject = useAppStore(state => state.currentSubject);
  if (loading || (subject !== null && subject !== user?.id)) return <p role="status">Loading AI planner…</p>;
  return <AIChat key={user?.id ?? "guest"} subject={user?.id ?? null} />;
}

function AIChat({ subject }: { subject: string | null }) {
  const signedIn = Boolean(subject);
  const { userProfile, weeklySavingsGoal, expenses, activities } = useAppStore();
  const { toast } = useToast();
  const [messages, setMessages] = useState<Message[]>([{
    role: "assistant",
    content: `Hi ${userProfile?.name?.split(" ")[0] || "there"}! I'm your Escapade AI planner. I can find events, plan your weekend and check your budget. ${signedIn ? "I can also add spending, like \"Add $13 for fuel\"" : "Sign in and I can also add spending to your budget"}. A typed city is not used to locate events.`,
    timestamp: new Date(),
  }]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [useLocalModel, setUseLocalModel] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // shortcut: plans are charged to the active USD synced budget that ends first; add a choice if people keep several at once
  const [syncedBudget, setSyncedBudget] = useState<{ id: string; endsAt: string } | null>(null);
  const budgetId = syncedBudget?.id ?? "";

  useEffect(() => {
    if (!subject) return;
    const controller = new AbortController();
    fetch("/api/v1/budgets/active", { signal: controller.signal, cache: "no-store", headers: { "X-Escapade-Subject": subject } })
      .then(response => response.ok ? response.json() : null)
      .then((result: { budgets: { id: string; currency: string; endsAt: string }[] } | null) => {
        if (!controller.signal.aborted) setSyncedBudget(result?.budgets.find(budget => budget.currency === "USD") ?? null);
      })
      .catch(() => {}); // Without a synced budget, plans are shown without the approve-and-save step.
    return () => controller.abort();
  }, [subject]);

  const currentWeek = useCurrentPlannerWeek();
  const { remaining: budgetRemaining, totalSpentMinor, budgetLimitMinor, remainingMinor } =
    summarizeUsdBudget(weeklySavingsGoal, expensesInRange(expenses, currentWeek));

  const send = async (text: string) => {
    if (!text.trim() || text.length > maxPlannerMessageLength || loading) return;
    const userMsg: Message = { role: "user", content: text, timestamp: new Date() };
    setMessages(m => [...m, userMsg]);
    setInput("");
    setUseLocalModel(false);
    const spending = readSpendingRequest(text);
    if (spending) {
      const amount = formatLedgerAmount(spending.amountMinor, "USD", "en-US");
      setMessages(m => [...m, signedIn ? {
        role: "assistant", timestamp: new Date(), spending,
        content: `Add **${amount}** for **${spending.description}** (${spending.category}) to ${spending.daysAgo ? "yesterday" : "today"}'s spending?`,
      } : { role: "assistant", timestamp: new Date(), content: "Sign in to keep a budget and add spending to it." }]);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
      return;
    }
    setLoading(true);

    try {
      const profileCoordinates = readProfileCoordinates(userProfile);
      const res = await fetch("/api/ai/plan-weekend", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Escapade-Subject": subject ?? "" },
        body: JSON.stringify({
          message: text,
          useLocalModel,
          preferences: userProfile?.preferences || [],
          vibes: userProfile?.vibes || [],
          weeklyBudgetMinor: budgetLimitMinor,
          totalSpentMinor,
          budgetRemainingMinor: remainingMinor,
          budgetId: budgetId || null,
          ...(profileCoordinates ?? {}),
          occupied: activities.flatMap(activity => {
            const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
            const candidates = localSlotInstants(activity.date, activity.startTime, timeZone);
            if (!candidates.length) return [];
            const end = Date.parse(candidates[candidates.length - 1]) +
              (activity.durationMinutes ?? DEFAULT_ACTIVITY_MINUTES) * 60_000;
            return Number.isFinite(new Date(end).getTime()) ? [{
              startsAt: candidates[0], endsAt: new Date(end).toISOString(),
            }] : [];
          }),
          conversationHistory: messages.slice(-6).map(m => ({ role: m.role, content: m.content })),
        }),
      });

      if (res.status === 403) {
        setMessages(m => [...m, { role: "assistant", content: "Your session changed. Reopen the planner before trying again.", timestamp: new Date() }]);
      } else if (res.ok) {
        const data = await res.json();
        const approval = signedIn && data.approvalId && data.approvalBudgetId && data.itinerary?.items?.length
          ? { budgetId: data.approvalBudgetId, operationId: data.approvalId, items: data.itinerary.items }
          : undefined;
        setMessages(m => [...m, { role: "assistant", content: data.plan || data.message || "Sorry, I couldn't generate a plan.", timestamp: new Date(), approval, localModel: data.provider === "ollama" }]);
      } else {
        setMessages(m => [...m, { role: "assistant", content: "Hmm, something went wrong. Try again in a moment.", timestamp: new Date() }]);
      }
    } catch {
      setMessages(m => [...m, { role: "assistant", content: "Connection issue. Make sure the dev server is running and try again.", timestamp: new Date() }]);
      toast("Could not reach AI — check your connection", "error");
    } finally {
      setLoading(false);
      setTimeout(() => endRef.current?.scrollIntoView({ behavior: "smooth" }), 100);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-136px)] max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="page-header">AI Planner</h1>
          <p className="page-subtitle">Uses catalog listings; location is used only when valid coordinates are saved.</p>
        </div>
        {/* Context pills */}
        <div className="hidden md:flex items-center gap-2">
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--color-bg-alt)] text-xs text-[var(--color-text-secondary)]">
            <DollarSign className="w-3 h-3 text-[var(--color-text-success)]" /> {formatUsdAmount(budgetRemaining)} left
          </div>
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--color-bg-alt)] text-xs text-[var(--color-text-secondary)]">
            <Calendar className="w-3 h-3 text-[var(--color-primary)]" /> {activities.length} activities
          </div>
        </div>
      </div>

      {subject && <PlannerMemorySettings subject={subject} />}
      {/* Messages */}
      <div className="flex-1 overflow-y-auto space-y-4 pb-4">
        {messages.map((msg, i) => (
          <div key={i} className={cn("flex gap-3", msg.role === "user" && "flex-row-reverse")}>
            <div className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 mt-1",
              msg.role === "assistant" ? "bg-[var(--color-primary)] text-[var(--color-primary-button-text)]" : "bg-[var(--color-bg-alt)] text-[var(--color-text-secondary)]"
            )}>
              {msg.role === "assistant" ? <Sparkles className="w-4 h-4" /> : <User className="w-4 h-4" />}
            </div>
            <div className={cn(
              "px-4 py-3 rounded-2xl text-sm leading-relaxed",
              msg.role === "assistant"
                ? "max-w-[85%] bg-[var(--color-surface)] border border-[var(--color-border)] text-[var(--color-text-primary)] rounded-tl-sm"
                : "max-w-[75%] bg-[var(--color-primary)] text-[var(--color-primary-button-text)] rounded-tr-sm"
            )}>
              {msg.role === "assistant"
                ? <MarkdownContent content={msg.content} />
                : <p className="whitespace-pre-wrap text-sm">{msg.content}</p>
              }
              {msg.localModel && <p className="mt-2 text-xs text-[var(--color-text-secondary)]">Local model</p>}
              {subject && msg.approval && <ApproveItinerary draft={msg.approval} subject={subject} />}
              {subject && msg.spending && <ConfirmSpending spending={msg.spending} />}
              <p className={cn("text-xs mt-2", msg.role === "assistant" ? "text-[var(--color-text-muted)]" : "opacity-80")}>
                {format(msg.timestamp, "h:mm a")}
              </p>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex gap-3">
            <div className="w-8 h-8 rounded-full bg-[var(--color-primary)] flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[var(--color-primary-button-text)]" />
            </div>
            <div className="bg-[var(--color-surface)] border border-[var(--color-border)] rounded-2xl rounded-tl-sm px-4 py-3">
              <div className="flex gap-1.5 items-center h-5">
                {[0,1,2].map(i => <div key={i} className="w-2 h-2 rounded-full bg-[var(--color-primary)] animate-bounce" style={{ animationDelay: `${i * 0.15}s` }} />)}
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {signedIn && process.env.NEXT_PUBLIC_ESCAPADE_LOCAL_AI_ENABLED === "true" &&
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={useLocalModel} disabled={loading}
            onChange={event => setUseLocalModel(event.target.checked)} />
          Use the server’s local model for this message and recent conversation
        </label>}
      {/* Starter prompts */}
      {messages.length <= 1 && (
        <div className="my-3 flex flex-wrap gap-2">
          {STARTER_PROMPTS.map(p => (
            <button key={p} onClick={() => send(p)}
              className="pill">
              {p}
            </button>
          ))}
        </div>
      )}

      {/* Input */}
      {syncedBudget && <p className="text-xs text-[var(--color-text-muted)]">
        Plans you approve are charged to your synced budget ending {format(new Date(syncedBudget.endsAt), "MMM d")}.
      </p>}
      <div className="flex gap-2 mt-auto pt-3 border-t border-[var(--color-border)]">
        <input
          aria-label="Planner message"
          value={input} onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); }}}
          maxLength={maxPlannerMessageLength}
          placeholder="Ask me to plan your weekend, find events, or check your budget..."
          className="input-field flex-1 rounded-2xl"
          disabled={loading}
        />
        <button
          aria-label="Send planner message"
          onClick={() => send(input)} disabled={loading || !input.trim()}
          className="w-12 h-12 rounded-2xl bg-[var(--color-primary)] text-[var(--color-primary-button-text)] flex items-center justify-center hover:bg-[var(--color-primary-dark)] transition-colors disabled:opacity-50 flex-shrink-0"
        >
          {loading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </div>
    </div>
  );
}
