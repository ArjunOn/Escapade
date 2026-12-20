"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertCircle, RefreshCw } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log to console in dev; in prod send to your error tracking service
    console.error("[Escapade Error]", error);
  }, [error]);

  const isAuthError =
    error?.message?.toLowerCase().includes("refresh token") ||
    error?.message?.toLowerCase().includes("session");

  return (
    <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] p-6">
      <div className="max-w-md w-full text-center space-y-5">
        <div className="w-14 h-14 rounded-full tone mx-auto flex items-center justify-center [--tone:var(--color-text-error)]">
          <AlertCircle className="w-7 h-7 text-[var(--color-text-error)]" />
        </div>

        <div>
          <h1 className="page-header mb-2">
            {isAuthError ? "Session expired" : "Something went wrong"}
          </h1>
          <p className="text-sm text-[var(--color-text-secondary)]">
            {isAuthError
              ? "Your login session has expired. Please sign in again."
              : "An unexpected error occurred. Try refreshing the page."}
          </p>
        </div>

        <div className="flex gap-3 justify-center">
          {isAuthError ? (
            <Link
              href="/login"
              className="btn-primary"
            >
              Sign in again
            </Link>
          ) : (
            <button
              onClick={reset}
              className="btn-primary"
            >
              <RefreshCw className="w-4 h-4" /> Try again
            </button>
          )}
          <Link
            href="/"
            className="btn-ghost"
          >
            Go home
          </Link>
        </div>

        {process.env.NODE_ENV === "development" && (
          <details className="text-left mt-4">
            <summary className="text-xs text-[var(--color-text-muted)] cursor-pointer">
              Error details (dev only)
            </summary>
            <pre className="mt-2 text-xs bg-[var(--color-bg-alt)] p-3 rounded-xl overflow-auto text-[var(--color-text-error)]">
              {error.message}
              {error.stack && "\n\n" + error.stack}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}
