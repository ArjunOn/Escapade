function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function text(value: unknown, maximum: number) {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed.length <= maximum ? trimmed : undefined;
}

function deadline(value: unknown) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)) return undefined;
  const day = value.slice(0, 10);
  const calendar = new Date(day);
  const instant = new Date(value);
  if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 10) !== day) return undefined;
  return Number.isFinite(instant.getTime()) ? instant : undefined;
}

export function parseGoalCreate(value: unknown) {
  const body = record(value);
  if (!body) return null;

  const title = text(body.title, 160);
  const unit = text(body.unit, 40);
  const { type, targetValue, syncedCompletion } = body;
  const description = body.description == null || body.description === "" ? null : text(body.description, 2000);
  const category = body.category == null || body.category === "" ? null : text(body.category, 80);
  const due = deadline(body.deadline);

  if (!title || !unit || (type !== "short_term" && type !== "long_term") ||
      typeof targetValue !== "number" || !Number.isFinite(targetValue) || targetValue <= 0 ||
      description === undefined || category === undefined || due === undefined) return null;

  if (syncedCompletion !== undefined && (typeof syncedCompletion !== "boolean" ||
      (syncedCompletion && unit !== "check-ins"))) return null;
  return { title, unit, type, targetValue, description, category, deadline: due,
    ...(syncedCompletion === true && { syncedCompletion: true }) };

}

export function parseGoalPatch(value: unknown) {
  const body = record(value);
  if (!body) return null;

  const { currentValue, status, expectedCurrentValue } = body;
  const title = text(body.title, 160);
  const due = deadline(body.deadline);
  if ((body.title !== undefined && !title) || due === undefined ||
      (currentValue !== undefined && (typeof currentValue !== "number" || !Number.isFinite(currentValue) || currentValue < 0)) ||
      (expectedCurrentValue !== undefined && (currentValue === undefined || typeof expectedCurrentValue !== "number" ||
        !Number.isFinite(expectedCurrentValue) || expectedCurrentValue < 0)) ||
      (status !== undefined && status !== "active" && status !== "completed" && status !== "abandoned")) return null;
  if (title === undefined && currentValue === undefined && status === undefined && body.deadline === undefined) return null;

  return {
    ...(title !== undefined && { title }),
    ...(currentValue !== undefined && { currentValue }),
    ...(expectedCurrentValue !== undefined && { expectedCurrentValue }),
    ...(status !== undefined && { status }),
    ...(body.deadline !== undefined && { deadline: due }),
  };
}

export function parseProfilePatch(value: unknown) {
  const name = text(record(value)?.name, 120);
  return name ? { name } : null;
}
