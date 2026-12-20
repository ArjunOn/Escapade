"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { authService } from "@/lib/auth-service";
import Link from "next/link";
import {
  Mail, Lock, AlertCircle, Eye, EyeOff,
  UserPlus, CheckCircle2, KeyRound,
} from "lucide-react";
import { AuthBrandPanel } from "@/components/features/auth/AuthBrandPanel";
import { Brand } from "@/components/layout/Brand";
import { validateEmail } from "@/lib/validation";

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

  /* ── Forgot-password screen ─────────────────────────────────────────────── */
  if (forgotMode) {
    return (
      <div className="auth-layout">
        <AuthBrandPanel title="Your city has more to offer." text="Sign in to pick up your plans, saved events and budget where you left off." />
        <div className="auth-form-panel">
          <div className="w-full max-w-sm space-y-7">
            {/* Mobile logo */}
            <Brand className="lg:hidden" />

            <div>
              <h1 className="page-header">
                Reset password
              </h1>
              <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                We&apos;ll email you a link to create a new one.
              </p>
            </div>

            <div className="card p-6 space-y-4">
              {resetSent ? (
                <div className="flex flex-col items-center gap-3 py-4 text-center">
                  <div className="tone flex h-14 w-14 items-center justify-center rounded-2xl [--tone:var(--color-text-success)]">
                    <CheckCircle2 className="w-8 h-8" />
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
                    <div className="alert alert-error">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <p>{errors.form}</p>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <label htmlFor="reset-email" className="field-label">Email address</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                      <input id="reset-email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "reset-email-error" : undefined}
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={e => handleEmailChange(e.target.value)}
                        placeholder="you@example.com"
                        className="input-field pl-10"
                      />
                    </div>
                    {errors.email && (
                      <p id="reset-email-error" className="field-error">
                        <AlertCircle className="w-3 h-3" /> {errors.email}
                      </p>
                    )}
                  </div>
                  <button
                    type="submit"
                    disabled={resetLoading}
                    className="btn-primary w-full"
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
      <AuthBrandPanel title="Your city has more to offer." text="Sign in to pick up your plans, saved events and budget where you left off." />
      <div className="auth-form-panel">
        <div className="w-full max-w-sm space-y-7 animate-fade-up">
          {/* Mobile logo */}
          <Brand className="lg:hidden" />

          <div>
            <h1 className="page-header">
              Welcome back
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Sign in to continue planning your weekends
            </p>
          </div>

          <div className="card p-6 space-y-5">
            {/* Error banner */}
            {errors.form && (
              <div className="alert alert-error">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{errors.form}</p>
                  {(errors.form.includes("Incorrect") || errors.form.includes("password")) && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => { setForgotMode(true); setErrors({}); }}
                        className="flex items-center gap-1 text-xs font-semibold text-[var(--color-text-error)] underline underline-offset-2 hover:text-[var(--color-text-error)]"
                      >
                        <KeyRound className="w-3 h-3" /> Forgot password?
                      </button>
                      <span aria-hidden="true">·</span>
                      <Link
                        href={`/signup?email=${encodeURIComponent(email)}`}
                        className="flex items-center gap-1 text-xs font-semibold text-[var(--color-text-error)] underline underline-offset-2 hover:text-[var(--color-text-error)]"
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
                <label htmlFor="login-email" className="field-label">Email</label>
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
                    className="input-field pl-10"
                  />
                </div>
                {errors.email && (
                  <p id="login-email-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="login-password" className="field-label">Password</label>
                  <button
                    type="button"
                    onClick={() => { setForgotMode(true); setErrors({}); }}
                    className="link mb-1.5 text-sm"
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
                    className="input-field pl-10 pr-10"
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
                  <p id="login-password-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.password}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary w-full mt-1"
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
              <Link href="/signup" className="link">
                Create a free account
              </Link>
            </p>
            <p className="text-center text-sm text-[var(--color-text-secondary)]">
              Just looking around?{" "}
              <Link href="/discover" className="link">
                Explore as a guest
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
