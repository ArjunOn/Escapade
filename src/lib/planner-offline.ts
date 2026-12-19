import { isTravelMode } from "./planner-travel-mode.ts";

export type QueuedPlannerSlot = {
  subject: string;
  operationId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  customActivityId?: string;
  catalogEventId?: string;
  lat?: number;
  lng?: number;
};

export type QueuedAvailability = {
  kind: "availability";
  version: 1;
  subject: string;
  operationId: string;
  expectedRevision: number;
  availability: { timeZone: string; windows: { dayOfWeek: number; startHour: number; endHour: number }[] };
  conflict?: string;
};

export type AvailabilityState = {
  availability: QueuedAvailability["availability"] | null;
  revision: number;
};

export type QueuedPreferences = {
  kind: "preferences";
  version: 1;
  subject: string;
  operationId: string;
  expectedRevision: number;
  preferences: { interests: string[]; vibes: string[]; travelMode: string };
  conflict?: string;
};

export type PlannerPreferencesState = {
  preferences: QueuedPreferences["preferences"] | null;
  revision: number;
};

export type QueuedGoalProgress = {
  kind: "goal-progress";
  version: 1;
  subject: string;
  operationId: string;
  goalId: string;
  expectedCurrentValue: number;
  currentValue: number;
  status: "active" | "completed";
  conflict?: string;
};

export type GoalProgressState = { goalId: string; currentValue: number; status: "active" | "completed" | "abandoned" };

export type AvailabilityReplayResult = { status: "saved"; state: AvailabilityState } | "pending" | "session_changed" | "rejected" | {
  status: "conflict";
  state: AvailabilityState | null;
  message: string;
};
export type PreferencesReplayResult = { status: "saved"; state: PlannerPreferencesState } | "pending" | "session_changed" | "rejected" | {
  status: "conflict";
  state: PlannerPreferencesState | null;
  message: string;
};
export type GoalProgressReplayResult = { status: "saved"; state: GoalProgressState } | "pending" | "session_changed" | "rejected" | {
  status: "conflict";
  state: GoalProgressState | null;
  message: string;
};

const maxSettingsRevision = 2_147_483_647;

function validQueueIdentity(value: { subject?: unknown; operationId?: unknown; version?: unknown; kind?: unknown }, kind: string) {
  return value.kind === kind && value.version === 1 &&
    typeof value.subject === "string" && value.subject.length > 0 &&
    typeof value.operationId === "string" && value.operationId.length > 0;
}

export function isValidQueuedAvailability(value: unknown): value is QueuedAvailability {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<QueuedAvailability>;
  if (!validQueueIdentity(entry, "availability") || !Number.isSafeInteger(entry.expectedRevision) ||
      (entry.expectedRevision as number) < 0 || (entry.expectedRevision as number) > maxSettingsRevision ||
      (entry.conflict !== undefined && typeof entry.conflict !== "string")) return false;
  const availability = entry.availability;
  if (!availability || typeof availability !== "object" || typeof availability.timeZone !== "string" ||
      !/^[A-Za-z][A-Za-z0-9_+/\\-]{0,79}$/.test(availability.timeZone) ||
      !Array.isArray(availability.windows) || availability.windows.length > 42) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: availability.timeZone });
    const windows: { dayOfWeek: number; startHour: number; endHour: number }[] = [];
    for (const window of availability.windows) {
      if (!window || typeof window !== "object" ||
          !Number.isInteger(window.dayOfWeek) || window.dayOfWeek < 0 || window.dayOfWeek > 6 ||
          !Number.isInteger(window.startHour) || window.startHour < 0 ||
          !Number.isInteger(window.endHour) || window.endHour > 24 || window.endHour <= window.startHour ||
          windows.some(current => current.dayOfWeek === window.dayOfWeek &&
            current.startHour < window.endHour && window.startHour < current.endHour)) return false;
      windows.push(window);
    }
    return true;
  } catch { return false; }
}

export function isValidQueuedPreferences(value: unknown): value is QueuedPreferences {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<QueuedPreferences>;
  if (!validQueueIdentity(entry, "preferences") || !Number.isSafeInteger(entry.expectedRevision) ||
      (entry.expectedRevision as number) < 0 || (entry.expectedRevision as number) > maxSettingsRevision ||
      (entry.conflict !== undefined && typeof entry.conflict !== "string")) return false;
  const preferences = entry.preferences;
  const validLabels = (labels: unknown) => Array.isArray(labels) && labels.length <= 24 && labels.every(label =>
    typeof label === "string" && label.trim().length > 0 && label.trim().length <= 48 && !/[\u0000-\u001f\u007f]/.test(label));
  return Boolean(preferences && typeof preferences === "object" &&
    validLabels(preferences.interests) && validLabels(preferences.vibes) && isTravelMode(preferences.travelMode));
}

