"use client";

import { sumUsd } from "./usd-budget.ts";
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { validateActivitySlot } from './planner-schedule.ts';
import type { AppState, UserData, UserProfile, Activity, Expense, JournalEntry, AvailabilityWindow } from './types';

export const useAppStore = create<AppState>()(
    persist(
        (set, get) => ({
            // Global Session State
            currentUserEmail: null,
            accounts: {},

            // Computed/Active State
            activities: [],
            expenses: [],
            journalEntries: [],
            weeklySavingsGoal: 0,
            userProfile: null,
            history: [],
            initializedEventIds: [],
            availabilityWindows: [],
            savedEventIds: [],

            // Session actions
            logout: () => {
                set({
                    currentUserEmail: null,
                    activities: [],
                    expenses: [],
                    journalEntries: [],
                    weeklySavingsGoal: 0,
                    userProfile: null,
                    history: [],
                    initializedEventIds: [],
                    availabilityWindows: [],
                    savedEventIds: [],
                });
            },

            setAuthUser: (email: string, username?: string | null) => {
                if (!email) return;

                const accounts = get().accounts;
                const existing = accounts[email];

                if (!existing) {
                    const safeName = username?.trim() || email.split('@')[0] || 'Explorer';
                    const newProfile: UserProfile = {
                        name: safeName,
                        email,
                        preferences: [],
                        vibes: [],
                        budgetTier: 'moderate',
                        location: '',
                        onboardingCompleted: false
                    };

                    const newUserContent: UserData = {
                        activities: [],
                        expenses: [],
                        journalEntries: [],
                        weeklySavingsGoal: 0,
                        userProfile: newProfile,
                        history: [],
                        initializedEventIds: [],
                        availabilityWindows: [],
                        savedEventIds: [],
                    };

                    set((state) => ({
                        accounts: { ...state.accounts, [email]: newUserContent },
                        currentUserEmail: email,
                        ...newUserContent
                    }));
                    return;
                }

                set({
                    currentUserEmail: email,
                    activities: existing.activities || [],
                    expenses: existing.expenses || [],
                    journalEntries: existing.journalEntries || [],
                    weeklySavingsGoal: existing.weeklySavingsGoal || 0,
                    userProfile: existing.userProfile,
                    history: existing.history || [],
                    initializedEventIds: existing.initializedEventIds || [],
                    availabilityWindows: existing.availabilityWindows || [],
                    savedEventIds: existing.savedEventIds || [],
                });
            },

            // Data Actions (These update both active state AND the account record)
            addActivity: (activity: Activity, expenseDescription?: string) => {
                const { currentUserEmail: email, activities } = get();
                if (!email) return "Sign in to add an activity.";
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
                            [email]: { ...state.accounts[email], activities: nextActivities, expenses: nextExpenses }
                        }
                    };
                });
                return null;
            },

            linkActivityBudget: (id, budgetLink) => {
                const email = get().currentUserEmail;
                if (!email) return;
                set((state) => {
                    if (!state.activities.some(activity => activity.id === id)) return state;
                    const activities = state.activities.map(activity =>
                        activity.id === id ? { ...activity, budgetLink } : activity);
                    return {
                        activities,
                        accounts: { ...state.accounts, [email]: { ...state.accounts[email], activities } },
                    };
                });
            },

            removeActivity: (id: string) => {
                const email = get().currentUserEmail;
                if (!email) return;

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
                            [email]: {
                                ...state.accounts[email],
                                activities: nextActivities,
                                initializedEventIds: nextIds
                            }
                        }
                    };
                });
            },

            toggleActivity: (id: string) => {
                const email = get().currentUserEmail;
                if (!email) return;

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
                            [email]: { ...state.accounts[email], activities: nextActivities }
                        }
                    };
                });
            },

            setWeeklySavingsGoal: (goal: number) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => ({
                    weeklySavingsGoal: goal,
                    accounts: {
                        ...state.accounts,
                        [email]: { ...state.accounts[email], weeklySavingsGoal: goal }
                    }
                }));
            },

            updateUserProfile: (profile: Partial<UserProfile>) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const nextProfile = { ...state.userProfile!, ...profile };
                    return {
                        userProfile: nextProfile,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], userProfile: nextProfile }
                        }
                    };
                });
            },

            addExpense: (expense: Omit<Expense, 'id'>) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const nextExpenses = [...state.expenses, { ...expense, id: crypto.randomUUID() }];
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], expenses: nextExpenses }
                        }
                    };
                });
            },

            removeExpense: (id: string) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const nextExpenses = state.expenses.filter((e) => e.id !== id);
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], expenses: nextExpenses }
                        }
                    };
                });
            },

            editExpense: (id: string, updates: Partial<Expense>) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const nextExpenses = state.expenses.map((e) =>
                        e.id === id ? { ...e, ...updates } : e
                    );
                    return {
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], expenses: nextExpenses }
                        }
                    };
                });
            },

            addJournalEntry: (entry: JournalEntry) => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const nextEntries = [entry, ...state.journalEntries];
                    return {
                        journalEntries: nextEntries,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], journalEntries: nextEntries }
                        }
                    };
                });
            },

            resetStore: () =>
                set(() => ({
                    currentUserEmail: null,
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
                const email = get().currentUserEmail;
                if (!email) return;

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

                if (get().addActivity(activity, "Mission: " + event.title)) return;

                set((state) => {
                    const nextIds = [...(state.initializedEventIds || []), event.id];
                    return {
                        initializedEventIds: nextIds,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], initializedEventIds: nextIds }
                        }
                    };
                });
            },

            completeMission: () => {
                const email = get().currentUserEmail;
                if (!email) return;

                const state = get();
                const totalSpent = sumUsd(state.expenses.map(e => e.amount));
                const mission = {
                    id: crypto.randomUUID(),
                    weekLabel: `Week of ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`,
                    totalSpent,
                    savingsGoal: state.weeklySavingsGoal,
                    activitiesCount: state.activities.length,
                    date: new Date().toISOString()
                };

                const nextHistory = [mission, ...(state.history || [])];

                set((state) => ({
                    history: nextHistory,
                    activities: [],
                    expenses: [],
                    journalEntries: [],
                    initializedEventIds: [],
                    accounts: {
                        ...state.accounts,
                        [email]: {
                            ...state.accounts[email],
                            history: nextHistory,
                            activities: [],
                            expenses: [],
                            journalEntries: [],
                            initializedEventIds: []
                        }
                    }
                }));
            },

            syncStore: () => {
                const email = get().currentUserEmail;
                if (!email) return;

                set((state) => {
                    const activeOriginalIds = state.activities.map(a => a.originalEventId).filter(Boolean) as string[];
                    const nextIds = state.initializedEventIds.filter(id => activeOriginalIds.includes(id));
                    const activeMissionTitles = state.activities.map(a => a.title);
                    const nextExpenses = state.expenses.filter(exp => {
                        if (exp.description?.startsWith('Mission: ')) {
                            const missionTitle = exp.description.replace('Mission: ', '');
                            return activeMissionTitles.includes(missionTitle);
                        }
                        return true;
                    });

                    return {
                        initializedEventIds: nextIds,
                        expenses: nextExpenses,
                        accounts: {
                            ...state.accounts,
                            [email]: {
                                ...state.accounts[email],
                                initializedEventIds: nextIds,
                                expenses: nextExpenses
                            }
                        }
                    };
                });
            },

            setAvailabilityWindows: (windows: AvailabilityWindow[]) => {
                const email = get().currentUserEmail;
                if (!email) return;
                set((state) => ({
                    availabilityWindows: windows,
                    accounts: {
                        ...state.accounts,
                        [email]: { ...state.accounts[email], availabilityWindows: windows }
                    }
                }));
            },

            addAvailabilityWindow: (window: AvailabilityWindow) => {
                const email = get().currentUserEmail;
                if (!email) return;
                set((state) => {
                    const next = [...state.availabilityWindows, window];
                    return {
                        availabilityWindows: next,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], availabilityWindows: next }
                        }
                    };
                });
            },

            removeAvailabilityWindow: (id: string) => {
                const email = get().currentUserEmail;
                if (!email) return;
                set((state) => {
                    const next = state.availabilityWindows.filter(w => w.id !== id);
                    return {
                        availabilityWindows: next,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], availabilityWindows: next }
                        }
                    };
                });
            },

            toggleSavedEvent: (eventId: string) => {
                const email = get().currentUserEmail;
                if (!email) return;
                set((state) => {
                    const current = state.savedEventIds || [];
                    const next = current.includes(eventId)
                        ? current.filter(id => id !== eventId)
                        : [...current, eventId];
                    return {
                        savedEventIds: next,
                        accounts: {
                            ...state.accounts,
                            [email]: { ...state.accounts[email], savedEventIds: next }
                        }
                    };
                });
            },
        }),
        {
            name: 'escapade-v2-auth-storage',
            storage: createJSONStorage(() => localStorage),
            version: 1,
            partialize: (state) => ({ accounts: state.accounts }),
            migrate: (persisted) => {
                const legacy = persisted as Partial<Pick<AppState, 'accounts'>> | undefined;
                const accounts = Object.fromEntries(
                    Object.entries(legacy?.accounts ?? {}).map(([email, data]) => {
                        const userProfile: UserProfile & { password?: unknown } = { ...data.userProfile };
                        delete userProfile.password;
                        return [email, { ...data, userProfile }];
                    })
                );
                return { accounts };
            },
            merge: (persisted, current) => ({
                ...current,
                accounts: (persisted as Partial<Pick<AppState, 'accounts'>> | undefined)?.accounts ?? {},
            }),
        }
    )
);
