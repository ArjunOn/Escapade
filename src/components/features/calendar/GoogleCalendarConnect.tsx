"use client";

import { useState, useEffect, useCallback } from "react";
import { Calendar, RefreshCw, X, AlertCircle, CheckCircle2 } from "lucide-react";

const CLIENT_ID    = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "";
const SCOPES       = "https://www.googleapis.com/auth/calendar.readonly";
const STORAGE_KEY  = "esc_gcal_token";
const EXPIRY_KEY   = "esc_gcal_expiry";

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;        // YYYY-MM-DD
  startTime: string;   // HH:mm
  endTime: string;     // HH:mm
  location: string | null;
  description: string | null;
  isAllDay: boolean;
  htmlLink: string;
  source: "google_calendar";
}

interface Props {
  onEventsLoaded: (events: CalendarEvent[]) => void;
  onDisconnect: () => void;
}

declare global {
  interface Window {
    google?: any;
  }
}

export function GoogleCalendarConnect({ onEventsLoaded, onDisconnect }: Props) {
  const [status, setStatus]     = useState<"idle" | "loading" | "connected" | "error">("idle");
  const [errMsg, setErrMsg]     = useState("");
  const [eventCount, setCount]  = useState(0);
  const [scriptReady, setReady] = useState(false);

  // Load Google Identity Services script once
  useEffect(() => {
    if (!CLIENT_ID) { console.warn("[GCal] NEXT_PUBLIC_GOOGLE_CLIENT_ID not set"); return; }
    if (document.getElementById("gis-script")) { setReady(true); return; }
    const script  = document.createElement("script");
    script.id     = "gis-script";
    script.src    = "https://accounts.google.com/gsi/client";
    script.async  = true;
    script.defer  = true;
    script.onload = () => setReady(true);
    document.head.appendChild(script);
  }, []);

  // On mount, check if we already have a valid token stored
  const fetchWithToken = useCallback(async (token: string) => {
    setStatus("loading");
    try {
      const res = await fetch(`/api/calendar?token=${encodeURIComponent(token)}&days=30`);
      if (!res.ok) {
        // Token expired — clear and reset
        localStorage.removeItem(STORAGE_KEY);
        localStorage.removeItem(EXPIRY_KEY);
        setStatus("idle");
        return;
      }
      const data = await res.json();
      onEventsLoaded(data.events || []);
      setCount((data.events || []).length);
      setStatus("connected");
    } catch {
      setStatus("error");
      setErrMsg("Could not reach Google Calendar API");
    }
  }, [onEventsLoaded]);

  useEffect(() => {
    const token  = localStorage.getItem(STORAGE_KEY);
    const expiry = localStorage.getItem(EXPIRY_KEY);
    if (token && expiry && Date.now() < parseInt(expiry)) {
      fetchWithToken(token);
    }
  }, [fetchWithToken]);

  const connect = () => {
    if (!CLIENT_ID) {
      setStatus("error");
      setErrMsg("Google Client ID not configured. Add NEXT_PUBLIC_GOOGLE_CLIENT_ID to .env.local.");
      return;
    }
    if (!scriptReady || !window.google) {
      setStatus("error");
      setErrMsg("Google Identity Services not loaded yet. Try again in a moment.");
      return;
    }

    setStatus("loading");
    window.google.accounts.oauth2
      .initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPES,
        callback: async (tokenResponse: any) => {
          if (tokenResponse.error) {
            setStatus("error");
            setErrMsg(tokenResponse.error_description || tokenResponse.error);
            return;
          }
          const token  = tokenResponse.access_token;
          const expiry = Date.now() + (tokenResponse.expires_in || 3600) * 1000;
          localStorage.setItem(STORAGE_KEY, token);
          localStorage.setItem(EXPIRY_KEY, String(expiry));
          await fetchWithToken(token);
        },
      })
      .requestAccessToken({ prompt: "consent" });
  };

  const disconnect = () => {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(EXPIRY_KEY);
    setStatus("idle");
    setCount(0);
    onDisconnect();
  };

  const refresh = () => {
    const token = localStorage.getItem(STORAGE_KEY);
    if (token) fetchWithToken(token);
  };

  if (!CLIENT_ID) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs dark:bg-amber-900/20 dark:border-amber-800 dark:text-amber-400">
        <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
        <span>Google Calendar: set <code className="font-mono">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> in .env.local</span>
      </div>
    );
  }

  if (status === "connected") {
    return (
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-green-50 border border-green-200 text-green-700 text-xs dark:bg-green-900/20 dark:border-green-700 dark:text-green-400">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Google Calendar · {eventCount} events</span>
        </div>
        <button onClick={refresh} title="Refresh calendar" className="p-1.5 rounded-lg hover:bg-[var(--color-bg-alt)] text-[var(--color-text-muted)] transition-colors">
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <button onClick={disconnect} title="Disconnect calendar" className="p-1.5 rounded-lg hover:bg-[var(--color-bg-alt)] text-[var(--color-text-muted)] transition-colors">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <button
        onClick={connect}
        disabled={status === "loading"}
        className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--color-border)] bg-white text-[var(--color-text-primary)] text-xs font-medium hover:bg-[var(--color-bg-alt)] transition-colors disabled:opacity-50 shadow-sm dark:bg-[var(--color-surface)]"
      >
        {status === "loading" ? (
          <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-500" />
        ) : (
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
        )}
        Connect Google Calendar
      </button>
      {status === "error" && (
        <p className="text-xs text-red-500 flex items-center gap-1">
          <AlertCircle className="w-3 h-3 flex-shrink-0" />{errMsg}
        </p>
      )}
    </div>
  );
}