export function isValidQueuedGoalProgress(value: unknown): value is QueuedGoalProgress {
  if (!value || typeof value !== "object") return false;
  const entry = value as Partial<QueuedGoalProgress>;
  return entry.kind === "goal-progress" && entry.version === 1 &&
    typeof entry.subject === "string" && entry.subject.length > 0 &&
    typeof entry.operationId === "string" && entry.operationId.length > 0 &&
    typeof entry.goalId === "string" && entry.goalId.length > 0 &&
    typeof entry.expectedCurrentValue === "number" && Number.isFinite(entry.expectedCurrentValue) && entry.expectedCurrentValue >= 0 &&
    typeof entry.currentValue === "number" && Number.isFinite(entry.currentValue) && entry.currentValue >= 0 &&
    (entry.status === "active" || entry.status === "completed");
}

type QueuedSlotAction = {
  kind: "cancel" | "complete";
  version: 1;
  subject: string;
  operationId: string;
  slotId: string;
  expectedRevision?: number;
};
export type QueuedSlotEdit = QueuedPlannerSlot & { kind: "edit"; version: 1; slotId: string; expectedRevision: number };
type PlannerOperation = (QueuedPlannerSlot & { kind?: "create" }) | QueuedSlotAction | QueuedSlotEdit;
export type PlannerQueueEntry = PlannerOperation & { conflict?: string; canRevise?: boolean };

const plannerOperationIdPattern = /^[A-Za-z0-9_-]{1,100}$/;

function validQueuedSchedule(value: Record<string, unknown>) {
  if (typeof value.title !== "string" || !value.title.trim() || value.title.trim().length > 160 ||
      typeof value.startsAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.startsAt) ||
      typeof value.endsAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.endsAt) ||
      typeof value.timeZone !== "string" || !/^[A-Za-z][A-Za-z0-9_+/\\-]{0,79}$/.test(value.timeZone)) return false;
  const startsAt = new Date(value.startsAt);
  const endsAt = new Date(value.endsAt);
  if (!Number.isFinite(startsAt.getTime()) || startsAt.toISOString() !== value.startsAt ||
      !Number.isFinite(endsAt.getTime()) || endsAt.toISOString() !== value.endsAt || startsAt >= endsAt) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: value.timeZone }); }
  catch { return false; }
  return true;
}

export function isValidQueuedPlannerOperation(value: unknown): value is PlannerQueueEntry {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entry = value as Record<string, unknown>;
  if (typeof entry.subject !== "string" || !entry.subject || typeof entry.operationId !== "string" || !entry.operationId ||
      (entry.conflict !== undefined && typeof entry.conflict !== "string") ||
      (entry.canRevise !== undefined && typeof entry.canRevise !== "boolean")) return false;
  if (entry.kind === "cancel" || entry.kind === "complete") {
    return entry.version === 1 && typeof entry.slotId === "string" && entry.slotId.length > 0 &&
      (entry.expectedRevision === undefined || (Number.isSafeInteger(entry.expectedRevision) &&
        (entry.expectedRevision as number) >= 0 && (entry.expectedRevision as number) <= maxSettingsRevision));
  }
  if (entry.kind === "edit") {
    return entry.version === 1 && plannerOperationIdPattern.test(entry.operationId) &&
      !("customActivityId" in entry) && !("catalogEventId" in entry) && !("lat" in entry) && !("lng" in entry) &&
      typeof entry.slotId === "string" && entry.slotId.length > 0 &&
      Number.isSafeInteger(entry.expectedRevision) && (entry.expectedRevision as number) >= 0 &&
      (entry.expectedRevision as number) < maxSettingsRevision && validQueuedSchedule(entry);
  }
  if (entry.kind !== undefined && entry.kind !== "create") return false;
  if (entry.version !== undefined && entry.version !== 1) return false;
  if (!plannerOperationIdPattern.test(entry.operationId) || !validQueuedSchedule(entry)) return false;
  if (entry.customActivityId !== undefined && (typeof entry.customActivityId !== "string" ||
      !/^[A-Za-z0-9_-]{1,120}$/.test(entry.customActivityId))) return false;
  if (entry.catalogEventId !== undefined && (entry.customActivityId !== undefined || typeof entry.catalogEventId !== "string" ||
      !/^[A-Za-z0-9_-]{1,100}$/.test(entry.catalogEventId))) return false;
  const hasLat = entry.lat !== undefined && entry.lat !== null;
  const hasLng = entry.lng !== undefined && entry.lng !== null;
  if ((hasLat !== hasLng) || (hasLat && (typeof entry.lat !== "number" || !Number.isFinite(entry.lat) || Math.abs(entry.lat) > 90 ||
      typeof entry.lng !== "number" || !Number.isFinite(entry.lng) || Math.abs(entry.lng) > 180)) ||
      (hasLat && (entry.customActivityId !== undefined || entry.catalogEventId !== undefined))) return false;
  return true;
}

