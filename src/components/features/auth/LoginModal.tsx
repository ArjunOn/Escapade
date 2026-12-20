"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useAppStore } from "@/store";
import { Mail, Lock, AlertCircle, X, Eye, EyeOff, UserPlus } from "lucide-react";
import Link from "next/link";
import { validateEmail } from "@/lib/validation";

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function LoginModal({ isOpen, onClose }: LoginModalProps) {
  const router = useRouter();
  const { signIn, loading } = useAuth();
  const { userProfile } = useAppStore();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string; form?: string }>({});
  const [noAccountFound, setNoAccountFound] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!isOpen) return null;

  const handleEmailChange = (v: string) => {
    setEmail(v);
    setNoAccountFound(false);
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

  const handleClose = () => {
    setEmail("");
    setPassword("");
    setErrors({});
    setNoAccountFound(false);
    onClose();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNoAccountFound(false);
    setErrors({});
    if (!validate()) return;

    setSubmitting(true);
    try {
      await signIn(email, password);
      handleClose();
      setTimeout(() => {
        router.replace(userProfile?.onboardingCompleted ? "/" : "/onboarding");
      }, 200);
    } catch (err) {
      const code = err instanceof Error && "code" in err ? err.code : "";
      const message = err instanceof Error && err.message ? err.message : "Sign in failed — please try again.";
      if (code === "invalid_credentials") {
        setNoAccountFound(true);
        setErrors({ form: message });
      } else {
        setErrors({ form: message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isLoading = loading || submitting;

  return (
    <div className="dialog-backdrop">
      <div className="dialog-panel max-w-sm">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--color-border)]">
          <h2 className="text-lg">Sign in to Escapade</h2>
          <button type="button" aria-label="Close sign in" onClick={handleClose} className="btn-icon">
            <X className="w-4 h-4 text-[var(--color-text-muted)]" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {/* Generic error */}
          {errors.form && !noAccountFound && (
            <div className="alert alert-error">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <p>{errors.form}</p>
            </div>
          )}

          {/* No account found */}
          {noAccountFound && (
            <div className="alert alert-warning flex-col">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <p>No account found with these credentials. Try creating a new account.</p>
              </div>
              <Link
                href={`/signup?email=${encodeURIComponent(email)}`}
                onClick={handleClose}
                className="btn-secondary w-full"
              >
                <UserPlus className="w-4 h-4" /> Create a free account
              </Link>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Email */}
            <div className="space-y-1.5">
              <label className="field-label">Email</label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={e => handleEmailChange(e.target.value)}
                  placeholder="you@example.com"
                  className="input-field pl-10"
                />
              </div>
              {errors.email && (
                <p className="field-error">
                  <AlertCircle className="w-3 h-3" /> {errors.email}
                </p>
              )}
            </div>

            {/* Password */}
            <div className="space-y-1.5">
              <label className="field-label">Password</label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--color-text-muted)]" />
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={e => {
                    setPassword(e.target.value);
                    if (errors.password && e.target.value) setErrors(er => ({ ...er, password: undefined }));
                  }}
                  placeholder="••••••••"
                  className="input-field pl-10 pr-10"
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
                <p className="field-error">
                  <AlertCircle className="w-3 h-3" /> {errors.password}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full py-2.5 rounded-xl bg-[var(--color-primary)] text-[var(--color-primary-button-text)] text-sm font-semibold hover:bg-[var(--color-primary-dark)] transition-colors disabled:opacity-60"
            >
              {isLoading ? "Signing in…" : "Sign in"}
            </button>
          </form>

          <p className="text-center text-sm text-[var(--color-text-secondary)]">
            No account?{" "}
            <Link
              href="/signup"
              onClick={handleClose}
              className="text-[var(--color-primary)] font-semibold hover:underline"
            >
              Sign up free
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
