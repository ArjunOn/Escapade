import { lockOwnedBudget } from "./budget-lock.ts";
import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export function parseCommitment(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { operationId, amountMinor, plannerSlotId } = value as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof amountMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(amountMinor)) return null;
  if (plannerSlotId !== undefined && (typeof plannerSlotId !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(plannerSlotId))) return null;
  const amount = BigInt(amountMinor);
  if (amount > BigInt("9223372036854775807")) return null;
  return { operationId, amountMinor: amount, plannerSlotId: typeof plannerSlotId === "string" ? plannerSlotId : null };
}

export async function createBudgetCommitment(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  periodId: string,
  input: NonNullable<ReturnType<typeof parseCommitment>>,
) {
  return db.$transaction(async (tx) => {
    const period = await lockOwnedBudget(tx, userId, periodId);
    if (!period) return { outcome: "missing" } as const;

    if (input.plannerSlotId) {
      const [slot] = await tx.$queryRaw<{ startsAt: Date; endsAt: Date }[]>`
        SELECT "startsAt", "endsAt" FROM "PlannerSlot"
        WHERE id = ${input.plannerSlotId} AND "userId" = ${userId} AND "cancelledAt" IS NULL
        FOR UPDATE
      `;
      if (!slot) return { outcome: "slot_missing" } as const;
      if (slot.startsAt < period.startsAt || slot.endsAt > period.endsAt) return { outcome: "slot_outside_period" } as const;
    }

    const id = "commit_" + createHash("sha256")
      .update(JSON.stringify([period.id, input.operationId])).digest("hex");
    const inserted = await tx.budgetCommitment.createMany({
      data: { id, periodId: period.id, amountMinor: input.amountMinor, plannerSlotId: input.plannerSlotId },
      skipDuplicates: true,
    });
    const row = await tx.budgetCommitment.findUnique({
      where: { periodId_id: { periodId: period.id, id } },
    });
    if (!row || row.cancelledAt || row.amountMinor !== input.amountMinor || row.plannerSlotId !== input.plannerSlotId) return { outcome: "conflict" } as const;
    return {
      outcome: "saved",
      created: inserted.count === 1,
      commitment: { ...row, amountMinor: row.amountMinor.toString() },
    } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function lockOwnedCommitment(
  tx: Pick<PrismaClient, "$queryRaw">,
  userId: string,
  periodId: string,
  commitmentId: string,
) {
  const [row] = await tx.$queryRaw<{ cancelledAt: Date | null; startsAt: Date; endsAt: Date }[]>`
    SELECT c."cancelledAt", p."startsAt", p."endsAt"
    FROM "BudgetCommitment" c JOIN "BudgetPeriod" p ON p.id = c."periodId"
    WHERE c.id = ${commitmentId} AND c."periodId" = ${periodId} AND p."userId" = ${userId}
    FOR UPDATE OF c
  `;
  return row ?? null;
}

export async function cancelBudgetCommitment(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  periodId: string,
  commitmentId: string,
) {
  return db.$transaction(async tx => {
    if (!await lockOwnedBudget(tx, userId, periodId)) return "missing";
    const row = await lockOwnedCommitment(tx, userId, periodId, commitmentId);
    if (!row) return "missing";
    if (row.cancelledAt) return "cancelled";
    const key = { periodId, commitmentId };
    if (await tx.budgetExpense.findUnique({ where: { periodId_commitmentId: key }, select: { id: true } })) {
      return "settled";
    }
    await tx.budgetCommitment.update({
      where: { periodId_id: { periodId, id: commitmentId } },
      data: { cancelledAt: new Date() },
    });
    return "cancelled";
  }, { isolationLevel: "ReadCommitted" });
}

export async function listBudgetCommitments(
  db: Pick<PrismaClient, "budgetPeriod">,
  userId: string,
  periodId: string,
  after: string | null,
) {
  const limit = 25;
  const period = await db.budgetPeriod.findFirst({
    where: { id: periodId, userId },
    select: { commitments: {
      where: after ? { id: { gt: after } } : undefined,
      orderBy: { id: "asc" },
      take: limit + 1,
      select: { id: true, amountMinor: true, plannerSlotId: true, cancelledAt: true, expense: { select: { id: true } } },
    } },
  });
  if (!period) return null;
  const rows = period.commitments.slice(0, limit);
  return {
    commitments: rows.map(({ id, amountMinor, plannerSlotId, cancelledAt, expense }) => ({
      id, plannerSlotId, amountMinor: amountMinor.toString(),
      status: cancelledAt ? "cancelled" : expense ? "settled" : "outstanding",
    })),
    nextCursor: period.commitments.length > limit ? rows[rows.length - 1].id : null,
  };
}
