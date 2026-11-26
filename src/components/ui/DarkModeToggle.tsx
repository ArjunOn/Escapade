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
    localStorage.setItem(themeKey, dark ? "light" : "dark");
    window.dispatchEvent(new Event(themeChanged));
  }

  return (
    <button
      onClick={toggle}
      className="p-2 rounded-full hover:bg-[var(--color-bg-alt)] transition-colors"
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
    >
      {dark
        ? <Sun className="w-4 h-4 text-[var(--color-text-secondary)]" />
        : <Moon className="w-4 h-4 text-[var(--color-text-secondary)]" />
      }
    </button>
  );
}
