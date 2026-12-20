"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAppStore } from "@/store";
import { useAuth } from "@/contexts/AuthContext";
import type { UserProfile } from "@/lib/types";
import {
  Check, ArrowRight, ArrowLeft,
  Zap, Coffee, Users, Music, Palette, Mountain,
  DollarSign, Wallet, Crown
} from "lucide-react";
import { Brand } from "@/components/layout/Brand";
import { LocationSearch } from "@/components/features/discovery/LocationSearch";
import type { Place } from "@/lib/place-search";
import { parseBrowserUsd, usdAmountInput } from "@/lib/usd-budget";
import { toneStyle } from "@/lib/category-color";
import { cn } from "@/lib/utils";

const VIBES = [
  { value: "Outdoor",    icon: Mountain, desc: "Nature & fresh air"     },
  { value: "Social",     icon: Users, desc: "People & connection"    },
  { value: "Relaxation", icon: Coffee, desc: "Calm & recharge"        },
  { value: "Culture",    icon: Music, desc: "Arts & heritage"        },
  { value: "Sports",     icon: Zap, desc: "Active & energetic"     },
  { value: "Creative",   icon: Palette, desc: "Make & explore"         },
];

// `weekly` fills in the weekly budget when a style is picked; the person can change it.
const BUDGETS = [
  { id: "frugal",   weekly: 30,  icon: DollarSign, label: "Budget-friendly", desc: "Maximize fun per dollar — mostly free & cheap events", range: "Under $30/week" },
  { id: "moderate", weekly: 100, icon: Wallet,     label: "Balanced",         desc: "Mix of free and paid — good quality without splurging", range: "$30–100/week"   },
  { id: "luxury",   weekly: 200, icon: Crown,      label: "Premium",          desc: "Best experiences money can buy — price is secondary", range: "$100+/week"    },
];

const INTERESTS = [
  "Hiking", "Concerts", "Food Tours", "Yoga", "Art Galleries", "Sports Games",
  "Jazz", "Photography", "Theatre", "Nightlife", "Farmers Markets", "Comedy",
  "Wine Tasting", "Gaming", "Film", "Dance", "Fitness", "Cooking Classes",
  "Museums", "Outdoor Cinema", "Trivia Nights", "Volunteering",
];

const DETROIT: Place = { id: 4990729, label: "Detroit, Michigan", lat: 42.33143, lng: -83.04575, timeZone: "America/Detroit" };

