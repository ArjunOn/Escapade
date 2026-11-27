import type { AppState, UserData } from "./types";
import { pendingPlannerSlots } from "./planner-offline";

function projectLocalAccount(data: UserData) {
  const { name, email, preferences, vibes, budgetTier, location, lat, lng, bio, onboardingCompleted } = data.userProfile;
  return {
    profile: { name, email, preferences, vibes, budgetTier, location, lat, lng, bio, onboardingCompleted },
    activities: data.activities,
    expenses: data.expenses,
    journalEntries: data.journalEntries,
    weeklySavingsGoal: data.weeklySavingsGoal,
    history: data.history,
    availabilityWindows: data.availabilityWindows,
    savedEventIds: data.savedEventIds,
  };
}

export async function readBrowserAccountExport(
  readState: () => Pick<AppState, "currentSubject" | "accounts" | "legacyAccounts">,
  subject: string, verifiedEmail?: string,
) {
  if (readState().currentSubject !== subject) return null;
  const rows = await pendingPlannerSlots(subject);
  const { currentSubject, accounts, legacyAccounts } = readState();
  if (currentSubject !== subject) return null;
  const account = Object.hasOwn(accounts, subject) ? accounts[subject] : undefined;
  const email = verifiedEmail?.trim().toLowerCase();
  const legacy = Object.entries(legacyAccounts)
    .filter(([key]) => key.trim().toLowerCase() === email)
    .map(([, data]) => projectLocalAccount(data));
  const pendingChanges = rows.map(row => {
    const { subject: owner, ...operation } = row;
    return owner === subject ? operation : null;
  }).filter(row => row !== null);
  return { version: 1, local: account ? projectLocalAccount(account) : null, legacy, pendingChanges };
}
