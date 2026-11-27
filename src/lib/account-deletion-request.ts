import type { PrismaClient } from "@prisma/client";

const fields = { id: true, requestedAt: true, cancelledAt: true } as const;

export function readPendingDeletion(db: Pick<PrismaClient, "accountDeletionRequest">, userId: string) {
  return db.accountDeletionRequest.findFirst({
    where: { userId, cancelledAt: null }, select: fields,
  });
}

export async function submitDeletionRequest(
  db: Pick<PrismaClient, "$transaction">, userId: string, operationId: string,
) {
  return db.$transaction(async tx => {
    const [owner] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${userId} AND "authUserId" IS NOT NULL FOR UPDATE
    `;
    if (!owner) return { outcome: "missing" } as const;
    const attempt = await tx.accountDeletionRequest.findUnique({
      where: { id: operationId }, select: { ...fields, userId: true },
    });
    if (attempt) {
      if (attempt.userId !== userId || attempt.cancelledAt) return { outcome: "conflict" } as const;
      return { outcome: "pending", request: { id: attempt.id, requestedAt: attempt.requestedAt } } as const;
    }
    const pending = await readPendingDeletion(tx, userId);
    if (pending) return { outcome: "conflict" } as const;
    const created = await tx.accountDeletionRequest.createMany({ data: { id: operationId, userId }, skipDuplicates: true });
    if (!created.count) return { outcome: "conflict" } as const;
    const request = await tx.accountDeletionRequest.findUniqueOrThrow({
      where: { id: operationId }, select: { id: true, requestedAt: true },
    });
    return { outcome: "created", request } as const;
  });
}

export async function cancelDeletionRequest(
  db: Pick<PrismaClient, "$transaction">, userId: string, id: string,
) {
  return db.$transaction(async tx => {
    const [owner] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "User" WHERE id = ${userId} AND "authUserId" IS NOT NULL FOR UPDATE
    `;
    if (!owner) return false;
    const record = await tx.accountDeletionRequest.findFirst({ where: { id, userId }, select: fields });
    if (!record) return false;
    if (!record.cancelledAt) await tx.accountDeletionRequest.update({
      where: { id }, data: { cancelledAt: new Date() }, select: { id: true },
    });
    return true;
  });
}