function openQueue(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("escapade-planner", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("pending", { keyPath: ["subject", "operationId"] }).createIndex("subject", "subject");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function queueOperation<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openQueue();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction("pending", mode);
      const request = run(transaction.objectStore("pending"));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error("Planner queue operation failed"));
    });
  } finally { db.close(); }
}

export async function pendingPlannerSlots(subject: string) {
  const rows = await queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<PlannerQueueEntry[]>);
  return rows.filter(item => !["availability", "preferences", "goal-progress"].includes((item as { kind?: string }).kind ?? ""));
}

export async function pendingAccountOperations(subject: string): Promise<
  (PlannerQueueEntry | QueuedAvailability | QueuedPreferences | QueuedGoalProgress)[]
> {
  const rows = await queueOperation("readonly", store =>
    store.index("subject").getAll(subject) as IDBRequest<
      (PlannerQueueEntry | QueuedAvailability | QueuedPreferences | QueuedGoalProgress)[]
    >);
  return rows.filter(row => row.subject === subject);
}

export async function pendingQueuedAvailability(subject: string): Promise<QueuedAvailability | null> {
  const rows = await queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<PlannerQueueEntry[]>);
  return (rows as (PlannerQueueEntry | QueuedAvailability)[]).find(item => item.kind === "availability") as QueuedAvailability | undefined ?? null;
}

export async function storeQueuedAvailability(entry: QueuedAvailability) {
  const db = await openQueue();
  try {
    return await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.index("subject").getAll(entry.subject) as IDBRequest<(PlannerQueueEntry | QueuedAvailability)[]>;
      request.onsuccess = () => {
        for (const current of request.result) {
          if (current.kind === "availability") store.delete([entry.subject, current.operationId]);
        }
        store.put(entry);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Could not save availability on this device"));
    });
  } finally { db.close(); }
}

export async function removeQueuedAvailability(entry: Pick<QueuedAvailability, "subject" | "operationId">) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedAvailability | undefined>;
      let removed = false;
      request.onsuccess = () => {
        if (request.result?.kind === "availability") {
          store.delete([entry.subject, entry.operationId]);
          removed = true;
        }
      };
      tx.oncomplete = () => resolve(removed);
      tx.onabort = () => reject(tx.error ?? new Error("Could not update queued availability"));
    });
  } finally { db.close(); }
}

export async function markQueuedAvailabilityConflict(entry: QueuedAvailability, conflict: string) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedAvailability | undefined>;
      let marked = false;
      request.onsuccess = () => {
        if (request.result?.kind === "availability") {
          store.put({ ...request.result, conflict });
          marked = true;
        }
      };
      tx.oncomplete = () => resolve(marked);
      tx.onabort = () => reject(tx.error ?? new Error("Could not record the availability conflict"));
    });
  } finally { db.close(); }
}

export async function pendingQueuedPreferences(subject: string): Promise<QueuedPreferences | null> {
  const rows = await queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<PlannerQueueEntry[]>);
  return (rows as (PlannerQueueEntry | QueuedPreferences)[]).find(item => item.kind === "preferences") as QueuedPreferences | undefined ?? null;
}

export async function storeQueuedPreferences(entry: QueuedPreferences) {
  const db = await openQueue();
  try {
    return await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.index("subject").getAll(entry.subject) as IDBRequest<(PlannerQueueEntry | QueuedPreferences)[]>;
      request.onsuccess = () => {
        for (const current of request.result) {
          if (current.kind === "preferences") store.delete([entry.subject, current.operationId]);
        }
        store.put(entry);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Could not save preferences on this device"));
    });
  } finally { db.close(); }
}

