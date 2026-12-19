import { parseISO } from "date-fns";
import { formatLedgerAmount, minorToAmountInput, usdInputToMinor } from "./budget-display.ts";

const hundred = BigInt(100);
const zero = BigInt(0);

// Existing records are dollar numbers. Interpret their decimal representation
// and round old sub-cent amounts away from zero at the half-cent boundary.
function legacyCents(dollars: number): bigint {
  if (!Number.isFinite(dollars)) return zero;
  const absolute = Math.abs(dollars);
  if (absolute < 0.005) return zero;
  if (Number.isInteger(absolute)) return BigInt(dollars) * hundred;

  const [whole, fraction = ""] = String(absolute).split(".");
  const padded = fraction.padEnd(3, "0");
  const cents = BigInt(whole) * hundred + BigInt(padded.slice(0, 2)) +
    (padded[2] >= "5" ? BigInt(1) : zero);
  return dollars < 0 ? -cents : cents;
}

// The browser-only account store still uses dollar numbers. Reject new values
// that would display or reload with a different cent value.
export function parseBrowserUsd(input: string): number | null {
  const decimal = input.trim().replace(/^\.(?=\d)/, "0.").replace(/^(\d+)\.$/, "$1");
  const minor = usdInputToMinor(decimal);
  if (minor === null || BigInt(minor) > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  const dollars = Number(minor) / 100;
  return usdInputToMinor(String(dollars)) === minor && usdInputToMinor(dollars.toFixed(2)) === minor ? dollars : null;
}

function sumCents(values: Iterable<number>): bigint {
  let total = zero;
  for (const value of values) total += legacyCents(value);
  return total;
}

export function sumUsd(values: Iterable<number>): number {
  return Number(sumCents(values)) / 100;
}

export function formatUsdAmount(dollars: number): string {
  return formatLedgerAmount(legacyCents(dollars).toString(), "USD", "en-US");
}

export function usdAmountInput(dollars: number): string {
  return minorToAmountInput(legacyCents(dollars).toString(), "USD");
}

export function summarizeUsdBudget(limit: number, expenses: readonly { amount: number }[]) {
  const spent = sumCents(expenses.map(({ amount }) => amount));
  const limitMinor = legacyCents(limit);
  const balance = limitMinor - spent;
  const remaining = balance > zero ? balance : zero;
  return {
    totalSpentMinor: spent.toString(),
    limitMinor: limitMinor.toString(),
    budgetLimitMinor: (limitMinor > zero ? limitMinor : zero).toString(),
    remainingMinor: remaining.toString(),
    totalSpent: Number(spent) / 100,
    remaining: Number(remaining) / 100,
  };
}

export function expensesInRange<T extends { date?: string }>(expenses: readonly T[], range: { from: Date; to: Date }) {
  return expenses.filter(expense => {
    if (!expense.date) return false;
    const date = parseISO(expense.date);
    return date >= range.from && date < range.to;
  });
}

export function summarizePlannerBudget(
  limit: number,
  expenses: readonly { id: string; amount: number; date?: string }[],
  activities: readonly { cost: number; expenseId?: string }[],
  range?: { from: Date; to: Date },
) {
  const recordedExpenses = new Set(expenses.map(({ id }) => id));
  const outstanding = sumCents(activities.filter(({ expenseId }) =>
    expenseId === undefined || !recordedExpenses.has(expenseId)).map(({ cost }) => cost));
  const spending = range ? expensesInRange(expenses, range) : expenses;
  const balance = legacyCents(limit) - sumCents(spending.map(({ amount }) => amount)) - outstanding;
  return {
    outstanding: Number(outstanding) / 100,
    remaining: Number(balance > zero ? balance : zero) / 100,
    overBudget: balance < zero,
  };
}
