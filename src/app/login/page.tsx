"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { authService } from "@/lib/auth-service";
import Link from "next/link";
import {
  Compass, Mail, Lock, AlertCircle, Eye, EyeOff,
  UserPlus, CheckCircle2, KeyRound, MapPin, Calendar, Sparkles,
} from "lucide-react";
import { validateEmail } from "@/lib/validation";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const router = useRouter();
  const { signIn, loading, user } = useAuth();
  const { userProfile } = useAppStore();

  const [email, setEmail]               = useState("");
  const [password, setPassword]         = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors]             = useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting]     = useState(false);

  // Forgot-password state
  const [forgotMode, setForgotMode]     = useState(false);
  const [resetSent, setResetSent]       = useState(false);
  const [resetLoading, setResetLoading] = useState(false);

  // Redirect if already signed in
  useEffect(() => {
    if (user && !loading) {
      router.replace(userProfile?.onboardingCompleted ? "/" : "/onboarding");
    }
  }, [user, loading, userProfile, router]);

  const handleEmailChange = (v: string) => {
    setEmail(v);
    if (errors.email && v) {
      const check = validateEmail(v);
      if (check.valid) setErrors(e => ({ ...e, email: undefined }));
    }
  };

  const validate = () => {
    const next: typeof errors = {};
    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) next.email = emailCheck.error;
    if (!password) next.password = "Password is required";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err) {
      const code = err instanceof Error && "code" in err ? err.code : "";
      const message = err instanceof Error && err.message ? err.message : "Sign in failed — please try again.";
      if (code === "email_not_confirmed") {
        setErrors({ form: message });
      } else {
        setErrors({ form: message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateEmail(email);
    if (!check.valid) { setErrors({ email: check.error }); return; }

    setResetLoading(true);
    try {
      await authService.resetPassword(email);
      setResetSent(true);
    } catch {
      setErrors({ form: "Could not send reset email. Please try again." });
    } finally {
      setResetLoading(false);
    }
  };

  const isLoading = loading || submitting;

  /* ── Brand panel (shared left column) ──────────────────────────────────── */
  const BrandPanel = () => (
    <div className="auth-brand-panel">
      {/* Logo */}
      <div className="flex items-center gap-2.5 relative z-10">
        <div className="w-10 h-10 rounded-xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
          <Compass className="w-5 h-5 text-white" />
        </div>
        <span className="text-2xl font-bold text-white tracking-tight">Escapade</span>
      </div>

      {/* Hero copy */}
      <div className="space-y-8 relative z-10">
        <div className="space-y-4">
          <h2 className="text-4xl font-bold text-white leading-tight tracking-tight">
            Your city has<br />more to offer.
          </h2>
          <p className="text-blue-200 text-[15px] leading-relaxed max-w-xs">
            Discover local events, build your weekend plan, and stay on budget — all powered by AI.
          </p>
        </div>

        <div className="space-y-4">
          {[
            { icon: MapPin,    text: "Browse the public event catalog as a guest" },
            { icon: Calendar,  text: "Budget-aware planning with weekly goals" },
            { icon: Sparkles,  text: "AI weekend planner tailored to your vibe" },
          ].map(item => (
            <div key={item.text} className="flex items-center gap-3.5">
              <div className="w-8 h-8 rounded-lg bg-white/10 flex items-center justify-center flex-shrink-0">
                <item.icon className="w-4 h-4 text-white/80" />
              </div>
              <p className="text-sm text-blue-100">{item.text}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom stats */}
      <div className="flex gap-8 relative z-10">
        {[
          { value: "Free", label: "Core features" },
          { value: "Free", label: "Always" },
          { value: "AI",   label: "Powered" },
        ].map(s => (
          <div key={s.label}>
            <p className="text-xl font-bold text-white">{s.value}</p>
            <p className="text-xs text-blue-300 mt-0.5">{s.label}</p>
          </div>
        ))}
      </div>
    </div>
  );

  /* ── Forgot-password screen ─────────────────────────────────────────────── */
  if (forgotMode) {
    return (
      <div className="auth-layout">
        <BrandPanel />
        <div className="auth-form-panel">
          <div className="w-full max-w-sm space-y-7">
            {/* Mobile logo */}
            <div className="flex items-center gap-2 lg:hidden mb-2">
              <div className="w-9 h-9 rounded-xl bg-[var(--color-primary)] flex items-center justify-center">
                <Compass className="w-4.5 h-4.5 text-white" />
              </div>
              <span className="text-xl font-bold text-[var(--color-text-primary)]">Escapade</span>
            </div>

            <div>
              <h1 className="text-2xl font-bold text-[var(--color-text-primary)] tracking-tight">
                Reset password
              </h1>
              <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                We&apos;ll email you a link to create a new one.
              </p>
            </div>

            <div className="card p-6 space-y-4">
              {resetSent ? (
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center">
                    <CheckCircle2 className="w-8 h-8 text-green-500" />
                  </div>
                  <div>
                    <p className="text-base font-semibold text-[var(--color-text-primary)]">Check your inbox</p>
                    <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                      Reset link sent to <span className="font-medium text-[var(--color-text-primary)]">{email}</span>.
                    </p>
                  </div>
                  <button
                    onClick={() => { setForgotMode(false); setResetSent(false); }}
                    className="mt-2 text-sm text-[var(--color-primary)] font-semibold hover:underline"
                  >
                    Back to sign in
                  </button>
                </div>
              ) : (
                <form onSubmit={handleForgotPassword} className="space-y-4" noValidate>
                  {errors.form && (
                    <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <p>{errors.form}</p>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="reset-email" className="text-xs font-semibold text-[var(--color-text-secondary)]">Email address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                      <input id="reset-email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "reset-email-error" : undefined}
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={e => handleEmailChange(e.target.value)}
                        placeholder="you@example.com"
                        className={cn(
                          "w-full pl-9 pr-3 py-2.5 rounded-xl border-[1.5px] text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-all",
                          errors.email
                            ? "border-red-400 focus:ring-red-200"
                            : "border-[var(--color-border)] focus:ring-blue-100 focus:border-[var(--color-primary)]"
                        )}
                      />
                    </div>
                    {errors.email && (
                      <p id="reset-email-error" className="text-xs text-red-600 flex items-center gap-1">
                        <AlertCircle className="w-3 h-3" /> {errors.email}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={resetLoading}
                    className="btn-primary w-full py-2.5 rounded-xl text-sm disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {resetLoading ? "Sending…" : "Send reset link"}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setForgotMode(false); setErrors({}); }}
                    className="w-full py-2 text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                  >
                    ← Back to sign in
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ── Sign-in screen ─────────────────────────────────────────────────────── */
  return (
    <div className="auth-layout">
      <BrandPanel />
      <div className="auth-form-panel">
        <div className="w-full max-w-sm space-y-7 animate-fade-up">
          {/* Mobile logo */}
          <div className="flex items-center gap-2 lg:hidden mb-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--color-primary)] flex items-center justify-center">
              <Compass className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold text-[var(--color-text-primary)]">Escapade</span>
          </div>

          <div>
            <h1 className="text-2xl font-bold text-[var(--color-text-primary)] tracking-tight">
              Welcome back
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Sign in to continue planning your weekends
            </p>
          </div>

          <div className="card p-6 space-y-5">
            {/* Error banner */}
            {errors.form && (
              <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm animate-scale-in">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{errors.form}</p>
                  {(errors.form.includes("Incorrect") || errors.form.includes("password")) && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => { setForgotMode(true); setErrors({}); }}
                        className="flex items-center gap-1 text-xs font-semibold text-red-700 underline underline-offset-2 hover:text-red-900"
                      >
                        <KeyRound className="w-3 h-3" /> Forgot password?
                      </button>
                      <span className="text-red-300">·</span>
                      <Link
                        href={`/signup?email=${encodeURIComponent(email)}`}
                        className="flex items-center gap-1 text-xs font-semibold text-red-700 underline underline-offset-2 hover:text-red-900"
                      >
                        <UserPlus className="w-3 h-3" /> Create account
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Email */}
              <div className="space-y-1.5">
                <label htmlFor="login-email" className="text-xs font-semibold text-[var(--color-text-secondary)]">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="login-email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "login-email-error" : undefined}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={e => handleEmailChange(e.target.value)}
                    onBlur={() => {
                      const check = validateEmail(email);
                      if (!check.valid) setErrors(e => ({ ...e, email: check.error }));
                    }}
                    placeholder="you@example.com"
                    className={cn(
                      "w-full pl-9 pr-3 py-2.5 rounded-xl border-[1.5px] text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-all",
                      errors.email
                        ? "border-red-400 focus:ring-red-200"
                        : "border-[var(--color-border)] focus:ring-blue-100 focus:border-[var(--color-primary)]"
                    )}
                  />
                </div>
                {errors.email && (
                  <p id="login-email-error" className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="text-xs font-semibold text-[var(--color-text-secondary)]">Password</label>
                  <button
                    type="button"
                    onClick={() => { setForgotMode(true); setErrors({}); }}
                    className="text-xs text-[var(--color-primary)] font-semibold hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="login-password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "login-password-error" : undefined}
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={e => { setPassword(e.target.value); if (errors.password) setErrors(e => ({ ...e, password: undefined })); }}
                    placeholder="••••••••"
                    className={cn(
                      "w-full pl-9 pr-10 py-2.5 rounded-xl border-[1.5px] text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-all",
                      errors.password
                        ? "border-red-400 focus:ring-red-200"
                        : "border-[var(--color-border)] focus:ring-blue-100 focus:border-[var(--color-primary)]"
                    )}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {errors.password && (
                  <p id="login-password-error" className="text-xs text-red-600 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3" /> {errors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary w-full py-2.5 rounded-xl text-sm disabled:opacity-60 disabled:cursor-not-allowed disabled:transform-none mt-1"
              >
                {isLoading ? "Signing in…" : "Sign in"}
              </button>
            </form>

            <div className="relative flex items-center gap-3">
              <div className="flex-1 border-t border-[var(--color-border)]" />
              <span className="text-xs text-[var(--color-text-muted)]">or</span>
              <div className="flex-1 border-t border-[var(--color-border)]" />
            </div>

            <p className="text-center text-sm text-[var(--color-text-secondary)]">
              New to Escapade?{" "}
              <Link href="/signup" className="text-[var(--color-primary)] font-semibold hover:underline">
                Create a free account
              </Link>
            </p>
            <p className="text-center text-sm text-[var(--color-text-secondary)]">
              Just looking around?{" "}
              <Link href="/discover" className="text-[var(--color-primary)] font-semibold hover:underline">
                Explore as a guest
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
