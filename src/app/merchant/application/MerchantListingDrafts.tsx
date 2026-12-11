"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

type Draft = { id: string; title: string; description: string; referralUrl: string | null; revision: number; submittedRevision: number | null;
  publishedAt: string | null; publicationVersion: number; reviewDecision: "APPROVED" | "DECLINED" | null };
type Page = { drafts: Draft[]; nextCursor: string | null };
const endpoint = "/api/v1/merchant/listing-drafts";

async function readDrafts(subject: string, after?: string, signal?: AbortSignal): Promise<Page> {
  const response = await fetch(endpoint + (after ? "?after=" + encodeURIComponent(after) : ""), {
    headers: { "X-Escapade-Subject": subject }, cache: "no-store", signal,
  });
  if (!response.ok) throw new Error();
  return response.json();
}

export function MerchantListingDrafts({ subject, publicationEnabled, referralsEnabled }: { subject: string; publicationEnabled: boolean; referralsEnabled: boolean }) {
  const [page, setPage] = useState<Page | null>(null);
  const [busy, setBusy] = useState(false);
  const [publication, setPublication] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const retry = useRef<{ key: string; operationId: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    readDrafts(subject, undefined, controller.signal).then(result => {
      if (!controller.signal.aborted) setPage(result);
    }).catch(() => { if (!controller.signal.aborted) setError("Could not load your listing drafts. Reload to try again."); });
    return () => controller.abort();
  }, [subject]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!page || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const input = { title: String(fields.get("title") ?? "").trim(), description: String(fields.get("description") ?? "").trim() };
    if (!input.title || !input.description) {
      setError("Enter a title and description.");
      return;
    }
    const referralUrl = String(fields.get("referralUrl") ?? "").trim() || null;
    const changes = editing ? { ...input, referralUrl, id: editing.id, expectedRevision: editing.revision } : { ...input, referralUrl };
    const key = JSON.stringify(changes);
    if (retry.current?.key !== key) retry.current = { key, operationId: crypto.randomUUID() };
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: editing ? "PATCH" : "POST", headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ ...changes, operationId: retry.current.operationId }),
      });
      if (editing && (response.status === 409 || response.status === 404)) {
        setPage(await readDrafts(subject));
        setError("This draft changed. Copy your edits if needed, then reopen the latest draft.");
        return;
      }
      if (response.status === 400 && referralUrl) {
        setError("Check the title, description, and website URL. Use an approved HTTPS address without query parameters or a fragment.");
        return;
      }
      if (!response.ok) throw new Error();
      setPage(await readDrafts(subject));
      form.reset();
      retry.current = null;
      setEditing(null);
      setMessage(editing ? "Listing draft updated." : "Listing draft saved.");
    } catch { setError("Could not verify the draft save. Retry with the same title and description."); }
    finally { setBusy(false); }
  }

  async function submitForReview(draft: Draft) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "submit", id: draft.id, expectedRevision: draft.revision, confirmed: true }),
      });
      if (response.status === 409 || response.status === 404) {
        setPage(await readDrafts(subject));
        setSubmitting(null);
        setError("This draft changed. Review the current version before submitting.");
        return;
      }
      if (!response.ok) throw new Error();
      const { draft: submitted } = await response.json() as { draft: Draft };
      setPage(old => old && { ...old, drafts: old.drafts.map(item => item.id === draft.id ? submitted : item) });
      setSubmitting(null);
      setMessage("Listing draft submitted for internal review.");
    } catch { setError("Could not verify submission. Retry or reload the page."); }
    finally { setBusy(false); }
  }

  async function changePublication(draft: Draft) {
    if (busy) return;
    const published = draft.publishedAt === null;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH", headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "publication", id: draft.id, revision: draft.revision,
          version: draft.publicationVersion, published, confirmed: true }),
      });
      if (response.status === 409 || response.status === 404) {
        setPage(await readDrafts(subject));
        setPublication(null);
        setError("This listing changed. Check its current status before trying again.");
        return;
      }
      if (!response.ok) throw new Error();
      const { draft: saved } = await response.json() as { draft: Draft };
      setPage(old => old && { ...old, drafts: old.drafts.map(item => item.id === draft.id ? saved : item) });
      setPublication(null);
      setMessage(published ? "Listing published to the catalog cohort." : "Listing unpublished.");
    } catch { setError("Could not verify the publication change. Retry or reload the page."); }
    finally { setBusy(false); }
  }

  async function withdraw(id: string) {
    if (busy) return;
    setBusy(true); setError(""); setMessage("");
    try {
      const response = await fetch(endpoint, {
        method: "DELETE", headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: JSON.stringify({ id, confirmed: true }),
      });
      if (!response.ok) throw new Error();
      setPage(old => old && { ...old, drafts: old.drafts.filter(draft => draft.id !== id) });
      setRemoving(null);
      setMessage("Listing draft withdrawn.");
    } catch { setError("Could not verify withdrawal. Retry or reload the page."); }
    finally { setBusy(false); }
  }

  async function more() {
    if (!page?.nextCursor || busy) return;
    setBusy(true); setError("");
    try {
      const next = await readDrafts(subject, page.nextCursor);
      setPage({ drafts: [...page.drafts, ...next.drafts], nextCursor: next.nextCursor });
    } catch { setError("Could not load more listing drafts."); }
    finally { setBusy(false); }
  }

  return <section className="card space-y-4 p-4" aria-labelledby="merchant-listing-drafts-heading">
    <h2 id="merchant-listing-drafts-heading" className="font-semibold">Private listing drafts</h2>
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
    {!page && !error && <p role="status">Loading listing drafts…</p>}
    {page && !page.drafts.length && <p>No listing drafts.</p>}
    {page && page.drafts.length > 0 && <ul className="space-y-3">
      {page.drafts.map(draft => <li className="space-y-2 border-b pb-3" key={draft.id}>
        <h3 className="font-medium">{draft.title}</h3>
        <p className="whitespace-pre-wrap">{draft.description}</p>
        {draft.referralUrl && <p className="break-all">{draft.referralUrl}</p>}
        {draft.submittedRevision === draft.revision && <p>{draft.reviewDecision === "APPROVED" ? "Approved in internal review" :
          draft.reviewDecision === "DECLINED" ? "Declined in internal review" : "Submitted for internal review"}</p>}
        {publicationEnabled && draft.publishedAt && <p>Published to the catalog cohort</p>}
        {publication === draft.id ? <>
          <p>{draft.publishedAt ? "Remove this listing from the catalog?" : "Share this approved revision with the catalog cohort?"}</p>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void changePublication(draft)}>
            {draft.publishedAt ? "Confirm unpublish" : "Confirm publication"}
          </button>
          <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setPublication(null)}>Cancel publication change</button>
        </> : submitting === draft.id ? <>
          <p>Submit this version for internal review? Editing the draft will require a new submission.</p>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void submitForReview(draft)}>Confirm review submission</button>
          <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setSubmitting(null)}>Cancel submission</button>
        </> : removing === draft.id ? <>
          <p>Withdrawal erases the title and description.</p>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void withdraw(draft.id)}>Confirm withdrawal</button>
          <button type="button" className="btn-secondary ml-2" disabled={busy} onClick={() => setRemoving(null)}>Keep listing draft</button>
        </> : <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={busy || editing !== null || submitting !== null || removing !== null || publication !== null}
            onClick={() => { setEditing(draft); setError(""); setMessage(""); }}>Edit listing draft</button>
          <button type="button" className="btn-secondary" disabled={busy || editing !== null || submitting !== null || removing !== null || publication !== null}
            onClick={() => setRemoving(draft.id)}>Withdraw listing draft</button>
          {publicationEnabled && draft.reviewDecision === "APPROVED" && <button type="button" className="btn-secondary"
            disabled={busy || editing !== null || submitting !== null || removing !== null || publication !== null}
            onClick={() => { setPublication(draft.id); setError(""); setMessage(""); }}>
            {draft.publishedAt ? "Unpublish listing" : "Publish listing"}
          </button>}
          {draft.submittedRevision !== draft.revision && <button type="button" className="btn-secondary"
            disabled={busy || editing !== null || submitting !== null || removing !== null || publication !== null}
            onClick={() => { setSubmitting(draft.id); setError(""); setMessage(""); }}>Submit for review</button>}
        </div>}
      </li>)}
    </ul>}
    {page?.nextCursor && <button type="button" className="btn-secondary" disabled={busy} onClick={() => void more()}>Load more drafts</button>}
    {editing?.publishedAt && <p>Saving an edit removes the current listing from the catalog and requires a new review.</p>}
    {page && <form key={editing?.id ?? "new"} onSubmit={create} className="space-y-2">
      <fieldset className="space-y-2" disabled={busy}>
        <label className="block text-sm">Listing title<input name="title" className="block w-full rounded border px-2 py-1"
          maxLength={120} defaultValue={editing?.title} required /></label>
        <label className="block text-sm">Listing description<textarea name="description" className="block w-full rounded border px-2 py-1"
          maxLength={2000} defaultValue={editing?.description} required /></label>
        {referralsEnabled && <label className="block text-sm">Merchant website URL (optional)
          <input name="referralUrl" type="url" maxLength={1024} defaultValue={editing?.referralUrl ?? ""}
            className="block w-full rounded border px-2 py-1" />
        </label>}
        <button type="submit" className="btn-primary">{editing ? "Save listing changes" : "Save listing draft"}</button>
        {editing && <button type="button" className="btn-secondary ml-2" onClick={() => { setEditing(null); setError(""); }}>Cancel listing edit</button>}
      </fieldset>
    </form>}
  </section>;
}
