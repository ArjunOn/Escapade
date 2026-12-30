"use client";

import { maxPlannerMessageLength, PLANNER_PROMPT_KEY } from "@/lib/ai-planner-input";
import { readPlannerCommand, type PlannerCommand } from "@/lib/planner-commands";
import { PlaceResults } from "@/components/features/discovery/NearbyPlaces";
import { findPlacesNearby, placesEnabled, type NearbyPlace } from "@/lib/nearby-places";
import { saveTheme } from "@/components/ui/DarkModeToggle";
import type { Place } from "@/lib/place-search";
import { useRouter } from "next/navigation";
import { formatLedgerAmount } from "@/lib/budget-display";
import Link from "next/link";
import { useCurrentPlannerWeek } from "@/lib/planner-week-preference";
import { expensesInRange, formatUsdAmount, summarizeUsdBudget } from "@/lib/usd-budget";
import { LedgerAmount } from "@/components/features/budget/LedgerAmount";
import { PlannerMemorySettings } from "@/components/features/planner/PlannerMemorySettings";
import { localSlotInstants } from "@/lib/planner-timezone";
import { DEFAULT_ACTIVITY_MINUTES } from "@/lib/planner-schedule";
import { DEFAULT_CATALOG_CENTER, readProfileCoordinates } from "@/lib/catalog-location";
import { useEffect, useState, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { useToast } from "@/components/ui/Toast";
import { Sparkles, Send, User, RefreshCw, Calendar, DollarSign } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, format, parseISO, subDays } from "date-fns";

type DraftApproval = {
  budgetId: string;
  operationId: string;
  items: { eventId: string; title: string; startsAt: string; endsAt: string; amountMinor: string }[];
};

interface Message {
  role: "user" | "assistant"; content: string; timestamp: Date; approval?: DraftApproval; localModel?: boolean; done?: Done;
}

// What a command changed, with a way to take it back.
type Done = { text: string; undo?: () => unknown; link?: { href: string; label: string }; places?: NearbyPlace[] };

