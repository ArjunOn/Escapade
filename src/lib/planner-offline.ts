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

export function pendingPlannerSlots(subject: string) {
  return queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<PlannerQueueEntry[]>);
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
      cursor.delete();
      cursor.continue();
    };
    return request;
  });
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
  const deadline = AbortSignal.timeout(15_000);
  const signal = lifecycleSignal ? AbortSignal.any([lifecycleSignal, deadline]) : deadline;
  if (entry.kind === "edit") {
    if (entry.version !== 1) return "pending";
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
    if (entry.version !== 1) return "pending";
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
        if (current && !current.conflict) store.put({ ...current, ...result });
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