export async function removeQueuedPreferences(entry: Pick<QueuedPreferences, "subject" | "operationId">) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedPreferences | undefined>;
      let removed = false;
      request.onsuccess = () => {
        if (request.result?.kind === "preferences") {
          store.delete([entry.subject, entry.operationId]);
          removed = true;
        }
      };
      tx.oncomplete = () => resolve(removed);
      tx.onabort = () => reject(tx.error ?? new Error("Could not update queued preferences"));
    });
  } finally { db.close(); }
}

export async function markQueuedPreferencesConflict(entry: QueuedPreferences, conflict: string) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedPreferences | undefined>;
      let marked = false;
      request.onsuccess = () => {
        if (request.result?.kind === "preferences") {
          store.put({ ...request.result, conflict });
          marked = true;
        }
      };
      tx.oncomplete = () => resolve(marked);
      tx.onabort = () => reject(tx.error ?? new Error("Could not record the preferences conflict"));
    });
  } finally { db.close(); }
}

export async function pendingQueuedGoalProgress(subject: string): Promise<QueuedGoalProgress[]> {
  const rows = await queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<PlannerQueueEntry[]>);
  return (rows as (PlannerQueueEntry | QueuedGoalProgress)[]).filter(item => item.kind === "goal-progress") as QueuedGoalProgress[];
}

export async function storeQueuedGoalProgress(entry: QueuedGoalProgress): Promise<boolean> {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.index("subject").getAll(entry.subject) as IDBRequest<(PlannerQueueEntry | QueuedGoalProgress)[]>;
      let added = false;
      request.onsuccess = () => {
        if (request.result.some(item => item.kind === "goal-progress" && item.goalId === entry.goalId)) return;
        store.add(entry);
        added = true;
      };
      tx.oncomplete = () => resolve(added);
      tx.onabort = () => reject(tx.error ?? new Error("Could not save goal progress on this device"));
    });
  } finally { db.close(); }
}

export async function removeQueuedGoalProgress(entry: Pick<QueuedGoalProgress, "subject" | "operationId">) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedGoalProgress | undefined>;
      let removed = false;
      request.onsuccess = () => {
        if (request.result?.kind === "goal-progress") {
          store.delete([entry.subject, entry.operationId]);
          removed = true;
        }
      };
      tx.oncomplete = () => resolve(removed);
      tx.onabort = () => reject(tx.error ?? new Error("Could not update queued goal progress"));
    });
  } finally { db.close(); }
}

export async function markQueuedGoalProgressConflict(entry: QueuedGoalProgress, conflict: string) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]) as IDBRequest<QueuedGoalProgress | undefined>;
      let marked = false;
      request.onsuccess = () => {
        if (request.result?.kind === "goal-progress") {
          store.put({ ...request.result, conflict });
          marked = true;
        }
      };
      tx.oncomplete = () => resolve(marked);
      tx.onabort = () => reject(tx.error ?? new Error("Could not record the goal progress conflict"));
    });
  } finally { db.close(); }
}

export function readPendingPlannerSlot(entry: PlannerOperation) {
  return queueOperation("readonly", store => store.get([entry.subject, entry.operationId]) as IDBRequest<PlannerQueueEntry | undefined>);
}

export function clearPendingPlannerSlots(subject: string) {
  return queueOperation("readwrite", store => {
    const request = store.index("subject").openCursor(IDBKeyRange.only(subject));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if (!["availability", "preferences", "goal-progress"].includes((cursor.value as { kind?: string }).kind ?? "")) cursor.delete();
      cursor.continue();
    };
    return request;
  });
}

export function clearPendingAccountQueue(subject: string) {
  return queueOperation("readwrite", store => {
    const request = store.index("subject").openCursor(IDBKeyRange.only(subject));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      cursor.continue();
    };
    return request;
  });
}

function validAvailabilityState(value: unknown): value is AvailabilityState {
  if (!value || typeof value !== "object") return false;
  const state = value as AvailabilityState;
  return Number.isSafeInteger(state.revision) && state.revision >= 0 &&
    (state.availability === null || (typeof state.availability?.timeZone === "string" && Array.isArray(state.availability.windows)));
}

