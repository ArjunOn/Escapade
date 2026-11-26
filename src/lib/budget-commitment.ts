import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

export function parseCommitment(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { operationId, amountMinor } = value as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof amountMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(amountMinor)) return null;
  const amount = BigInt(amountMinor);
  if (amount > BigInt("9223372036854775807")) return null;
  return { operationId, amountMinor: amount };
}

export async function createBudgetCommitment(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  periodId: string,
  input: NonNullable<ReturnType<typeof parseCommitment>>,
) {
  return db.$transaction(async (tx) => {
    const period = await tx.budgetPeriod.findFirst({
      where: { id: periodId, userId },
      select: { id: true },
    });
    if (!period) return { outcome: "missing" } as const;

    const id = "commit_" + createHash("sha256")
      .update(JSON.stringify([period.id, input.operationId])).digest("hex");
    const inserted = await tx.budgetCommitment.createMany({
      data: { id, periodId: period.id, amountMinor: input.amountMinor },
      skipDuplicates: true,
    });
    const row = await tx.budgetCommitment.findUniqueOrThrow({
      where: { periodId_id: { periodId: period.id, id } },
    });
    if (row.amountMinor !== input.amountMinor) return { outcome: "conflict" } as const;
    return {
      outcome: "saved",
      created: inserted.count === 1,
      commitment: { ...row, amountMinor: row.amountMinor.toString() },
    } as const;
  }, { isolationLevel: "ReadCommitted" });
}
