"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Sun, Moon } from "lucide-react";

const themeKey = "escapade-theme";
const themeChanged = "escapade-theme-changed";
const colorScheme = "(prefers-color-scheme: dark)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(colorScheme);
  media.addEventListener("change", onChange);
  window.addEventListener("storage", onChange);
  window.addEventListener(themeChanged, onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("storage", onChange);
    window.removeEventListener(themeChanged, onChange);
  };
}

/** Saves a theme choice, or forgets it to follow the device again, and tells every toggle on the page. */
export function saveTheme(theme: "dark" | "light" | null) {
  if (theme) localStorage.setItem(themeKey, theme); else localStorage.removeItem(themeKey);
  window.dispatchEvent(new Event(themeChanged));
}

function getDark() {
  const saved = localStorage.getItem(themeKey);
  return saved ? saved === "dark" : window.matchMedia(colorScheme).matches;
}

export function DarkModeToggle() {
  const dark = useSyncExternalStore(subscribe, getDark, () => false);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  }, [dark]);

  function toggle() {
    saveTheme(dark ? "light" : "dark");
  }

  return (
    <button
      onClick={toggle}
      className="btn-icon"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark
        ? <Sun className="w-5 h-5" />
        : <Moon className="w-5 h-5" />
      }
    </button>
  );
}