function sameAvailability(left: QueuedAvailability["availability"] | null, right: QueuedAvailability["availability"] | null) {
  if (!left || !right) return left === right;
  try {
    const zone = (value: string) => new Intl.DateTimeFormat("en", { timeZone: value }).resolvedOptions().timeZone;
    const windows = (value: QueuedAvailability["availability"]) => [...value.windows]
      .sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startHour - b.startHour || a.endHour - b.endHour);
    return zone(left.timeZone) === zone(right.timeZone) && JSON.stringify(windows(left)) === JSON.stringify(windows(right));
  } catch { return false; }
}

export async function submitQueuedAvailability(entry: QueuedAvailability, lifecycleSignal?: AbortSignal): Promise<AvailabilityReplayResult> {
  if (!isValidQueuedAvailability(entry)) {
    return { status: "conflict", state: null, message: "This availability update cannot be synced. Load the latest saved hours." };
  }
  const deadline = AbortSignal.timeout(15_000);
  const signal = lifecycleSignal ? AbortSignal.any([lifecycleSignal, deadline]) : deadline;
  const request = async (url: string, init: RequestInit) => {
    try { return await fetch(url, { ...init, signal }); }
    catch (error) {
      if (lifecycleSignal?.aborted) throw error;
      return null;
    }
  };
  const headers = { "X-Escapade-Subject": entry.subject };
  const response = await request("/api/v1/planner/availability", {
    method: "PUT", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ ...entry.availability, expectedRevision: entry.expectedRevision }),
  });
  if (!response) return "pending";
  if (response.status === 401 || response.status === 403) return "session_changed";
  if (response.ok) {
    const state: unknown = await response.json().catch(() => null);
    return validAvailabilityState(state) && state.revision > entry.expectedRevision && sameAvailability(state.availability, entry.availability)
      ? { status: "saved", state } : "pending";
  }
  if (response.status === 400) return "rejected";
  if (response.status !== 409) return "pending";
  const body = await response.json().catch(() => null) as { code?: string } | null;
  if (body?.code !== "stale_availability") return "pending";

  const latestResponse = await request("/api/v1/planner/availability", { headers, cache: "no-store" });
  if (!latestResponse) return "pending";
  if (latestResponse.status === 401 || latestResponse.status === 403) return "session_changed";
  if (!latestResponse.ok) return "pending";
  const latest: unknown = await latestResponse.json().catch(() => null);
  if (!validAvailabilityState(latest)) return "pending";
  if (latest.revision > entry.expectedRevision && sameAvailability(latest.availability, entry.availability)) {
    return { status: "saved", state: latest };
  }
  return {
    status: "conflict", state: latest,
    message: "Availability changed in another session. Review your draft before replacing it.",
  };
}

function validPlannerPreferencesState(value: unknown): value is PlannerPreferencesState {
  if (!value || typeof value !== "object") return false;
  const state = value as PlannerPreferencesState;
  return Number.isSafeInteger(state.revision) && state.revision >= 0 &&
    (state.preferences === null || (Array.isArray(state.preferences?.interests) &&
      state.preferences.interests.every(label => typeof label === "string") &&
      Array.isArray(state.preferences.vibes) && state.preferences.vibes.every(label => typeof label === "string") &&
      typeof state.preferences.travelMode === "string"));
}

