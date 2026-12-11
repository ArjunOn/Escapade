import { Prisma, type PrismaClient } from "@prisma/client";

function utcInstant(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value ? date : null;
}

export function parseBudgetPeriod(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  const startsAt = utcInstant(body.startsAt);
  const endsAt = utcInstant(body.endsAt);
  if (!startsAt || !endsAt || startsAt >= endsAt ||
      typeof body.currency !== "string" || !/^[A-Z]{3}$/.test(body.currency) ||
      typeof body.limitMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(body.limitMinor)) return null;
  const limitMinor = BigInt(body.limitMinor);
  if (limitMinor > BigInt("9223372036854775807")) return null;
  return { startsAt, endsAt, currency: body.currency, limitMinor };
}

export async function createBudgetPeriod(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  input: NonNullable<ReturnType<typeof parseBudgetPeriod>>,
) {
  return db.$transaction(async (tx) => {
    const key = { userId, startsAt: input.startsAt, endsAt: input.endsAt, currency: input.currency };
    const inserted = await tx.budgetPeriod.createMany({ data: { ...key, limitMinor: input.limitMinor }, skipDuplicates: true });
    const budget = await tx.budgetPeriod.findUniqueOrThrow({ where: { userId_startsAt_endsAt_currency: key } });
    if (budget.limitMinor !== input.limitMinor) return { outcome: "conflict" } as const;
    const { id, currency, startsAt, endsAt, limitMinor } = budget;
    return { outcome: "saved", created: inserted.count === 1,
      budget: { id, currency, startsAt, endsAt, limitMinor: limitMinor.toString() } } as const;
  }, { isolationLevel: "ReadCommitted" });
}

type BudgetSummary = {
  id: string;
  currency: string;
  startsAt: Date;
  endsAt: Date;
  limitMinor: string;
  spentMinor: string;
  outstandingMinor: string;
  remainingMinor: string;
};

function budgetSummaries(db: Pick<PrismaClient, "$queryRaw">, periods: Prisma.Sql) {
  return db.$queryRaw<BudgetSummary[]>`
    SELECT p.id, p.currency, p."startsAt", p."endsAt", p."limitMinor"::text AS "limitMinor",
      actual.amount::text AS "spentMinor", pending.amount::text AS "outstandingMinor",
      (p."limitMinor" - actual.amount - pending.amount)::text AS "remainingMinor"
    FROM (${periods}) p
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(e."amountMinor"), 0) AS amount
      FROM "BudgetExpense" e WHERE e."periodId" = p.id
    ) actual
    CROSS JOIN LATERAL (
      SELECT COALESCE(SUM(c."amountMinor"), 0) AS amount
      FROM "BudgetCommitment" c WHERE c."periodId" = p.id AND c."cancelledAt" IS NULL AND NOT EXISTS (
        SELECT 1 FROM "BudgetExpense" e WHERE e."periodId" = p.id AND e."commitmentId" = c.id
      )
    ) pending
    ORDER BY p."endsAt", p.id
  `;
}

export async function getBudgetSummary(db: Pick<PrismaClient, "$queryRaw">, userId: string, id: string) {
  const [summary] = await budgetSummaries(db, Prisma.sql`
    SELECT id, currency, "startsAt", "endsAt", "limitMinor"
    FROM "BudgetPeriod" WHERE id = ${id} AND "userId" = ${userId}
  `);
  return summary ?? null;
}

export async function listActiveBudgetSummaries(db: Pick<PrismaClient, "$queryRaw">, userId: string, at = new Date()) {
  const budgets = await budgetSummaries(db, Prisma.sql`
    SELECT id, currency, "startsAt", "endsAt", "limitMinor"
    FROM "BudgetPeriod" WHERE "userId" = ${userId} AND "startsAt" <= ${at} AND "endsAt" > ${at}
    ORDER BY "endsAt", id
    LIMIT 6
  `);
  return { budgets: budgets.slice(0, 5), hasMore: budgets.length > 5 };
}

export async function getBudgetSpendingPace(
  db: Pick<PrismaClient, "$queryRaw">, userId: string, id: string, asOf: Date,
) {
  const [estimate] = await db.$queryRaw<{ projectedMinor: string }[]>`
    SELECT DIV(actual.amount * elapsed.total_ms + elapsed.passed_ms - 1,
      NULLIF(elapsed.passed_ms, 0))::text AS "projectedMinor"
    FROM "BudgetPeriod" p
    CROSS JOIN LATERAL (
      SELECT EXTRACT(EPOCH FROM (p."endsAt" - p."startsAt")) * 1000 AS total_ms,
        EXTRACT(EPOCH FROM (${asOf}::timestamptz - p."startsAt")) * 1000 AS passed_ms
    ) elapsed
    CROSS JOIN LATERAL (
      SELECT SUM(e."amountMinor") AS amount
      FROM "BudgetExpense" e WHERE e."periodId" = p.id
        AND e."occurredAt" >= p."startsAt" AND e."occurredAt" <= ${asOf}
    ) actual
    WHERE p.id = ${id} AND p."userId" = ${userId} AND actual.amount > 0
      AND ${asOf}::timestamptz - p."startsAt" >= interval '24 hours' AND ${asOf} < p."endsAt"
  `;
  return estimate ?? null;
}

export async function getBudgetExpenseCategories(db: Pick<PrismaClient, "$queryRaw">, userId: string, id: string) {
  return db.$queryRaw<{ category: string | null; spentMinor: string }[]>`
    SELECT e.category, SUM(e."amountMinor")::text AS "spentMinor"
    FROM "BudgetExpense" e
    JOIN "BudgetPeriod" p ON p.id = e."periodId"
    WHERE p.id = ${id} AND p."userId" = ${userId}
    GROUP BY e.category
    ORDER BY SUM(e."amountMinor") DESC, e.category ASC NULLS LAST
    LIMIT 25
  `;
}

export async function listBudgetPeriods(db: Pick<PrismaClient, "budgetPeriod">, userId: string, after: string | null) {
  const limit = 25;
  const rows = await db.budgetPeriod.findMany({
    where: { userId, ...(after && { id: { gt: after } }) },
    orderBy: { id: "asc" },
    take: limit + 1,
    select: { id: true, currency: true, startsAt: true, endsAt: true, limitMinor: true },
  });
  const page = rows.slice(0, limit);
  return {
    budgets: page.map(row => ({ ...row, limitMinor: row.limitMinor.toString() })),
    nextCursor: rows.length > limit ? page[page.length - 1].id : null,
  };
}
