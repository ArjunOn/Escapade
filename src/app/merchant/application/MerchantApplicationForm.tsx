"use client";

import { useEffect, useState, type FormEvent } from "react";
import { MerchantListingDrafts } from "./MerchantListingDrafts";

type Application = { businessName: string; status: "PENDING" | "APPROVED" | "DECLINED" };
const labels = { PENDING: "Pending review", APPROVED: "Approved", DECLINED: "Declined" } as const;
const endpoint = "/api/v1/merchant/application";

export function MerchantApplicationForm({ subject, draftsEnabled, publicationEnabled, referralsEnabled }: { subject: string; draftsEnabled: boolean; publicationEnabled: boolean; referralsEnabled: boolean }) {
  const [application, setApplication] = useState<Application | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { headers: { "X-Escapade-Subject": subject }, signal: controller.signal, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error();
        const data: { application: Application | null } = await response.json();
        if (controller.signal.aborted) return;
        setApplication(data.application);
        setReady(true);
      }).catch(() => { if (!controller.signal.aborted) setError("Could not load your application. Reload to try again."); });
    return () => controller.abort();
  }, [subject]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || application || busy || !name.trim()) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(endpoint, { method: "POST",
        headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ businessName: name, confirmed: true }),
      });
      if (!response.ok) throw new Error();
      const data: { application: Application } = await response.json();
      setApplication(data.application);
    } catch { setError("Could not confirm your submission. Retry with the same name or reload to check the status."); }
    finally { setBusy(false); }
  }

  return <section className="mx-auto max-w-xl space-y-4 px-4 py-6" aria-labelledby="merchant-application-heading">
    <h1 id="merchant-application-heading" className="text-2xl font-semibold">Merchant application</h1>
    {error && <p role="alert">{error}</p>}
    {!ready && !error && <p role="status">Loading application…</p>}
    {application && <div className="card space-y-2 p-4">
      <h2 className="font-semibold">{application.businessName}</h2>
      <p role="status">{labels[application.status]}</p>
    </div>}
    {draftsEnabled && application?.status === "APPROVED" && <MerchantListingDrafts subject={subject} publicationEnabled={publicationEnabled} referralsEnabled={referralsEnabled} />}
    {ready && !application && <form onSubmit={submit} className="space-y-3">
      <label className="block text-sm">Business name
        <input className="block w-full rounded border px-2 py-1" required maxLength={120}
          disabled={busy} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <button type="submit" className="btn-primary" disabled={busy || !name.trim()}>Submit merchant application</button>
    </form>}
  </section>;
}