function normalizedLabels(values: string[]) {
  const seen = new Set<string>();
  return values.map(value => value.trim()).filter(value => {
    const key = value.toLowerCase();
    if (!value || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function samePlannerPreferences(left: QueuedPreferences["preferences"] | null, right: QueuedPreferences["preferences"] | null) {
  if (!left || !right) return left === right;
  return JSON.stringify(normalizedLabels(left.interests)) === JSON.stringify(normalizedLabels(right.interests)) &&
    JSON.stringify(normalizedLabels(left.vibes)) === JSON.stringify(normalizedLabels(right.vibes)) &&
    left.travelMode === right.travelMode;
}

export async function submitQueuedPreferences(entry: QueuedPreferences, lifecycleSignal?: AbortSignal): Promise<PreferencesReplayResult> {
  if (!isValidQueuedPreferences(entry)) {
    return { status: "conflict", state: null, message: "These preferences cannot be synced. Load the latest saved preferences." };
  }
  const deadline = AbortSignal.timeout(15_000);
  const signal = lifecycleSignal ? AbortSignal.any([lifecycleSignal, deadline]) : deadline;
  const request = async (url: string, init: RequestInit) => {
    try { return await fetch(url, { ...init, signal }); }
    catch (error) {
      if (lifecycleSignal?.aborted) throw error;
      return null;
    }
  };
  const headers = { "X-Escapade-Subject": entry.subject };
  const response = await request("/api/v1/planner/preferences", {
    method: "PUT", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ ...entry.preferences, expectedRevision: entry.expectedRevision }),
  });
  if (!response) return "pending";
  if (response.status === 401 || response.status === 403) return "session_changed";
  if (response.ok) {
    const state: unknown = await response.json().catch(() => null);
    return validPlannerPreferencesState(state) && state.revision > entry.expectedRevision &&
      samePlannerPreferences(state.preferences, entry.preferences) ? { status: "saved", state } : "pending";
  }
  if (response.status === 400) return "rejected";
  if (response.status !== 409) return "pending";
  const body = await response.json().catch(() => null) as { code?: string } | null;
  if (body?.code !== "stale_preferences") return "pending";

  const latestResponse = await request("/api/v1/planner/preferences", { headers, cache: "no-store" });
  if (!latestResponse) return "pending";
  if (latestResponse.status === 401 || latestResponse.status === 403) return "session_changed";
  if (!latestResponse.ok) return "pending";
  const latest: unknown = await latestResponse.json().catch(() => null);
  if (!validPlannerPreferencesState(latest)) return "pending";
  if (latest.revision > entry.expectedRevision && samePlannerPreferences(latest.preferences, entry.preferences)) {
    return { status: "saved", state: latest };
  }
  return {
    status: "conflict", state: latest,
    message: "Preferences changed in another session. Review your draft before replacing it.",
  };
}

function validGoalProgressState(value: unknown, goalId: string): value is GoalProgressState {
  if (!value || typeof value !== "object") return false;
  const state = value as GoalProgressState;
  return state.goalId === goalId && Number.isFinite(state.currentValue) && state.currentValue >= 0 &&
    (state.status === "active" || state.status === "completed" || state.status === "abandoned");
}

function matchesGoalProgress(state: GoalProgressState, entry: QueuedGoalProgress) {
  return state.currentValue === entry.currentValue && state.status === entry.status;
}

export async function submitQueuedGoalProgress(entry: QueuedGoalProgress, lifecycleSignal?: AbortSignal): Promise<GoalProgressReplayResult> {
  if (!isValidQueuedGoalProgress(entry)) {
    return { status: "conflict", state: null, message: "This goal update cannot be synced. Review the saved goal." };
  }
  const deadline = AbortSignal.timeout(15_000);
  const signal = lifecycleSignal ? AbortSignal.any([lifecycleSignal, deadline]) : deadline;
  const request = async (url: string, init: RequestInit) => {
    try { return await fetch(url, { ...init, signal }); }
    catch (error) {
      if (lifecycleSignal?.aborted) throw error;
      return null;
    }
  };
  const headers = { "X-Escapade-Subject": entry.subject };
  const path = "/api/goals/" + encodeURIComponent(entry.goalId);
  const response = await request(path, {
    method: "PATCH", headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ currentValue: entry.currentValue, expectedCurrentValue: entry.expectedCurrentValue, status: entry.status }),
  });
  if (!response) return "pending";
  if (response.status === 401 || response.status === 403) return "session_changed";
  if (response.status === 400) return "rejected";
  if (response.ok) {
    const body = await response.json().catch(() => null) as { goal?: unknown } | null;
    const goal = body?.goal as { id?: unknown; currentValue?: unknown; status?: unknown } | undefined;
    const state = goal && { goalId: goal.id, currentValue: goal.currentValue, status: goal.status };
    if (state && validGoalProgressState(state, entry.goalId) && matchesGoalProgress(state, entry)) return { status: "saved", state };
    return "pending";
  }
  if (response.status === 404) {
    return { status: "conflict", state: null, message: "This goal is no longer available. Review the saved goal before discarding this device draft." };
  }
  if (response.status !== 409) return "pending";
  const body = await response.json().catch(() => null) as { code?: string } | null;
  if (body?.code !== "goal_progress_changed") return "pending";

  const latestResponse = await request("/api/goals", { headers, cache: "no-store" });
  if (!latestResponse) return "pending";
  if (latestResponse.status === 401 || latestResponse.status === 403) return "session_changed";
  if (!latestResponse.ok) return "pending";
  const latestBody = await latestResponse.json().catch(() => null) as { goals?: unknown } | null;
  const goals = Array.isArray(latestBody?.goals) ? latestBody.goals : null;
  if (!goals) return "pending";
  const goal = goals.find(candidate => candidate && typeof candidate === "object" &&
    (candidate as { id?: unknown }).id === entry.goalId) as { id?: unknown; currentValue?: unknown; status?: unknown } | undefined;
  if (!goal) {
    return { status: "conflict", state: null, message: "This goal is no longer available. Review the saved goal before discarding this device draft." };
  }
  const state = { goalId: goal.id, currentValue: goal.currentValue, status: goal.status };
  if (!validGoalProgressState(state, entry.goalId)) return "pending";
  if (matchesGoalProgress(state, entry)) return { status: "saved", state };
  return {
    status: "conflict", state,
    message: "Goal progress changed in another session. Review the saved value before discarding this device draft.",
  };
}

