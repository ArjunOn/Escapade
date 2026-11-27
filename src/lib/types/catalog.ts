import type { EventForScoring } from "@/lib/recommendation-engine";
import type { eventSourceStatus } from "@/lib/event-source";

export type CatalogEvent = Omit<EventForScoring, "startDateTime" | "endDateTime"> & {
  startDateTime: string;
  endDateTime?: string | null;
  description: string | null;
  sourceStatus?: ReturnType<typeof eventSourceStatus>;
};
