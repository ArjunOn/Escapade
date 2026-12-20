"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import Link from "next/link";
import {
  Mail, Lock, User, AlertCircle, Eye, EyeOff,
  CheckCircle2,
} from "lucide-react";
import { validateEmail, validatePassword } from "@/lib/validation";
import { AuthBrandPanel } from "@/components/features/auth/AuthBrandPanel";
import { Brand } from "@/components/layout/Brand";

function getPasswordStrength(password: string): { score: number; label: string; color: string } {
  if (!password) return { score: 0, label: "", color: "" };
  let score = 0;
  if (password.length >= 8)  score++;
  if (password.length >= 12) score++;
  if (/[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;
  if (score <= 1) return { score, label: "Weak",   color: "var(--color-text-error)" };
  if (score <= 2) return { score, label: "Fair",   color: "var(--color-text-warning)" };
  if (score <= 3) return { score, label: "Good",   color: "var(--color-text-warning)" };
  return             { score, label: "Strong", color: "var(--color-text-success)" };
}

/* ── Signup Form ────────────────────────────────────────────────────────────── */
function SignupForm() {
  const router       = useRouter();
  const searchParams = useSearchParams();
  const { signUp, loading, user } = useAuth();

  const [name, setName]                   = useState("");
  const [email, setEmail]                 = useState(searchParams.get("email") ?? "");
  const [password, setPassword]           = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword]   = useState(false);
  const [showConfirm, setShowConfirm]     = useState(false);
  const [errors, setErrors]               = useState<{
    name?: string; email?: string; password?: string; confirmPassword?: string; form?: string;
  }>({});
  const [submitting, setSubmitting]       = useState(false);
  const [emailSent, setEmailSent]         = useState(false);

  useEffect(() => {
    if (!loading && user && !emailSent) router.replace("/onboarding");
  }, [user, loading, router, emailSent]);

  const strength = getPasswordStrength(password);

  const clearFieldError = (key: keyof typeof errors) =>
    setErrors(e => ({ ...e, [key]: undefined }));

  const validate = () => {
    const next: typeof errors = {};
    if (!name.trim())             next.name = "Full name is required";
    else if (name.trim().length < 2) next.name = "Name must be at least 2 characters";
    else if (name.trim().length > 50) next.name = "Name must be under 50 characters";

    const emailCheck = validateEmail(email);
    if (!emailCheck.valid) next.email = emailCheck.error;

    const passwordCheck = validatePassword(password);
    if (!passwordCheck.valid) next.password = passwordCheck.error;

    if (!confirmPassword) next.confirmPassword = "Please confirm your password";
    else if (confirmPassword !== password) next.confirmPassword = "Passwords do not match";

    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    if (!validate()) return;

    setSubmitting(true);
    try {
      const result = await signUp(email, password, name.trim());
      if (result.hasSession) {
        router.replace("/onboarding");
      } else {
        setEmailSent(true);
      }
    } catch (err) {
      const code = err instanceof Error && "code" in err ? err.code : "";
      const message = err instanceof Error && err.message ? err.message : "Sign up failed — please try again.";
      if (code === "email_exists") {
        setErrors({ email: "An account with this email already exists.", form: "already_exists" });
      } else {
        setErrors({ form: message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isLoading = loading || submitting;

  /* ── Email-sent confirmation screen ──────────────────────────────────────── */
  if (emailSent) {
    return (
      <div className="auth-layout">
        <AuthBrandPanel title="Stop scrolling. Start exploring." text="Find something on this weekend, fit it to your budget, and keep the whole plan in one place." />
        <div className="auth-form-panel">
          <div className="w-full max-w-sm text-center space-y-6 animate-scale-in">
            <div className="tone mx-auto flex h-16 w-16 items-center justify-center rounded-2xl [--tone:var(--color-text-success)]">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div>
              <h2 className="page-header">Check your inbox</h2>
              <p className="text-sm text-[var(--color-text-secondary)] mt-2 leading-relaxed">
                We sent a confirmation link to{" "}
                <span className="font-semibold text-[var(--color-text-primary)]">{email}</span>.
                Click it to activate your account, then sign in.
              </p>
            </div>
            <div className="space-y-3">
              <Link
                href={`/login?email=${encodeURIComponent(email)}`}
                className="btn-primary w-full"
              >
                Go to sign in
              </Link>
              <button
                type="button"
                onClick={() => setEmailSent(false)}
                className="text-xs text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors"
              >
                Use a different email
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ── Create-account screen ────────────────────────────────────────────────── */
  return (
    <div className="auth-layout">
      <AuthBrandPanel title="Stop scrolling. Start exploring." text="Find something on this weekend, fit it to your budget, and keep the whole plan in one place." />
      <div className="auth-form-panel">
        <div className="w-full max-w-sm space-y-6 animate-fade-up">
          {/* Mobile logo */}
          <Brand className="lg:hidden" />

          <div>
            <h1 className="page-header">
              Create your account
            </h1>
            <p className="text-sm text-[var(--color-text-secondary)] mt-1">
              Browse the event catalog and plan a weekend — it&apos;s free
            </p>
          </div>

          <div className="card p-6 space-y-5">
            {/* Generic form error */}
            {errors.form && errors.form !== "already_exists" && (
              <div role="alert" className="alert alert-error">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <p>{errors.form}</p>
              </div>
            )}

            {/* Email already exists */}
            {errors.form === "already_exists" && (
              <div className="alert alert-info flex-col">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <p>An account with this email already exists.</p>
                </div>
                <Link
                  href={`/login?email=${encodeURIComponent(email)}`}
                  className="btn-secondary w-full"
                >
                  Sign in instead
                </Link>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {/* Full name */}
              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="field-label">Full name</label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="signup-name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "signup-name-error" : undefined}
                    type="text"
                    autoComplete="name"
                    value={name}
                    onChange={e => { setName(e.target.value); clearFieldError("name"); }}
                    placeholder="Your name"
                    className="input-field pl-10"
                  />
                </div>
                {errors.name && (
                  <p id="signup-name-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.name}
                  </p>
                )}
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="field-label">Email</label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="signup-email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "signup-email-error" : undefined}
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={e => { setEmail(e.target.value); clearFieldError("email"); }}
                    placeholder="you@example.com"
                    className="input-field pl-10"
                  />
                </div>
                {errors.email && (
                  <p id="signup-email-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.email}
                  </p>
                )}
              </div>

              {/* Password */}
              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="field-label">Password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="signup-password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "signup-password-error" : undefined}
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={e => { setPassword(e.target.value); clearFieldError("password"); }}
                    placeholder="Min 8 characters"
                    className="input-field pl-10 pr-10"
                  />
                  <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(s => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors">
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {/* Strength meter */}
                {password && (
                  <div className="space-y-1">
                    <div className="flex gap-1">
                      {[1, 2, 3, 4].map(i => (
                        <div key={i} className="h-1 flex-1 rounded-full transition-all duration-300"
                          style={{ background: strength.score >= i ? strength.color : "var(--color-border)" }} />
                      ))}
                    </div>
                    <p className="text-xs font-medium" style={{ color: strength.color }}>{strength.label}</p>
                  </div>
                )}
                {errors.password && (
                  <p id="signup-password-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.password}
                  </p>
                )}
              </div>

              {/* Confirm password */}
              <div className="space-y-1.5">
                <label htmlFor="signup-confirmPassword" className="field-label">Confirm password</label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                  <input id="signup-confirmPassword" aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "signup-confirmPassword-error" : undefined}
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={e => { setConfirmPassword(e.target.value); clearFieldError("confirmPassword"); }}
                    placeholder="Re-enter password"
                    className="input-field pl-10 pr-16"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1">
                    {confirmPassword && confirmPassword === password && (
                      <CheckCircle2 className="w-4 h-4 text-[var(--color-text-success)]" />
                    )}
                    <button type="button" aria-label={showConfirm ? "Hide password confirmation" : "Show password confirmation"} onClick={() => setShowConfirm(s => !s)}
                      className="text-[var(--color-text-muted)] hover:text-[var(--color-text-secondary)] transition-colors">
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
                {errors.confirmPassword && (
                  <p id="signup-confirmPassword-error" className="field-error">
                    <AlertCircle className="w-3 h-3" /> {errors.confirmPassword}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="btn-primary w-full mt-1"
              >
                {isLoading ? "Creating account…" : "Create account"}
              </button>
            </form>

            <p className="text-center text-xs text-[var(--color-text-muted)]">
              By signing up you agree to our Terms of Service and Privacy Policy.
            </p>

            <div className="relative flex items-center gap-3">
              <div className="flex-1 border-t border-[var(--color-border)]" />
              <span className="text-xs text-[var(--color-text-muted)]">or</span>
              <div className="flex-1 border-t border-[var(--color-border)]" />
            </div>

            <p className="text-center text-sm text-[var(--color-text-secondary)]">
              Already have an account?{" "}
              <Link href="/login" className="link">Sign in</Link>
            </p>
            <p className="text-center text-sm text-[var(--color-text-secondary)]">
              Want to browse first?{" "}
              <Link href="/discover" className="link">Explore as a guest</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