export function storePlannerSlot(entry: PlannerQueueEntry) {
  return queueOperation("readwrite", store => store.put(entry));
}

export async function storePlannerSlotUpdate(entry: QueuedSlotAction | QueuedSlotEdit) {
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const transaction = db.transaction("pending", "readwrite");
      const store = transaction.objectStore("pending");
      const request = store.index("subject").getAll(entry.subject) as IDBRequest<PlannerQueueEntry[]>;
      let added = false;
      request.onsuccess = () => {
        if (request.result.some(item => "slotId" in item && item.slotId === entry.slotId)) return;
        store.add(entry);
        added = true;
      };
      transaction.oncomplete = () => resolve(added);
      transaction.onabort = () => reject(transaction.error ?? new Error("Could not queue the activity update"));
    });
  } finally { db.close(); }
}

export async function storePlannerSlotsIfAbsent(entries: QueuedPlannerSlot[]) {
  const db = await openQueue();
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      let added = 0;
      for (const entry of entries) {
        const request = store.get([entry.subject, entry.operationId]);
        request.onsuccess = () => {
          if (request.result) return;
          store.add(entry);
          added++;
        };
      }
      tx.oncomplete = () => resolve(added);
      tx.onabort = () => reject(tx.error ?? new Error("Could not queue calendar events"));
    });
  } finally { db.close(); }
}

export function removePlannerSlot(entry: PlannerOperation) {
  return queueOperation("readwrite", store => store.delete([entry.subject, entry.operationId]));
}

