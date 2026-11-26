import type { EventForScoring } from "@/lib/recommendation-engine";

export type CatalogEvent = Omit<EventForScoring, "startDateTime"> & {
  startDateTime: string;
  description: string | null;
};
