export const travelModes = { standard: "General estimate", walk: "Walking", bicycle: "Cycling" } as const;
export type TravelMode = keyof typeof travelModes;
export const defaultTravelMode: TravelMode = "standard";
const milesPerHour: Record<TravelMode, number> = { standard: 25, walk: 3, bicycle: 10 };

export function isTravelMode(value: unknown): value is TravelMode {
  return typeof value === "string" && Object.hasOwn(travelModes, value);
}

export function travelTimeMs(miles: number, mode: TravelMode) {
  return miles <= 0.1 ? 0 : (10 + Math.ceil(miles / milesPerHour[mode] * 60)) * 60_000;
}
