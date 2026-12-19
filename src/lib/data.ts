/**
 * data.ts — legacy stub
 * Discovery events are read from the catalog API; provider-backed ingestion is separately gated.
 * This file exists only for backward-compatibility with any remaining imports.
 * Use /api/events to read catalog listings.
 */
import type { Category } from "./types";

export interface DiscoveryEvent {
  id: string;
  title: string;
  category: Category;
  icon: string;
  cost: number;
  vibes: string[];
  tags: string[];
  location: string;
  time: string;
  date: string;
}

/** @deprecated — use /api/events instead */
export const MOCK_EVENTS: DiscoveryEvent[] = [];
