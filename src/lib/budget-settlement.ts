import { lockOwnedBudget } from "./budget-lock.ts";
import type { PrismaClient } from "@prisma/client";
import { lockOwnedCommitment } from "./budget-commitment.ts";

function parseExpenseAmountAndDate({ amountMinor, occurredAt }: Record<string, unknown>) {
  if (typeof amountMinor !== "string" || !/^[1-9]\d{0,18}$/.test(amountMinor) ||
      typeof occurredAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(occurredAt)) return null;
  const amount = BigInt(amountMinor);
  const date = new Date(occurredAt);
  if (amount > BigInt("9223372036854775807") || !Number.isFinite(date.getTime()) ||
      date.toISOString() !== occurredAt) return null;
  return { amountMinor: amount, occurredAt: date };
}

export function parseSettlement(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const { commitmentId } = body;
  if (typeof commitmentId !== "string" || !commitmentId || commitmentId.length > 120) return null;
  const parsed = parseExpenseAmountAndDate(body);
  return parsed ? { commitmentId, ...parsed } : null;
}

export function parseDirectExpense(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const { operationId, description } = body;
  if (Object.hasOwn(body, "commitmentId") || typeof operationId !== "string" ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(operationId) ||
      (description !== undefined && (typeof description !== "string" || description.length > 160 ||
        /[\u0000-\u001f\u007f]/.test(description)))) return null;
  const parsed = parseExpenseAmountAndDate(body);
  return parsed ? { operationId: operationId.toLowerCase(), description: (description as string | undefined)?.trim() || null, ...parsed } : null;
}

export async function recordDirectExpense(
  db: Pick<PrismaClient, "$transaction">, userId: string, periodId: string,
  input: NonNullable<ReturnType<typeof parseDirectExpense>>,
) {
  return db.$transaction(async tx => {
    const budget = await lockOwnedBudget(tx, userId, periodId);
    if (!budget) return { outcome: "missing" } as const;
    if (input.occurredAt < budget.startsAt || input.occurredAt >= budget.endsAt) {
      return { outcome: "outside_period" } as const;
    }
    const inserted = await tx.budgetExpense.createMany({ data: { ...input, periodId }, skipDuplicates: true });
    const expense = await tx.budgetExpense.findUniqueOrThrow({
      where: { periodId_operationId: { periodId, operationId: input.operationId } },
    });
    if (expense.amountMinor !== input.amountMinor || expense.description !== input.description ||
        +expense.occurredAt !== +input.occurredAt) return { outcome: "conflict" } as const;
    return { outcome: "recorded", created: inserted.count === 1,
      expense: { ...expense, amountMinor: expense.amountMinor.toString() } } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function settleBudgetCommitment(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  periodId: string,
  input: NonNullable<ReturnType<typeof parseSettlement>>,
) {
  return db.$transaction(async (tx) => {
    if (!await lockOwnedBudget(tx, userId, periodId)) return { outcome: "missing" } as const;
    const commitment = await lockOwnedCommitment(tx, userId, periodId, input.commitmentId);
    if (!commitment) return { outcome: "missing" } as const;
    if (commitment.cancelledAt) return { outcome: "cancelled" } as const;
    if (input.occurredAt < commitment.startsAt || input.occurredAt >= commitment.endsAt) {
      return { outcome: "outside_period" } as const;
    }

    const inserted = await tx.budgetExpense.createMany({ data: { ...input, periodId }, skipDuplicates: true });
    const expense = await tx.budgetExpense.findUniqueOrThrow({
      where: { periodId_commitmentId: { periodId, commitmentId: input.commitmentId } },
    });
    if (expense.amountMinor !== input.amountMinor || expense.occurredAt.getTime() !== input.occurredAt.getTime()) {
      return { outcome: "conflict" } as const;
    }
    return {
      outcome: "settled",
      created: inserted.count === 1,
      expense: { ...expense, amountMinor: expense.amountMinor.toString() },
    } as const;
  }, { isolationLevel: "ReadCommitted" });
}