function ActionResult({ done }: { done: Done }) {
  const [undone, setUndone] = useState(false);
  return <div className="mt-3 flex flex-wrap items-center gap-2">
    {undone ? <p role="status">Undone.</p> : done.undo &&
      <button type="button" className="btn-secondary" onClick={() => { setUndone(true); void done.undo?.(); }}>Undo</button>}
    {done.link && <Link href={done.link.href} className="link text-sm">{done.link.label}</Link>}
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

const HELP = `I can answer questions and make changes for you. Try:

- **Set my budget to 400**
- **Add $13 for fuel** or **Remove the last expense**
- **Add hiking Saturday at 10am for 3 hours**
- **Create a goal to attend 4 concerts**
- **Add to my journal: great day at the market**
- **Change my city to Chicago** or **Change my name to Sam**
- **Switch to dark mode** or **Open my budget**
${placesEnabled ? "- **Find sushi near me** or **Where can I get brunch in Ann Arbor?**\n" : ""}- **Plan my Saturday with $50** or **What free events are on this weekend?**`;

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

  const router = useRouter();
  async function perform(command: PlannerCommand): Promise<Done> {
    const store = useAppStore.getState();
    const money = (minor: string) => formatLedgerAmount(minor, "USD", "en-US");
    const left = () => {
      const state = useAppStore.getState();
      const { remaining } = summarizeUsdBudget(state.weeklySavingsGoal, expensesInRange(state.expenses, currentWeek));
      return state.weeklySavingsGoal > 0 ? ` You have ${formatUsdAmount(remaining)} left this week.` : "";
    };
    const budget = { href: "/budget", label: "Open Budget" };
    switch (command.kind) {
      case "help": return { text: HELP };
      case "open":
        router.push(command.path);
        return { text: `Opening ${command.label}.` };
      case "theme": {
        const before = localStorage.getItem("escapade-theme");
        saveTheme(command.dark ? "dark" : "light");
        return { text: `${command.dark ? "Dark" : "Light"} mode is on.`, undo: () => saveTheme(before === "dark" || before === "light" ? before : null) };
      }
      case "budget": {
        const before = store.weeklySavingsGoal;
        store.setWeeklySavingsGoal(Number(command.amountMinor) / 100);
        return { text: `Budget is set to **${money(command.amountMinor)}** a week.${left()}`, link: budget,
          undo: () => useAppStore.getState().setWeeklySavingsGoal(before) };
      }
      case "spend": {
        const id = store.addExpense({ amount: Number(command.amountMinor) / 100, category: command.category, description: command.description,
          date: format(subDays(new Date(), command.daysAgo), "yyyy-MM-dd") });
        return { text: `Added **${money(command.amountMinor)}** for **${command.description}** (${command.category}) to ${command.daysAgo ? "yesterday" : "today"}'s spending.${left()}`,
          link: budget, undo: () => id && useAppStore.getState().removeExpense(id) };
      }
      case "unspend": {
        const match = command.match;
        const expense = [...store.expenses].reverse().find(entry => !match ||
          entry.description?.toLowerCase().includes(match) || entry.category.toLowerCase() === match);
        if (!expense) return { text: match ? `I couldn't find an expense for "${match}".` : "You have no expenses to remove." };
        store.removeExpense(expense.id);
        const rest = { amount: expense.amount, category: expense.category, date: expense.date, description: expense.description };
        return { text: `Removed **${formatUsdAmount(expense.amount)}** for **${expense.description || expense.category}**.${left()}`, link: budget,
          undo: () => useAppStore.getState().addExpense(rest) };
      }
      case "activity": {
        const id = crypto.randomUUID();
        const date = format(addDays(new Date(), command.daysAhead), "yyyy-MM-dd");
        const cost = Number(command.costMinor) / 100;
        const problem = store.addActivity({ id, title: command.title, category: command.category, startTime: command.startTime,
          durationMinutes: command.durationMinutes, date, cost, completed: false }, cost > 0 ? command.title : undefined);
        if (problem) return { text: `I couldn't add ${command.title}: ${problem}` };
        const when = format(parseISO(`${date}T${command.startTime}`), "EEE, MMM d 'at' h:mm a");
        const hours = command.durationMinutes % 60 ? `${command.durationMinutes} minutes` : `${command.durationMinutes / 60} hour${command.durationMinutes === 60 ? "" : "s"}`;
        return { text: `Added **${command.title}** to My Week on ${when} (${hours}${cost > 0 ? `, ${money(command.costMinor)}` : ""}).`,
          link: { href: "/planner", label: "Open My Week" }, undo: () => {
            const state = useAppStore.getState();
            const expenseId = state.activities.find(activity => activity.id === id)?.expenseId;
            state.removeActivity(id);
            if (expenseId) state.removeExpense(expenseId);
          } };
      }
      case "goal": {
        const response = await fetch("/api/goals", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: command.title, unit: command.unit, targetValue: command.targetValue, type: command.longTerm ? "long_term" : "short_term" }) });
        const goalId: string | undefined = response.ok ? (await response.json()).goal?.id : undefined;
        if (!goalId) return { text: "I couldn't create that goal. Nothing was changed. Try again in a moment." };
        return { text: `Created the goal **${command.title}** (0 of ${command.targetValue} ${command.unit}).`,
          link: { href: "/goals", label: "Open Goals" },
          undo: () => fetch("/api/goals/" + encodeURIComponent(goalId), { method: "DELETE", headers: { "X-Escapade-Subject": subject ?? "" } }) };
      }
      case "journal":
        store.addJournalEntry({ id: crypto.randomUUID(), date: new Date().toISOString(), text: command.text, mood: command.mood, tags: [] });
        return { text: `Added to your journal (${command.mood.toLowerCase()} mood): "${command.text}"`, link: { href: "/journal", label: "Open Journal" } };
      case "name": {
        const before = store.userProfile?.name ?? "";
        store.updateUserProfile({ name: command.name });
        return { text: `Your name is now **${command.name}**.`, undo: () => useAppStore.getState().updateUserProfile({ name: before }) };
      }
      case "city": {
        const response = await fetch("/api/locations?" + new URLSearchParams({ q: command.text }));
        if (!response.ok) return { text: "City search is unavailable right now. Nothing was changed." };
        const [place]: Place[] = (await response.json()).places;
        if (!place) return { text: `I couldn't find a city called "${command.text}". Try the city and state, like "Chicago, IL".` };
        const { location, lat, lng } = store.userProfile ?? {};
        store.updateUserProfile({ location: place.label, lat: place.lat, lng: place.lng });
        return { text: `Your city is now **${place.label}**. Discover and your dashboard will show events near it.`,
          link: { href: "/discover", label: "Open Discover" },
          undo: () => useAppStore.getState().updateUserProfile({ location: location ?? "", lat, lng }) };
      }
      case "places": {
        const coordinates = readProfileCoordinates(store.userProfile);
        const places = await findPlacesNearby({ query: command.query, ...(coordinates ?? DEFAULT_CATALOG_CENTER), atVenue: false });
        if (typeof places === "string") return { text: places };
        const where = coordinates ? store.userProfile?.location || "you" : "Detroit. Tell me your city, like \"Change my city to Chicago\", for closer results";
        return places.length ? { text: `Here's what I found for **${command.query}**, searching around ${where}.`, places: places.slice(0, 6) }
          : { text: `I found nothing for **${command.query}** around ${where}.` };
      }
    }
  }

  const handedOff = useRef(false);
  useEffect(() => {
    const text = sessionStorage.getItem(PLANNER_PROMPT_KEY);
    if (handedOff.current || !text) return;
    handedOff.current = true;
    sessionStorage.removeItem(PLANNER_PROMPT_KEY);
    void send(text.slice(0, maxPlannerMessageLength));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Scrolls only the conversation, to the start of the newest message, so a long answer is read from its top.
  const showLatest = () => setTimeout(() => {
    const latest = endRef.current?.previousElementSibling;
    if (latest instanceof HTMLElement) latest.parentElement?.scrollTo({ top: latest.offsetTop - latest.parentElement.offsetTop, behavior: "smooth" });
  }, 100);

  const send = async (text: string) => {
    if (!text.trim() || text.length > maxPlannerMessageLength || loading) return;
    const userMsg: Message = { role: "user", content: text, timestamp: new Date() };
    setMessages(m => [...m, userMsg]);
    setInput("");
    setUseLocalModel(false);
    const read = readPlannerCommand(text);
    const command = read?.kind === "places" && !placesEnabled ? null : read;
    setLoading(true);
    if (command) {
      // Commands run in the browser against this account's own data and never reach the planner service.
      const done = signedIn || ["help", "open", "theme"].includes(command.kind)
        ? await perform(command).catch((): Done => ({ text: "That didn't work. Nothing was changed. Try again in a moment." }))
        : { text: command.kind === "places" ? "Sign in first, and I can look up places for you." : "Sign in first, and I can make that change for you." };
      setMessages(m => [...m, { role: "assistant", content: done.text, timestamp: new Date(), done }]);
      setLoading(false);
      showLatest();
      return;
    }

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
      showLatest();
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
              {msg.done?.places && <div className="mt-3"><PlaceResults places={msg.done.places} /></div>}
              {msg.done && <ActionResult done={msg.done} />}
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
