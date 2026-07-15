"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { authService } from "@/lib/auth-service";
import Link from "next/link";
import {
  Compass, Mail, Lock, AlertCircle, Eye, EyeOff,
  UserPlus, CheckCircle2, KeyRound,
} from "lucide-react";
import { validateEmail } from "@/lib/validation";
import { cn } from "@/lib/utils";

export default function LoginPage() {
  const router = useRouter();
  const { signIn, loading, user } = useAuth();
  const { userProfile } = useAppStore();

  const [email, setEmail]             = useState("");
  const [password, setPassword]       = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors]           = useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting]   = useState(false);

  // Forgot-password state
  const [forgotMode, setForgotMode]   = useState(false);
  const [resetSent, setResetSent]     = useState(false);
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
      // AuthContext + useEffect handles redirect
    } catch (err: any) {
      const code = err?.code ?? "";
      if (code === "email_not_confirmed") {
        setErrors({ form: err.message });
      } else {
        // invalid_credentials, network_error, etc.
        setErrors({ form: err.message || "Sign in failed — please try again." });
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

  // ── Forgot-password screen ─────────────────────────────────────────────────
  if (forgotMode) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] px-4 py-8">
        <div className="w-full max-w-sm space-y-6">
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-14 h-14 rounded-2xl bg-[var(--color-primary)] flex items-center justify-center shadow-lg">
              <Compass className="w-7 h-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-[var(--color-text-primary)]">Reset your password</h1>
              <p className="text-sm text-[var(--color-text-secondary)] mt-1">
                We'll email you a link to create a new password.
              </p>
            </div>
          </div>

          <div className="card p-6 space-y-4">
            {resetSent ? (
              <div className="flex flex-col items-center gap-3 py-4 text-center">
                <CheckCircle2 className="w-10 h-10 text-green-500" />
                <p className="text-sm font-medium text-[var(--color-text-primary)]">Check your inbox</p>
                <p className="text-xs text-[var(--color-text-secondary)]">
                  A reset link was sent to <span className="font-medium">{email}</span>. It may take a minute to arrive.
                </p>
                <button
                  onClick={() => { setForgotMode(false); setResetSent(false); }}
                  className="mt-2 text-sm text-[var(--color-primary)] font-medium hover:underline"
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
                  <label className="text-xs font-medium text-[var(--color-text-secondary)]">Email address</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                    <input
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={e => handleEmailChange(e.target.value)}
                      placeholder="you@example.com"
                      className={cn(
                        "w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-colors",
                        errors.email
                          ? "border-red-400 focus:ring-red-300"
                          : "border-[var(--color-border)] focus:ring-[var(--color-primary)]"
                      )}
                    />
                  </div>
                  {errors.email && (
                    <p className="text-xs text-red-600 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" /> {errors.email}
                    </p>
                  )}
                </div>
                <button
                  type="submit"
                  disabled={resetLoading}
                  className="w-full py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-sm font-semibold hover:bg-[var(--color-primary-dark)] transition-colors disabled:opacity-60"
                >
                  {resetLoading ? "Sending…" : "Send reset link"}
                </button>
                <button
                  type="button"
                  onClick={() => { setForgotMode(false); setErrors({}); }}
                  className="w-full py-2 text-sm text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)] transition-colors"
                >
                  Back to sign in
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ── Sign-in screen ─────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] px-4 py-8">
      <div className="w-full max-w-sm space-y-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-14 h-14 rounded-2xl bg-[var(--color-primary)] flex items-center justify-center shadow-lg">
            <Compass className="w-7 h-7 text-white" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-[var(--color-text-primary)]">Welcome back</h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">Sign in to your Escapade account</p>
          </div>
        </div>

        <div className="card p-6 space-y-5">
          {/* Error banner */}
          {errors.form && (
            <div className="space-y-3">
              <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <div className="flex-1">
                  <p>{errors.form}</p>
                  {/* Only show these helpers for credential errors */}
                  {(errors.form.includes("Incorrect") || errors.form.includes("password")) && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => { setForgotMode(true); setErrors({}); }}
                        className="flex items-center gap-1 text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-900"
                      >
                        <KeyRound className="w-3 h-3" /> Forgot password?
                      </button>
                      <span className="text-red-400">·</span>
                      <Link
                        href={`/signup?email=${encodeURIComponent(email)}`}
                        className="flex items-center gap-1 text-xs font-medium text-red-700 underline underline-offset-2 hover:text-red-900"
                      >
                        <UserPlus className="w-3 h-3" /> Create an account
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Email */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--color-text-secondary)]">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                <input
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
                    "w-full pl-9 pr-3 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-colors",
                    errors.email
                      ? "border-red-400 focus:ring-red-300"
                      : "border-[var(--color-border)] focus:ring-[var(--color-primary)]"
                  )}
                />
              </div>
              {errors.email && (
                <p className="text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> {errors.email}
                </p>
              )}
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium text-[var(--color-text-secondary)]">Password</label>
                <button
                  type="button"
                  onClick={() => { setForgotMode(true); setErrors({}); }}
                  className="text-xs text-[var(--color-primary)] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={e => { setPassword(e.target.value); if (errors.password) setErrors(e => ({ ...e, password: undefined })); }}
                  placeholder="••••••••"
                  className={cn(
                    "w-full pl-9 pr-10 py-2.5 rounded-xl border text-sm focus:outline-none focus:ring-2 bg-[var(--color-bg-alt)] text-[var(--color-text-primary)] transition-colors",
                    errors.password
                      ? "border-red-400 focus:ring-red-300"
                      : "border-[var(--color-border)] focus:ring-[var(--color-primary)]"
                  )}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)]"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="text-xs text-red-600 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> {errors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 rounded-xl bg-[var(--color-primary)] text-white text-sm font-semibold hover:bg-[var(--color-primary-dark)] transition-colors disabled:opacity-60 mt-1"
            >
              {isLoading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-[var(--color-border)]" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="px-2 bg-[var(--color-surface)] text-[var(--color-text-muted)]">or</span>
            </div>
          </div>

          <p className="text-center text-sm text-[var(--color-text-secondary)]">
            No account yet?{" "}
            <Link href="/signup" className="text-[var(--color-primary)] font-semibold hover:underline">
              Create one free
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
