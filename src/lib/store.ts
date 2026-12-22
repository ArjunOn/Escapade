"use client";

import { format, parseISO } from "date-fns";
import { sumUsd } from "./usd-budget.ts";
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { validateActivitySlot } from './planner-schedule.ts';
import type { AppState, UserData, UserProfile, Activity, Expense, JournalEntry, AvailabilityWindow } from './types';

const emptySession = {
    currentSubject: null,
    activities: [],
    expenses: [],
    journalEntries: [],
    weeklySavingsGoal: 0,
    userProfile: null,
    history: [],
    initializedEventIds: [],
    availabilityWindows: [],
    savedEventIds: [],
};

export const useAppStore = create<AppState>()(
    persist(
        (set, get) => ({
            // Global Session State
            accounts: {},
            legacyAccounts: {},
            ...emptySession,

            // Session actions
            logout: () => set(emptySession),

            clearLocalAccount: (subject, verifiedEmail) => {
                const state = get();
                if (state.currentSubject !== subject) return false;
                const accounts = { ...state.accounts };
                delete accounts[subject];
                const matchingEmail = verifiedEmail?.trim().toLowerCase();
                const legacyAccounts = Object.fromEntries(Object.entries(state.legacyAccounts)
                    .filter(([email]) => email.trim().toLowerCase() !== matchingEmail));
                set({ ...emptySession, accounts, legacyAccounts });
                return true;
            },

            setAuthUser: (subject, email, username, saved) => {
                if (!subject || !email) return;

                const accounts = get().accounts;
                const existing = Object.hasOwn(accounts, subject) ? accounts[subject] : undefined;

                if (!existing) {
                    const safeName = username?.trim() || email.split('@')[0] || 'Explorer';
                    const newProfile: UserProfile = {
                        name: safeName,
                        email,
                        preferences: [],
                        vibes: [],
                        budgetTier: 'moderate',
                        location: '',
                        onboardingCompleted: false,
                        ...saved?.profile,
                    };

                    const newUserContent: UserData = {
                        activities: [],
                        expenses: [],
                        journalEntries: [],
                        weeklySavingsGoal: saved?.weeklyBudget ?? 0,
                        userProfile: newProfile,
                        history: [],
                        initializedEventIds: [],
                        availabilityWindows: [],
                        savedEventIds: [],
                    };

                    set((state) => ({
                        accounts: { ...state.accounts, [subject]: newUserContent },
                        currentSubject: subject,
                        ...newUserContent
                    }));
                    return;
                }

                // shortcut: a browser that already has answers keeps them, add a saved time to compare if people edit on two devices
                const restored = existing.userProfile.onboardingCompleted ? null : saved;
                const userProfile = { ...existing.userProfile, ...restored?.profile, email };
                const weeklySavingsGoal = restored?.weeklyBudget || existing.weeklySavingsGoal || 0;
                set({
                    accounts: { ...accounts, [subject]: { ...existing, userProfile, weeklySavingsGoal } },
                    currentSubject: subject,
                    activities: existing.activities || [],
                    expenses: existing.expenses || [],
                    journalEntries: existing.journalEntries || [],
                    weeklySavingsGoal,
                    userProfile,
                    history: existing.history || [],
                    initializedEventIds: existing.initializedEventIds || [],
                    availabilityWindows: existing.availabilityWindows || [],
                    savedEventIds: existing.savedEventIds || [],
                });
            },

            // Data Actions (These update both active state AND the account record)
            addActivity: (activity: Activity, expenseDescription?: string) => {
                const { currentSubject: subject, activities } = get();
                if (!subject) return "Sign in to add an activity.";
                const problem = validateActivitySlot(activity, activities);
                if (problem) return problem;
                if (!Number.isFinite(activity.cost) || activity.cost < 0) return "Enter a valid activity cost.";

                const expense: Expense | undefined = expenseDescription !== undefined && activity.cost > 0
                    ? { id: crypto.randomUUID(), amount: activity.cost, category: activity.category,
                        description: expenseDescription, date: new Date().toISOString() }
                    : undefined;

                set((state) => {
                    const nextActivities = [...state.activities, expense ? { ...activity, expenseId: expense.id } : activity];
                    const nextExpenses = expense ? [...state.expenses, expense] : state.expenses;
                    return {
                        activities: nextActivities,
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], activities: nextActivities, expenses: nextExpenses }
                        }
                    };
                });
                return null;
            },

            linkActivityBudget: (id, budgetLink) => {
                const subject = get().currentSubject;
                if (!subject) return;
                set((state) => {
                    if (!state.activities.some(activity => activity.id === id)) return state;
                    const activities = state.activities.map(activity =>
                        activity.id === id ? { ...activity, budgetLink } : activity);
                    return {
                        activities,
                        accounts: { ...state.accounts, [subject]: { ...state.accounts[subject], activities } },
                    };
                });
            },

            removeActivity: (id: string) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const activityToRemove = state.activities.find(a => a.id === id);
                    if (!activityToRemove) return state;

                    const nextActivities = state.activities.filter((a) => a.id !== id);

                    // Revert Discovery Status
                    const nextIds = activityToRemove.originalEventId
                        ? state.initializedEventIds.filter(eid => eid !== activityToRemove.originalEventId)
                        : state.initializedEventIds;

                    return {
                        activities: nextActivities,
                        initializedEventIds: nextIds,
                        accounts: {
                            ...state.accounts,
                            [subject]: {
                                ...state.accounts[subject],
                                activities: nextActivities,
                                initializedEventIds: nextIds
                            }
                        }
                    };
                });
            },

            toggleActivity: (id: string) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const nextActivities = state.activities.map((a) => {
                        if (a.id !== id) return a;
                        const completing = !a.completed;
                        return {
                            ...a,
                            completed: completing,
                            checkedInAt: completing ? new Date().toISOString() : undefined,
                        };
                    });
                    return {
                        activities: nextActivities,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], activities: nextActivities }
                        }
                    };
                });
            },

            setWeeklySavingsGoal: (goal: number) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => ({
                    weeklySavingsGoal: goal,
                    accounts: {
                        ...state.accounts,
                        [subject]: { ...state.accounts[subject], weeklySavingsGoal: goal }
                    }
                }));
            },

            updateUserProfile: (profile: Partial<UserProfile>) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const locationChanged = profile.location !== undefined && profile.location !== state.userProfile?.location;
                    const nextProfile = {
                        ...state.userProfile!,
                        ...(locationChanged && { lat: undefined, lng: undefined }),
                        ...profile,
                    };
                    return {
                        userProfile: nextProfile,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], userProfile: nextProfile }
                        }
                    };
                });
            },

            addExpense: (expense: Omit<Expense, 'id'>) => {
                const subject = get().currentSubject;
                if (!subject) return;

                const id = crypto.randomUUID();
                set((state) => {
                    const nextExpenses = [...state.expenses, { ...expense, id }];
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], expenses: nextExpenses }
                        }
                    };
                });
                return id;
            },

            removeExpense: (id: string) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const nextExpenses = state.expenses.filter((e) => e.id !== id);
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], expenses: nextExpenses }
                        }
                    };
                });
            },

            editExpense: (id: string, updates: Partial<Expense>) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const nextExpenses = state.expenses.map((e) =>
                        e.id === id ? { ...e, ...updates } : e
                    );
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], expenses: nextExpenses }
                        }
                    };
                });
            },

            addJournalEntry: (entry: JournalEntry) => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const nextEntries = [entry, ...state.journalEntries];
                    return {
                        journalEntries: nextEntries,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], journalEntries: nextEntries }
                        }
                    };
                });
            },

            resetStore: () =>
                set(() => ({
                    currentSubject: null,
                    accounts: {},
                    activities: [],
                    expenses: [],
                    journalEntries: [],
                    weeklySavingsGoal: 0,
                    userProfile: null,
                    history: [],
                    initializedEventIds: [],
                    availabilityWindows: [],
                    savedEventIds: [],
                })),

            initializeEvent: (event) => {
                const subject = get().currentSubject;
                if (!subject) return;

                const activity: Activity = {
                    id: crypto.randomUUID(),
                    title: event.title,
                    category: event.category,
                    date: event.date,
                    startTime: event.time,
                    cost: event.cost,
                    completed: false,
                    location: event.location,
                    matched: true,
                    originalEventId: event.id
                };

                if (get().addActivity(activity)) return;

                set((state) => {
                    const nextIds = [...(state.initializedEventIds || []), event.id];
                    return {
                        initializedEventIds: nextIds,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], initializedEventIds: nextIds }
                        }
                    };
                });
            },

            completeMission: (weekStart, nextWeekStart) => {
                const state = get();
                const subject = state.currentSubject;
                if (!subject || !(weekStart < nextWeekStart)) return false;
                const inWeek = (date: string) => {
                    const day = parseISO(date);
                    return day >= weekStart && day < nextWeekStart;
                };
                const archivedActivities = state.activities.filter(activity => inWeek(activity.date));
                if (!archivedActivities.length) return false;
                const activities = state.activities.filter(activity => !inWeek(activity.date));
                const initializedEventIds = state.initializedEventIds.filter(id =>
                    activities.some(activity => activity.originalEventId === id));
                const weekStartDate = format(weekStart, "yyyy-MM-dd");
                const previous = state.history.find(entry => entry.weekStartDate === weekStartDate);
                const archive = [...(previous?.archivedActivities ?? []), ...archivedActivities];
                const record = {
                    id: previous?.id ?? crypto.randomUUID(),
                    weekStartDate,
                    weekLabel: `Week of ${weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
                    totalSpent: sumUsd(state.expenses.filter(expense => inWeek(expense.date)).map(expense => expense.amount)),
                    savingsGoal: previous?.savingsGoal ?? state.weeklySavingsGoal,
                    activitiesCount: archive.length,
                    archivedActivities: archive,
                    date: previous?.date ?? new Date().toISOString(),
                };
                const history = previous ? state.history.map(entry => entry.id === previous.id ? record : entry)
                    : [record, ...state.history];

                set({
                    history,
                    activities,
                    initializedEventIds,
                    accounts: {
                        ...state.accounts,
                        [subject]: { ...state.accounts[subject], history, activities, initializedEventIds },
                    },
                });
                return true;
            },

            syncStore: () => {
                const subject = get().currentSubject;
                if (!subject) return;

                set((state) => {
                    const activeOriginalIds = state.activities.map(a => a.originalEventId).filter(Boolean) as string[];
                    const nextIds = state.initializedEventIds.filter(id => activeOriginalIds.includes(id));
                    return {
                        initializedEventIds: nextIds,
                        accounts: { ...state.accounts, [subject]: { ...state.accounts[subject], initializedEventIds: nextIds } },
                    };
                });
            },

            setAvailabilityWindows: (windows: AvailabilityWindow[]) => {
                const subject = get().currentSubject;
                if (!subject) return;
                set((state) => ({
                    availabilityWindows: windows,
                    accounts: {
                        ...state.accounts,
                        [subject]: { ...state.accounts[subject], availabilityWindows: windows }
                    }
                }));
            },

            addAvailabilityWindow: (window: AvailabilityWindow) => {
                const subject = get().currentSubject;
                if (!subject) return;
                set((state) => {
                    const next = [...state.availabilityWindows, window];
                    return {
                        availabilityWindows: next,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], availabilityWindows: next }
                        }
                    };
                });
            },

            removeAvailabilityWindow: (id: string) => {
                const subject = get().currentSubject;
                if (!subject) return;
                set((state) => {
                    const next = state.availabilityWindows.filter(w => w.id !== id);
                    return {
                        availabilityWindows: next,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], availabilityWindows: next }
                        }
                    };
                });
            },

            toggleSavedEvent: (eventId: string) => {
                const subject = get().currentSubject;
                if (!subject) return;
                set((state) => {
                    const current = state.savedEventIds || [];
                    const next = current.includes(eventId)
                        ? current.filter(id => id !== eventId)
                        : [...current, eventId];
                    return {
                        savedEventIds: next,
                        accounts: {
                            ...state.accounts,
                            [subject]: { ...state.accounts[subject], savedEventIds: next }
                        }
                    };
                });
            },
        }),
        {
            name: 'escapade-v2-auth-storage',
            storage: createJSONStorage(() => localStorage),
            version: 2,
            partialize: (state) => ({ accounts: state.accounts, legacyAccounts: state.legacyAccounts }),
            migrate: (persisted) => {
                const legacy = persisted as Partial<Pick<AppState, 'accounts'>> | undefined;
                const accounts = Object.fromEntries(
                    Object.entries(legacy?.accounts ?? {}).map(([email, data]) => {
                        const userProfile: UserProfile & { password?: unknown } = { ...data.userProfile };
                        delete userProfile.password;
                        return [email, { ...data, userProfile }];
                    })
                );
                return { accounts: {}, legacyAccounts: accounts };
            },
            merge: (persisted, current) => ({
                ...current,
                accounts: (persisted as Partial<Pick<AppState, 'accounts'>> | undefined)?.accounts ?? {},
                legacyAccounts: (persisted as Partial<Pick<AppState, 'legacyAccounts'>> | undefined)?.legacyAccounts ?? {},
            }),
        }
    )
);
