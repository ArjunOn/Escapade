"use client";

import { useEffect, useState } from "react";

const endpoint = "/api/v1/planner/devices";
type Status = { required: boolean; currentDeviceId: string | null; devices: { id: string; createdAt: string }[] };

export function PlannerSyncDevices({ subject, onEnrolled }: { subject: string; onEnrolled: () => void }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal, headers: { "X-Escapade-Subject": subject }, cache: "no-store" })
      .then(async response => {
        if (!response.ok) throw new Error("Sync status unavailable");
        const data: Status = await response.json();
        if (!controller.signal.aborted) setStatus(data);
      })
      .catch(() => { if (!controller.signal.aborted && navigator.onLine) setError("Could not check sync devices."); });
    return () => controller.abort();
  }, [subject, revision]);

  async function change(method: "POST" | "DELETE", id?: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method, headers: { "X-Escapade-Subject": subject, "Content-Type": "application/json" },
        body: id ? JSON.stringify({ id }) : undefined,
      });
      if (!response.ok) throw new Error("Sync device update failed");
      setRevision(value => value + 1);
      if (method === "POST") onEnrolled();
    } catch { setError("Could not update sync devices. Try again when connected."); }
    finally { setBusy(false); }
  }

  if (!status?.required && !error) return null;
  return <details className="space-y-2 border-t border-[var(--color-border)] pt-3 text-sm">
    <summary className="cursor-pointer font-medium">Planner sync devices</summary>
    {error && <p role="alert">{error}</p>}
    {status?.required && <>
      <p>{status.currentDeviceId ? "This browser can sync queued changes." : "Authorize this browser to sync queued changes."}</p>
      {!status.currentDeviceId && <button type="button" className="btn-secondary" disabled={busy}
        onClick={() => void change("POST")}>Authorize this browser</button>}
      <ul className="space-y-1">{status.devices.map(device => <li key={device.id} className="flex items-center gap-2">
        <span>{device.id === status.currentDeviceId ? "This browser" : "Browser " + device.id.slice(-8)}
          {" · "}{device.createdAt.slice(0, 10)} UTC</span>
        <button type="button" className="btn-secondary" disabled={busy}
          aria-label={device.id === status.currentDeviceId ? "Revoke this browser" : "Revoke browser " + device.id.slice(-8)}
          onClick={() => void change("DELETE", device.id)}>Revoke</button>
      </li>)}</ul>
    </>}
  </details>;
}
