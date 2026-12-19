import type { AppState, UserData } from "./types";
import { pendingAccountOperations } from "./planner-offline.ts";

type BrowserAccountOperation = Awaited<ReturnType<typeof pendingAccountOperations>>[number];
type ReadPendingAccountOperations = (subject: string) => Promise<BrowserAccountOperation[]>;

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
  readPending: ReadPendingAccountOperations = pendingAccountOperations,
) {
  const before = readState();
  if (before.currentSubject !== subject) return null;
  const account = Object.hasOwn(before.accounts, subject) ? before.accounts[subject] : undefined;
  const legacyAccounts = before.legacyAccounts;
  const queued = await readPending(subject);
  const after = readState();
  if (after.currentSubject !== subject || after.accounts[subject] !== account || after.legacyAccounts !== legacyAccounts) return null;
  const email = verifiedEmail?.trim().toLowerCase();
  const legacy = Object.entries(legacyAccounts)
    .filter(([key]) => key.trim().toLowerCase() === email)
    .map(([, data]) => projectLocalAccount(data));
  const pendingChanges = queued.map(row => {
    const { subject: owner, ...operation } = row;
    return owner === subject ? operation : null;
  }).filter(row => row !== null);
  return { version: 1, local: account ? projectLocalAccount(account) : null, legacy, pendingChanges };
}
