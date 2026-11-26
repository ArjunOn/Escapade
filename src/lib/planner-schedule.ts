export const DEFAULT_ACTIVITY_MINUTES = 60;

type ScheduledActivity = {
  date: string;
  startTime: string;
  durationMinutes?: number;
};

function interval(activity: ScheduledActivity) {
  const { date, startTime, durationMinutes = DEFAULT_ACTIVITY_MINUTES } = activity;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(startTime) ||
      !Number.isSafeInteger(durationMinutes) || durationMinutes <= 0) return null;

  // Use UTC as an arithmetic calendar for the planner's existing wall-clock fields.
  const start = Date.parse(date + "T" + startTime + ":00Z");
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== date) return null;
  const end = start + durationMinutes * 60_000;
  return Number.isFinite(new Date(end).getTime()) ? { start, end } : null;
}

export function validateActivitySlot(candidate: ScheduledActivity, existing: ScheduledActivity[]) {
  const proposed = interval(candidate);
  if (!proposed) return "Enter a valid date, start time, and positive duration.";

  for (const activity of existing) {
    const booked = interval(activity);
    if (booked && proposed.start < booked.end && booked.start < proposed.end) {
      return "This activity overlaps another activity in your planner.";
    }
  }

  return null;
}
