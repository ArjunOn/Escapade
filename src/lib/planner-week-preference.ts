"use client";

import { addDays, startOfWeek } from "date-fns";
import { useMemo, useSyncExternalStore } from "react";

const key = "escapade-planner-week-start";
const changed = "escapade-planner-week-start-changed";
type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const weekdays: Weekday[] = [0, 1, 2, 3, 4, 5, 6];

function readWeekStart(): Weekday {
  const value = localStorage.getItem(key);
  return value !== null && /^[0-6]$/.test(value) ? Number(value) as Weekday : 1;
}

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(changed, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(changed, listener);
  };
}

export function usePlannerWeekStart() {
  return useSyncExternalStore<Weekday>(subscribe, readWeekStart, () => 1);
}

export function setPlannerWeekStart(value: string) {
  localStorage.setItem(key, value);
  window.dispatchEvent(new Event(changed));
}

export function useCurrentPlannerWeek() {
  const weekStartsOn = usePlannerWeekStart();
  const start = +startOfWeek(new Date(), { weekStartsOn });
  return useMemo(() => {
    const from = new Date(start);
    return { from, to: addDays(from, 7) };
  }, [start]);
}
