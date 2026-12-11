import { lockOwnedBudget } from "./budget-lock.ts";
import type { PrismaClient } from "@prisma/client";
import { lockOwnedCommitment } from "./budget-commitment.ts";

export async function listBudgetExpenses(
  db: Pick<PrismaClient, "budgetPeriod" | "budgetExpense">, userId: string, periodId: string, after: string | null, category?: string | null,
) {
  const budget = await db.budgetPeriod.findFirst({ where: { id: periodId, userId }, select: { id: true } });
  if (!budget) return { outcome: "missing" } as const;
  const scope = { periodId, period: { userId }, ...(category !== undefined && { category }) };
  const anchor = after ? await db.budgetExpense.findFirst({
    where: { ...scope, id: after }, select: { id: true, occurredAt: true },
  }) : null;
  if (after && !anchor) return { outcome: "invalid_cursor" } as const;
  const limit = 25;
  const rows = await db.budgetExpense.findMany({
    where: { ...scope, ...(anchor && { OR: [
      { occurredAt: { lt: anchor.occurredAt } }, { occurredAt: anchor.occurredAt, id: { lt: anchor.id } },
    ] }) },
    orderBy: [{ occurredAt: "desc" }, { id: "desc" }], take: limit + 1,
    select: { id: true, commitmentId: true, description: true, category: true, categoryRevision: true, amountMinor: true, occurredAt: true },
  });
  const expenses = rows.slice(0, limit).map(row => ({ ...row, amountMinor: row.amountMinor.toString() }));
  return { outcome: "listed", expenses, nextCursor: rows.length > limit ? expenses[limit - 1].id : null } as const;
}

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
  const { commitmentId, category } = body;
  if (typeof commitmentId !== "string" || !commitmentId || commitmentId.length > 120 ||
      (category !== undefined && !validExpenseCategory(category))) return null;
  const parsed = parseExpenseAmountAndDate(body);
  return parsed ? { commitmentId, category: (category as string | undefined)?.trim() || null, ...parsed } : null;
}

export function parseDirectExpense(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const { operationId, description, category } = body;
  if (Object.hasOwn(body, "commitmentId") || typeof operationId !== "string" ||
      !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(operationId) ||
      (description !== undefined && (typeof description !== "string" || description.length > 160 ||
        /[\u0000-\u001f\u007f]/.test(description))) ||
      (category !== undefined && !validExpenseCategory(category))) return null;
  const parsed = parseExpenseAmountAndDate(body);
  return parsed ? { operationId: operationId.toLowerCase(), description: (description as string | undefined)?.trim() || null,
    category: (category as string | undefined)?.trim() || null, ...parsed } : null;
}

export function validExpenseCategory(value: unknown): value is string {
  return typeof value === "string" && value.length <= 60 && !/[\u0000-\u001f\u007f]/.test(value);
}

export function parseExpenseCategoryEdit(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { category, expectedRevision } = value as Record<string, unknown>;
  if (!validExpenseCategory(category) || typeof expectedRevision !== "number" ||
      !Number.isInteger(expectedRevision) || expectedRevision < 0 || expectedRevision >= 2_147_483_647) return null;
  return { category: category.trim() || null, expectedRevision };
}

export async function editExpenseCategory(
  db: Pick<PrismaClient, "budgetExpense">, userId: string, periodId: string, id: string,
  input: NonNullable<ReturnType<typeof parseExpenseCategoryEdit>>,
) {
  const scope = { id, periodId, period: { userId } };
  const { category, expectedRevision } = input;
  const updated = await db.budgetExpense.updateMany({
    where: { ...scope, categoryRevision: expectedRevision },
    data: { category, categoryRevision: { increment: 1 } },
  });
  if (updated.count) return "saved";
  const current = await db.budgetExpense.findFirst({ where: scope, select: { category: true, categoryRevision: true } });
  if (!current) return "missing";
  return current.category === category && current.categoryRevision === expectedRevision + 1 ? "saved" : "stale";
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
    const inserted = await tx.budgetExpense.createMany({
      data: { ...input, recordedCategory: input.category, periodId }, skipDuplicates: true,
    });
    const expense = await tx.budgetExpense.findUniqueOrThrow({
      where: { periodId_operationId: { periodId, operationId: input.operationId } },
    });
    const { recordedCategory, ...record } = expense;
    if (expense.amountMinor !== input.amountMinor || expense.description !== input.description || recordedCategory !== input.category ||
        +expense.occurredAt !== +input.occurredAt) return { outcome: "conflict" } as const;
    return { outcome: "recorded", created: inserted.count === 1,
      expense: { ...record, amountMinor: expense.amountMinor.toString() } } as const;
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

    const inserted = await tx.budgetExpense.createMany({
      data: { ...input, recordedCategory: input.category, periodId }, skipDuplicates: true,
    });
    const expense = await tx.budgetExpense.findUniqueOrThrow({
      where: { periodId_commitmentId: { periodId, commitmentId: input.commitmentId } },
    });
    const { recordedCategory, ...record } = expense;
    if (expense.amountMinor !== input.amountMinor || expense.occurredAt.getTime() !== input.occurredAt.getTime() ||
        recordedCategory !== input.category) {
      return { outcome: "conflict" } as const;
    }
    return {
      outcome: "settled",
      created: inserted.count === 1,
      expense: { ...record, amountMinor: expense.amountMinor.toString() },
    } as const;
  }, { isolationLevel: "ReadCommitted" });
}
