"use client";

import { useRef, useState } from "react";
import { useAppStore } from "@/lib/store";
import { readBrowserAccountExport } from "@/lib/browser-account-export";
import { jsonStream } from "@/lib/json-stream";
import { clearPendingAccountQueue } from "@/lib/planner-offline";

const endpoint = "/api/v1/account/deletion-request";
type PendingRequest = { id: string };

export function AccountDeletionRequest({ subject, verifiedEmail }: { subject: string; verifiedEmail?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<PendingRequest | null | undefined>();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = useRef<string | null>(null);
  const clearLocalAccount = useAppStore(state => state.clearLocalAccount);
  const [confirmLocalClear, setConfirmLocalClear] = useState(false);
  const [localMessage, setLocalMessage] = useState("");
  const [exportingLocal, setExportingLocal] = useState(false);

  async function downloadLocalData() {
    setExportingLocal(true);
    setLocalMessage("");
    try {
      const archive = await readBrowserAccountExport(useAppStore.getState, subject, verifiedEmail);
      if (!archive) throw new Error("Local session changed");
      const file = await new Response(jsonStream(archive), { headers: { "Content-Type": "application/json" } }).blob();
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "escapade-browser-data.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setLocalMessage("Could not download your browser data. Reopen the planner and try again.");
    } finally {
      setExportingLocal(false);
    }
  }

  async function clearLocalData() {
    try {
      if (useAppStore.getState().currentSubject !== subject) throw new Error("Local session changed");
      await clearPendingAccountQueue(subject);
      if (!clearLocalAccount(subject, verifiedEmail)) throw new Error("Local session changed");
      setConfirmLocalClear(false);
      setLocalMessage("Your local profile, planner history, and queued changes were cleared from this browser.");
    } catch {
      setLocalMessage("Could not clear your local data. Reopen the planner and try again.");
    }
  }

  async function send(method: "GET" | "POST" | "DELETE", id?: string) {
    const headers = { "X-Escapade-Subject": subject };
    return fetch(endpoint, { method, headers: id ? { ...headers, "Content-Type": "application/json" } : headers,
      cache: "no-store", ...(id && { body: JSON.stringify({ id, ...(method === "POST" && { confirmed: true }) }) }) });
  }

  async function readRequest() {
    const response = await send("GET");
    if (!response.ok) throw new Error("Request status unavailable");
    const payload: { request: PendingRequest | null } = await response.json();
    setPending(payload.request);
    return payload.request;
  }

  async function act(method: "GET" | "POST" | "DELETE") {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (method === "GET") {
        await readRequest();
        return;
      }
      const id = method === "POST" ? (attempt.current ??= crypto.randomUUID()) : pending?.id;
      if (!id) return;
      const response = await send(method, id);
      if (method === "POST" && response.status === 409) {
        const current = await readRequest();
        attempt.current = null;
        setConfirming(false);
        if (!current) setError("That request is no longer pending. You can start a new request.");
        return;
      }
      if (!response.ok) throw new Error("Request update unavailable");
      if (method === "DELETE") setPending(null);
      else setPending((await response.json()).request);
      attempt.current = null;
      setConfirming(false);
    } catch {
      setError(method === "GET" ? "Could not load the deletion request. Try again when connected."
        : "Could not confirm the update. Try again when connected.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="card space-y-3 p-4" aria-label="Account privacy">
    <h2 className="text-sm font-semibold">Account privacy</h2>
    {!open && <button type="button" className="btn-secondary" onClick={() => { setOpen(true); void act("GET"); }}>
      Manage account deletion request
    </button>}
    {open && <>
      <p className="text-sm">Submitting a request records it for review. Your account remains active while the request is pending.</p>
      {pending === undefined && <button type="button" className="btn-secondary" disabled={busy}
        onClick={() => void act("GET")}>Refresh request status</button>}
      {pending && <>
        <p role="status">Account deletion request pending.</p>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => void act("DELETE")}>Withdraw deletion request</button>
      </>}
      {pending === null && (confirming ? <>
        <p className="text-sm">Confirm that you want to request deletion of this account and its personal data.</p>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => void act("POST")}>Confirm deletion request</button>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => setConfirming(false)}>Back</button>
      </> : <>
        <p role="status">No account deletion request is pending.</p>
        <button type="button" className="btn-secondary" disabled={busy}
          onClick={() => setConfirming(true)}>Request account deletion</button>
      </>)}
      {busy && <p role="status">Updating request status…</p>}
      {error && <p role="alert">{error}</p>}
    </>}
    <button type="button" className="btn-secondary" disabled={exportingLocal}
      onClick={() => void downloadLocalData()}>Download data stored in this browser</button>
    {confirmLocalClear ? <div className="space-y-2">
      <p className="text-sm">This clears your local profile, activities, expenses, journal, and queued planner changes from this browser. Close other Escapade tabs first.</p>
      <button type="button" className="btn-secondary" onClick={() => void clearLocalData()}>Confirm clear local data</button>
      <button type="button" className="btn-secondary" onClick={() => setConfirmLocalClear(false)}>Keep local data</button>
    </div> : <button type="button" className="btn-secondary" onClick={() => setConfirmLocalClear(true)}>
      Clear this browser’s local profile and history
    </button>}
    {localMessage && <p role="status">{localMessage}</p>}
  </section>;
}
