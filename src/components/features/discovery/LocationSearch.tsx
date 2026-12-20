"use client";

import { useEffect, useState } from "react";
import { MapPin, X } from "lucide-react";
import type { Place } from "@/lib/place-search";

/** Pass `id` to name the field with a visible label instead of its built-in "Location" name. */
export function LocationSearch({ place, onChange, id }: {
  place: Pick<Place, "label"> | null; onChange: (place: Place | null) => void; id?: string;
}) {
  const [text, setText] = useState(place?.label ?? "");
  const [editing, setEditing] = useState(false);
  const [found, setFound] = useState<{ text: string; places: Place[] | null } | null>(null);
  const [active, setActive] = useState(0);
  const typed = text.trim();
  const open = editing && typed.length >= 2;
  const answer = found?.text === typed ? found : null;
  const places = answer?.places ?? [];

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/locations?" + new URLSearchParams({ q: typed }), { signal: controller.signal });
        setFound({ text: typed, places: response.ok ? (await response.json()).places : null });
        setActive(0);
      } catch { if (!controller.signal.aborted) setFound({ text: typed, places: null }); }
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, typed]);

  function choose(next: Place | null) {
    setText(next?.label ?? "");
    setEditing(false);
    onChange(next);
  }

  const message = !answer ? "Looking…" : !answer.places ? "Location search is unavailable. Try again in a minute."
    : !places.length ? "No matching city. Try a city name or a ZIP code." : "";

  return (
    <div className="relative min-w-[220px] flex-1" onBlur={event => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      setEditing(false);
      setText(place?.label ?? "");
    }}>
      <MapPin className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--color-text-muted)]" aria-hidden="true" />
      <input id={id} type="text" role="combobox" aria-label={id ? undefined : "Location"} aria-autocomplete="list" autoComplete="off" maxLength={100}
        aria-expanded={open && places.length > 0} aria-controls="location-options"
        aria-activedescendant={open && places[active] ? "location-" + places[active].id : undefined}
        value={text} placeholder="City or ZIP code" className="input-field rounded-full pl-12 pr-11"
        onChange={event => { setText(event.target.value); setEditing(true); }}
        onFocus={event => event.target.select()}
        onKeyDown={event => {
          if (event.key === "Escape") { setEditing(false); setText(place?.label ?? ""); }
          if (!open || !places.length) return;
          if (event.key === "Enter") { event.preventDefault(); choose(places[active]); }
          const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
          if (step) { event.preventDefault(); setActive((active + step + places.length) % places.length); }
        }} />
      {(place || text) && (
        <button type="button" aria-label="Clear location" onClick={() => choose(null)}
          className="btn-icon absolute right-1 top-1/2 -translate-y-1/2">
          <X className="h-4 w-4" />
        </button>
      )}
      <div className={open ? "card absolute inset-x-0 top-full z-20 mt-2 overflow-hidden p-1.5 shadow-[var(--shadow-lift)]" : "sr-only"}>
        <ul id="location-options" role="listbox" aria-label="Matching cities">
          {open && places.map((option, index) => (
            // Keep focus in the field, so choosing with the mouse does not count as leaving it.
            <li key={option.id} id={"location-" + option.id} role="option" aria-selected={index === active}
              onMouseDown={event => event.preventDefault()} onClick={() => choose(option)} onMouseEnter={() => setActive(index)}
              className="cursor-pointer rounded-xl px-3 py-2.5 text-sm aria-selected:bg-[var(--color-primary-light)]">
              {option.label}
            </li>
          ))}
        </ul>
        <p role="status" className={message ? "px-3 py-2.5 text-sm text-[var(--color-text-secondary)]" : "sr-only"}>
          {open ? message || `${places.length} matching ${places.length === 1 ? "city" : "cities"}` : ""}
        </p>
        {open && <p className="px-3 py-1.5 text-xs text-[var(--color-text-muted)]">
          City data: <a className="underline" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo</a>, GeoNames
        </p>}
      </div>
    </div>
  );
}
