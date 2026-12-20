"use client";

import { useState, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { JournalEntry } from "@/lib/types";
import {
  BookOpen, Plus, Smile, Meh, Frown, Zap, Heart,
  Calendar, Tag, X
} from "lucide-react";
import { format, parseISO } from "date-fns";

const MOODS: { value: JournalEntry["mood"]; icon: React.ElementType; color: string; label: string }[] = [
  { value: "Happy",   icon: Smile,  color: "var(--color-wellness)", label: "Happy"   },
  { value: "Excited", icon: Zap,    color: "var(--color-family)", label: "Excited" },
  { value: "Neutral", icon: Meh,    color: "var(--color-tech)", label: "Neutral" },
  { value: "Tired",   icon: Heart,  color: "var(--color-social)", label: "Tired"   },
  { value: "Sad",     icon: Frown,  color: "var(--color-food)", label: "Sad"     },
];

function MoodPill({ mood }: { mood: JournalEntry["mood"] }) {
  const m = MOODS.find(x => x.value === mood);
  if (!m) return null;
  return (
    <span className="chip tone"
      style={{ "--tone": m.color } as React.CSSProperties}>
      <m.icon className="w-3 h-3" />
      {m.label}
    </span>
  );
}

export default function JournalPage() {
  const { user, loading } = useAuth();
  const subject = useAppStore(state => state.currentSubject);
  if (loading || (user && user.id !== subject)) return <p role="status">Loading journal…</p>;
  if (!user) return <p>Sign in to use your journal.</p>;
  return <AccountJournal key={user.id} />;
}

function AccountJournal() {
  const { journalEntries, addJournalEntry } = useAppStore();
  const [showForm, setShowForm] = useState(false);
  const [mood, setMood] = useState<JournalEntry["mood"]>("Neutral");
  const [text, setText] = useState("");
  const [tagInput, setTagInput] = useState("");
  const [tags, setTags] = useState<string[]>([]);

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t)) setTags(p => [...p, t]);
    setTagInput("");
  };

  const submit = () => {
    if (!text.trim()) return;
    addJournalEntry({
      id: crypto.randomUUID(),
      date: new Date().toISOString(),
      text: text.trim(),
      mood,
      tags,
    });
    setText(""); setTags([]); setTagInput("");
    setShowForm(false);
  };

  const byMonth = useMemo(() => {
    const map: Record<string, JournalEntry[]> = {};
    for (const e of [...journalEntries].reverse()) {
      const key = format(parseISO(e.date), "MMMM yyyy");
      if (!map[key]) map[key] = [];
      map[key].push(e);
    }
    return map;
  }, [journalEntries]);

  return (
    <div className="space-y-5 max-w-3xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-header">Journal</h1>
          <p className="page-subtitle">Capture moments, moods, and memories</p>
        </div>
        <button onClick={() => setShowForm(true)}
          className="btn-primary shrink-0 whitespace-nowrap">
          <Plus className="w-4 h-4" /> New Entry
        </button>
      </div>

      {/* Empty state */}
      {journalEntries.length === 0 && !showForm && (
        <div className="card p-12 text-center">
          <BookOpen className="w-10 h-10 text-[var(--color-text-muted)] mx-auto mb-3" />
          <h3 className="section-title mb-1">
            Your journal is empty
          </h3>
          <p className="text-sm text-[var(--color-text-secondary)] mb-4">
            Start capturing how you feel about your weekends and adventures.
          </p>
          <button onClick={() => setShowForm(true)} className="btn-ghost">
            Write first entry
          </button>
        </div>
      )}

      {/* Entries grouped by month */}
      {Object.entries(byMonth).map(([month, entries]) => (
        <div key={month} className="space-y-3">
          <h2 className="section-title">{month}</h2>
          <div className="space-y-3">
            {entries.map(entry => {
              const moodObj = MOODS.find(m => m.value === entry.mood);
              return (
                <div key={entry.id}
                  className="card p-4 space-y-3 hover:shadow-md transition-shadow"
                  style={{ borderLeft: `3px solid ${moodObj?.color || "var(--color-border)"}` }}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <MoodPill mood={entry.mood} />
                      <span className="flex items-center gap-1 text-xs text-[var(--color-text-muted)]">
                        <Calendar className="w-3 h-3" />
                        {format(parseISO(entry.date), "EEE, MMM d · h:mm a")}
                      </span>
                    </div>
                  </div>
                  <p className="max-w-[68ch] leading-relaxed">
                    {entry.text}
                  </p>
                  {entry.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {entry.tags.map(tag => (
                        <span key={tag} className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-bg-alt)] text-[var(--color-text-secondary)] text-xs">
                          <Tag className="w-2.5 h-2.5" /> {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* New Entry Modal */}
      {showForm && (
        <div className="dialog-backdrop">
          <div className="dialog-panel max-w-lg p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="section-title">New Journal Entry</h2>
              <button type="button" aria-label="Close journal entry dialog" onClick={() => setShowForm(false)} className="btn-icon">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mood picker */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[var(--color-text-secondary)]">How are you feeling?</p>
              <div role="group" aria-label="Journal mood" className="flex gap-2 flex-wrap">
                {MOODS.map(m => (
                  <button key={m.value} type="button" aria-pressed={mood === m.value} onClick={() => setMood(m.value)}
                    className="pill">
                    <m.icon className="w-3.5 h-3.5" /> {m.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text */}
            <div className="space-y-1.5">
              <label htmlFor="journal-entry-text" className="field-label">What&apos;s on your mind?</label>
              <textarea
                id="journal-entry-text"
                value={text} onChange={e => setText(e.target.value)}
                placeholder="Write about your day, what you did, how you felt..."
                rows={5}
                className="input-field resize-none"
              />
            </div>

            {/* Tags */}
            <div className="space-y-2">
              <label htmlFor="journal-entry-tag" className="field-label">Tags (optional)</label>
              <div className="flex gap-2">
                <input id="journal-entry-tag" aria-label="Journal tag" value={tagInput} onChange={e => setTagInput(e.target.value)}
                  onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); addTag(); }}}
                  placeholder="e.g. weekend, concert, outdoors"
                  className="input-field flex-1" />
                <button onClick={addTag} className="btn-secondary">Add</button>
              </div>
              {tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {tags.map(tag => (
                    <span key={tag} className="flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--color-primary-light)] text-[var(--color-primary)] text-xs">
                      {tag}
                      <button type="button" aria-label={`Remove journal tag ${tag}`} onClick={() => setTags(p => p.filter(t => t !== tag))} className="ml-0.5 hover:text-[var(--color-text-error)]"><X className="w-2.5 h-2.5" /></button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-3 pt-1">
              <button onClick={() => setShowForm(false)} className="btn-secondary flex-1">Cancel</button>
              <button onClick={submit} disabled={!text.trim()} className="btn-primary flex-1">Save Entry</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
