import type { EventForScoring } from "@/lib/recommendation-engine";

export type CatalogEvent = Omit<EventForScoring, "startDateTime" | "endDateTime"> & {
  startDateTime: string;
  endDateTime?: string | null;
  description: string | null;
};
