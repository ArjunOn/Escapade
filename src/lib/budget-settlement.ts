import { lockOwnedBudget } from "./budget-lock.ts";
import type { PrismaClient } from "@prisma/client";
import { lockOwnedCommitment } from "./budget-commitment.ts";

export function parseSettlement(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { commitmentId, amountMinor, occurredAt } = value as Record<string, unknown>;
  if (typeof commitmentId !== "string" || !commitmentId || commitmentId.length > 120 ||
      typeof amountMinor !== "string" || !/^[1-9]\d{0,18}$/.test(amountMinor) ||
      typeof occurredAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(occurredAt)) return null;
  const amount = BigInt(amountMinor);
  const date = new Date(occurredAt);
  if (amount > BigInt("9223372036854775807") || !Number.isFinite(date.getTime()) ||
      date.toISOString() !== occurredAt) return null;
  return { commitmentId, amountMinor: amount, occurredAt: date };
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
