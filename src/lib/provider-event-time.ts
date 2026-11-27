const timestamp = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

function parseProviderInstant(value: unknown) {
  const day = typeof value === "string" ? timestamp.exec(value)?.[1] : undefined;
  if (!day) return null;
  const calendarDate = new Date(day);
  const instant = new Date(value as string);
  if (!Number.isFinite(+instant) || !Number.isFinite(+calendarDate) ||
      calendarDate.toISOString().slice(0, 10) !== day) return null;
  return instant;
}

export function parseProviderEventTimes(start: unknown, end: unknown) {
  const startsAt = parseProviderInstant(start);
  if (!startsAt) return null;
  if (end === undefined || end === null) return { startDateTime: startsAt, endDateTime: null };
  const endsAt = parseProviderInstant(end);
  return endsAt && endsAt > startsAt ? { startDateTime: startsAt, endDateTime: endsAt } : null;
}