export default function OnboardingPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { updateUserProfile, userProfile, setWeeklySavingsGoal } = useAppStore();

  // If user already completed onboarding, send them home
  useEffect(() => {
    if (userProfile?.onboardingCompleted) router.replace("/");
  }, [userProfile, router]);

  // If no user at all (and auth has finished loading), send to signup
  useEffect(() => {
    if (!loading && !user) router.replace("/signup");
  }, [user, loading, router]);

  const [step, setStep] = useState(1);
  const stepHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    stepHeading.current?.focus();
  }, [step]);
  const [vibes, setVibes] = useState<string[]>([]);
  const [budget, setBudget] = useState<UserProfile["budgetTier"]>("moderate");
  const [interests, setInterests] = useState<string[]>([]);
  const [place, setPlace] = useState<Place | null>(DETROIT);
  const [weekly, setWeekly] = useState("100");
  const weeklyAmount = parseBrowserUsd(weekly);

  const toggleVibe = (v: string) =>
    setVibes(p => p.includes(v) ? p.filter(x => x !== v) : [...p, v]);

  const toggleInterest = (t: string) =>
    setInterests(p => p.includes(t) ? p.filter(x => x !== t) : [...p, t]);

  const finish = () => {
    updateUserProfile({
      vibes, budgetTier: budget, preferences: interests,
      location: place?.label ?? "", lat: place?.lat, lng: place?.lng, onboardingCompleted: true,
    });
    if (weeklyAmount !== null) setWeeklySavingsGoal(weeklyAmount);
    router.replace("/");
  };

  const steps = [
    { num: 1, label: "Your vibe" },
    { num: 2, label: "Budget style" },
    { num: 3, label: "Interests" },
    { num: 4, label: "Location" },
  ];

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex items-center justify-center p-4">
      <div className="w-full max-w-lg space-y-6">

        {/* Logo */}
        <div className="text-center"><Brand /></div>

        {/* Step progress */}
        <div className="flex items-center justify-center gap-2">
          {steps.map((s, i) => (
            <div key={s.num} className="flex items-center gap-2">
              <div className={cn(
                "w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold transition-all",
                step > s.num  ? "bg-[var(--color-primary)] text-[var(--color-primary-button-text)]" :
                step === s.num ? "bg-[var(--color-primary)] text-[var(--color-primary-button-text)] ring-4 ring-[var(--color-primary-light)]" :
                                 "bg-[var(--color-bg-alt)] text-[var(--color-text-muted)]"
              )}>
                {step > s.num ? <Check className="w-3.5 h-3.5" /> : s.num}
              </div>
              {i < steps.length - 1 && (
                <div className={cn("w-12 h-0.5 rounded-full transition-all", step > s.num ? "bg-[var(--color-primary)]" : "bg-[var(--color-border)]")} />
              )}
            </div>
          ))}
        </div>

        {/* Card */}
        <div className="card p-6 space-y-5">

          {/* Step 1 — Vibe */}
          {step === 1 && (
            <>
              <div>
                <h1 ref={stepHeading} tabIndex={-1} className="text-2xl outline-none">What&apos;s your weekend vibe?</h1>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1">Pick all that resonate — we&apos;ll find events that match.</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {VIBES.map(v => {
                  const sel = vibes.includes(v.value);
                  return (
                    <button key={v.value} aria-pressed={sel} onClick={() => toggleVibe(v.value)}
                      className={cn("p-4 rounded-xl text-left border transition-all",
                        sel ? "border-[var(--color-primary)] bg-[var(--color-primary-light)]" : "border-[var(--color-border)] hover:border-[var(--color-control-border)]"
                      )}>
                      <div className="tone mb-2 flex h-9 w-9 items-center justify-center rounded-lg"
                        style={toneStyle(v.value)}>
                        <v.icon className="w-4 h-4" />
                      </div>
                      <p className={cn("text-sm font-medium", sel ? "text-[var(--color-primary)]" : "text-[var(--color-text-primary)]")}>{v.value}</p>
                      <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">{v.desc}</p>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Step 2 — Budget */}
          {step === 2 && (
            <>
              <div>
                <h1 ref={stepHeading} tabIndex={-1} className="text-2xl outline-none">How do you like to spend?</h1>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1">This helps us filter events to your comfort zone.</p>
              </div>
              <div className="space-y-3">
                {BUDGETS.map(b => {
                  const sel = budget === b.id;
                  return (
                    <button key={b.id} aria-pressed={sel} onClick={() => { setBudget(b.id as UserProfile["budgetTier"]); setWeekly(usdAmountInput(b.weekly)); }}
                      className={cn("w-full p-4 rounded-xl text-left border flex items-start gap-4 transition-all",
                        sel ? "border-[var(--color-primary)] bg-[var(--color-primary-light)]" : "border-[var(--color-border)] hover:border-[var(--color-control-border)]"
                      )}>
                      <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0",
                        sel ? "bg-[var(--color-primary)] text-[var(--color-primary-button-text)]" : "bg-[var(--color-bg-alt)] text-[var(--color-text-secondary)]"
                      )}>
                        <b.icon className="w-5 h-5" />
                      </div>
                      <div className="flex-1">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-semibold text-[var(--color-text-primary)]">{b.label}</p>
                          <span className="text-xs text-[var(--color-text-muted)] font-medium">{b.range}</span>
                        </div>
                        <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{b.desc}</p>
                      </div>
                      {sel && <Check className="w-4 h-4 text-[var(--color-primary)] flex-shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-1.5">
                <label htmlFor="onboarding-weekly-budget" className="field-label">Weekly budget (USD)</label>
                <input id="onboarding-weekly-budget" inputMode="decimal" value={weekly} onChange={e => setWeekly(e.target.value)}
                  aria-invalid={weeklyAmount === null} aria-describedby="onboarding-weekly-budget-help" className="input-field" />
                <p id="onboarding-weekly-budget-help" className={cn("text-xs", weeklyAmount === null ? "text-[var(--color-text-error)]" : "text-[var(--color-text-secondary)]")}>
                  {weeklyAmount === null ? "Enter an amount in dollars and cents, like 100 or 75.50." : "You can change this any time on the Budget page."}
                </p>
              </div>
            </>
          )}

          {/* Step 3 — Interests */}
          {step === 3 && (
            <>
              <div>
                <h1 ref={stepHeading} tabIndex={-1} className="text-2xl outline-none">What are you into?</h1>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1">Select your interests so we can recommend the right events.</p>
              </div>
              <div className="flex flex-wrap gap-2 max-h-64 overflow-y-auto pr-1">
                {INTERESTS.map(tag => {
                  const sel = interests.includes(tag);
                  return (
                    <button key={tag} aria-pressed={sel} onClick={() => toggleInterest(tag)}
                      className="pill">
                      {tag}
                    </button>
                  );
                })}
              </div>
              {interests.length > 0 && (
                <p className="text-xs text-[var(--color-primary)] font-medium">{interests.length} selected</p>
              )}
            </>
          )}

          {/* Step 4 — Location */}
          {step === 4 && (
            <>
              <div>
                <h1 ref={stepHeading} tabIndex={-1} className="text-2xl outline-none">Where are you based?</h1>
                <p className="text-sm text-[var(--color-text-secondary)] mt-1">We show events near this city. It is saved in this browser.</p>
              </div>
              <label htmlFor="onboarding-city" className="field-label">City</label>
              <div className="flex">
                <LocationSearch id="onboarding-city" place={place} onChange={setPlace} />
              </div>
            </>
          )}

          {/* Nav buttons */}
          <div className="flex items-center justify-between pt-2">
            <button onClick={() => setStep(s => s - 1)} disabled={step === 1}
              className={cn("flex items-center gap-1.5 px-4 py-2 rounded-full text-sm font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-bg-alt)] transition-colors",
                step === 1 && "invisible"
              )}>
              <ArrowLeft className="w-4 h-4" /> Back
            </button>

            {step < 4 ? (
              <button onClick={() => setStep(s => s + 1)}
                disabled={(step === 1 && vibes.length === 0) || (step === 2 && weeklyAmount === null)}
                className="btn-primary">
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            ) : (
              <button onClick={finish}
                className="btn-primary">
                Let&apos;s go <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Step label */}
        <p className="text-center text-xs text-[var(--color-text-muted)]">
          Step {step} of 4 — {steps[step - 1]?.label}
        </p>
      </div>
    </div>
  );
}
