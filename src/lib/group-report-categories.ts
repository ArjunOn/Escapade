export const groupReportCategories = {
  HARASSMENT: "Harassment",
  UNSAFE_ACTIVITY: "Unsafe activity",
  PRIVACY: "Privacy concern",
  SPAM: "Spam",
  OTHER: "Other concern",
} as const;

export function isGroupReportCategory(value: unknown): value is keyof typeof groupReportCategories {
  return typeof value === "string" && Object.hasOwn(groupReportCategories, value);
}
