export type QueuedPlannerSlot = {
  subject: string;
  operationId: string;
  title: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  customActivityId?: string;
};

type Entry = QueuedPlannerSlot & { conflict?: string };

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
  return queueOperation("readonly", store => store.index("subject").getAll(subject) as IDBRequest<Entry[]>);
}

export function storePlannerSlot(entry: Entry) {
  return queueOperation("readwrite", store => store.put(entry));
}

export function removePlannerSlot(entry: QueuedPlannerSlot) {
  return queueOperation("readwrite", store => store.delete([entry.subject, entry.operationId]));
}

export async function submitQueuedPlannerSlot(entry: QueuedPlannerSlot, signal?: AbortSignal) {
  const { subject, operationId, title, startsAt, endsAt, timeZone, customActivityId } = entry;
  const response = await fetch("/api/v1/planner/slots", {
    method: "POST", headers: { "Content-Type": "application/json" }, signal,
    body: JSON.stringify({ expectedSubject: subject, operationId, title, startsAt, endsAt, timeZone, customActivityId }),
  });
  if (response.ok) return "saved";
  if (response.status === 409 || response.status === 400 || response.status === 404) return "conflict";
  return "pending";
}
