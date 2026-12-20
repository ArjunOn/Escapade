"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Brand } from "@/components/layout/Brand";
import { createRecoveryClient } from "@/lib/supabase/client";
import { validatePassword } from "@/lib/validation";

export default function ResetPasswordPage() {
  const client = useRef<ReturnType<typeof createRecoveryClient>>(null);
  const [status, setStatus] = useState<"checking" | "invalid" | "ready" | "saving" | "done">("checking");
  const [error, setError] = useState("");
  const exchange = useRef<Promise<Awaited<ReturnType<ReturnType<typeof createRecoveryClient>["auth"]["exchangeCodeForSession"]>>>>(null);

  useEffect(() => {
    // The isolated client consumes the PKCE verifier from the reset request.
    const query = new URLSearchParams(window.location.search);
    const code = query.get("code");
    if (!code) {
      setStatus("invalid");
      return;
    }
    let active = true;
    const recovery = client.current ??= createRecoveryClient();
    exchange.current ??= recovery.auth.exchangeCodeForSession(code);
    void exchange.current.then(({ data, error }) => {
      if (!active) return;
      window.history.replaceState(window.history.state, "", "/reset-password");
      setStatus(data.session && !error ? "ready" : "invalid");
    }).catch(() => { if (active) setStatus("invalid"); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const recovery = client.current;
    if (!recovery || status !== "ready") return;
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") ?? "");
    const validation = validatePassword(password);
    if (!validation.valid || password !== fields.get("confirmation")) {
      setError(validation.error ?? "Passwords do not match.");
      return;
    }
    setError("");
    setStatus("saving");
    try {
      const { error } = await recovery.auth.updateUser({ password });
      if (error) throw error;
    } catch {
      setError("Could not update your password. Try again or request a new reset link.");
      setStatus("ready");
      return;
    }
    await recovery.auth.signOut({ scope: "local" }).catch(() => undefined);
    setStatus("done");
  }

  return <main className="mx-auto max-w-md space-y-5 px-5 py-12">
    <Brand />
    <h1 className="page-header">Reset password</h1>
    {status === "checking" && <p role="status">Checking your reset link…</p>}
    {status === "invalid" && <p role="alert" className="alert alert-warning">This reset link is unavailable. Request a new link from sign-in.</p>}
    {status === "done" && <p role="status" className="alert alert-success">Password updated. You can now sign in.</p>}
    {(status === "ready" || status === "saving") && <form className="space-y-3" onSubmit={submit}>
      <fieldset className="space-y-3" disabled={status === "saving"}>
        <label className="block text-sm font-semibold">New password
          <input className="input-field mt-1.5" name="password" type="password" autoComplete="new-password" required />
        </label>
        <label className="block text-sm font-semibold">Confirm new password
          <input className="input-field mt-1.5" name="confirmation" type="password" autoComplete="new-password" required />
        </label>
        <button className="btn-primary" type="submit">Update password</button>
      </fieldset>
    </form>}
    {error && <p role="alert" className="alert alert-error">{error}</p>}
    <Link href="/login" className="link inline-block">Back to sign-in</Link>
  </main>;
}