export async function submitQueuedPlannerSlot(entry: PlannerOperation, lifecycleSignal?: AbortSignal) {
  if (!isValidQueuedPlannerOperation(entry)) {
    return { conflict: "This queued activity has an unsupported or invalid format. Discard it before making another change.", canRevise: false };
  }
  const deadline = AbortSignal.timeout(15_000);
  const signal = lifecycleSignal ? AbortSignal.any([lifecycleSignal, deadline]) : deadline;
  if (entry.kind === "edit") {
    const { subject, slotId, operationId, expectedRevision, title, startsAt, endsAt, timeZone } = entry;
    const response = await fetch("/api/v1/planner/slots/" + encodeURIComponent(slotId), {
      method: "PATCH", signal, headers: {
        "Content-Type": "application/json", "X-Escapade-Subject": subject, "X-Escapade-Planner-Replay": "1",
      },
      body: JSON.stringify({ operationId, expectedRevision, title, startsAt, endsAt, timeZone }),
    });
    if (response.ok) return "saved";
    const body = [400, 403, 404, 409].includes(response.status) ? await response.json().catch(() => null) : null;
    if (body?.code === "sync_device_required") return "device_required";
    if (response.status === 409 || response.status === 404 || response.status === 400) {
      return { conflict: body?.code === "slot_stale" ? "This slot changed on another device. Review the current schedule."
        : body?.code === "slot_travel_conflict" ? "This edit leaves too little estimated travel time between venues."
        : "The slot edit was rejected. Review the current schedule.", canRevise: true };
    }
    return "pending";
  }
  if ("slotId" in entry) {
    const complete = entry.kind === "complete";
    if (!Number.isInteger(entry.expectedRevision)) {
      const action = complete ? "completion" : "cancellation";
      return { conflict: `This ${action} has no saved revision. Review the schedule and confirm it again.`, canRevise: false };
    }
    const path = "/api/v1/planner/slots/" + encodeURIComponent(entry.slotId);
    const response = await fetch(path + (complete ? "/completion" : ""), {
      method: complete ? "PUT" : "DELETE",
      headers: { "X-Escapade-Subject": entry.subject, "X-Escapade-Planner-Replay": "1",
        "X-Escapade-Slot-Revision": String(entry.expectedRevision),
        ...(complete && { "Content-Type": "application/json" }) },
      body: complete ? JSON.stringify({ completeOnly: true }) : undefined,
      signal,
    });
    if (response.ok) return "saved";
    if (response.status === 403 && (await response.json().catch(() => null))?.code === "sync_device_required") return "device_required";
    if (response.status === 409 || response.status === 404) {
      return { conflict: complete ? "Completion was rejected. Check the synced schedule."
        : "Cancellation was rejected. Check the synced schedule.", canRevise: false };
    }
    return "pending";
  }
  const { subject, operationId, title, startsAt, endsAt, timeZone, customActivityId, catalogEventId, lat, lng } = entry;
  const response = await fetch("/api/v1/planner/slots", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Escapade-Planner-Replay": "1" }, signal,
    body: JSON.stringify({ expectedSubject: subject, operationId, title, startsAt, endsAt, timeZone, customActivityId, catalogEventId, lat, lng }),
  });
  if (response.ok) return "saved";
  if (response.status === 403 && (await response.json().catch(() => null))?.code === "sync_device_required") return "device_required";
  if (response.status === 409 || response.status === 400 || response.status === 404) {
    const body: { code?: string } | null = await response.json().catch(() => null);
    const code = body?.code;
    if (catalogEventId) {
      const reason = code === "slot_travel_conflict" ? "There is too little estimated travel time between venues."
        : code === "slot_overlaps" ? "This listing overlaps a synced activity."
        : code === "catalog_event_changed" || code === "catalog_event_not_found" ? "This listing changed. Review it before trying again."
        : "This listing could not be saved. Review the synced schedule.";
      return { conflict: reason, canRevise: false };
    }
    const details = {
      slot_overlaps: "This time overlaps a synced activity.",
      slot_travel_conflict: "There is too little estimated travel time between venues.",
      invalid_slot: "The server rejected the activity details.",
      activity_not_found: "The linked private activity is no longer available.",
    } as const;
    const reason = code === "slot_overlaps" || code === "slot_travel_conflict" || code === "invalid_slot" || code === "activity_not_found"
      ? details[code] : null;
    return { conflict: reason ?? "The server rejected this request. Check the synced schedule before discarding.",
      canRevise: reason !== null };
  }
  return "pending";
}


export async function resolvePlannerConflict(entry: PlannerQueueEntry, replacement?: QueuedPlannerSlot | QueuedSlotEdit) {
  if (replacement && (replacement.subject !== entry.subject || replacement.operationId === entry.operationId)) {
    throw new Error("A replacement must be a new operation for the same account");
  }
  const db = await openQueue();
  try {
    return await new Promise<boolean>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const key = [entry.subject, entry.operationId];
      const request = store.get(key);
      let changed = false;
      request.onsuccess = () => {
        const current: PlannerQueueEntry | undefined = request.result;
        if (!current?.conflict || (replacement && !current.canRevise)) return;
        if (replacement) store.add(replacement);
        store.delete(key);
        changed = true;
      };
      tx.oncomplete = () => resolve(changed);
      tx.onabort = () => reject(tx.error ?? new Error("Could not resolve planner conflict"));
    });
  } finally { db.close(); }
}

export async function markPlannerConflict(entry: PlannerOperation, result: { conflict: string; canRevise: boolean }) {
  const db = await openQueue();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("pending", "readwrite");
      const store = tx.objectStore("pending");
      const request = store.get([entry.subject, entry.operationId]);
      request.onsuccess = () => {
        const current: PlannerQueueEntry | undefined = request.result;
        if (current && (typeof current.conflict !== "string" || !current.conflict)) store.put({ ...current, ...result });
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("Could not record planner conflict"));
    });
  } finally { db.close(); }
}

export function plannerConflictFields(entry: Pick<QueuedPlannerSlot, "startsAt" | "endsAt" | "timeZone">) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: entry.timeZone, calendar: "iso8601", numberingSystem: "latn",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(entry.startsAt)).map(part => [part.type, part.value]));
  return {
    date: parts.year.padStart(4, "0") + "-" + parts.month + "-" + parts.day,
    time: parts.hour + ":" + parts.minute,
    duration: String((Date.parse(entry.endsAt) - Date.parse(entry.startsAt)) / 60_000),
  };
}
