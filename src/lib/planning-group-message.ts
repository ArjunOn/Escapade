import type { PrismaClient } from "@prisma/client";
import { hasPlanningGroupPermission, lockPlanningGroup } from "./planning-group.ts";

const messageFields = { id: true, body: true, createdAt: true } as const;

export function groupMessagesEnabled() {
  return process.env.ESCAPADE_PRIVATE_GROUPS_ENABLED === "true" &&
    process.env.ESCAPADE_GROUP_MESSAGES_ENABLED === "true";
}

export function parseGroupMessage(value: unknown) {
  if (typeof value !== "string") return null;
  const body = value.replace(/\r\n?/g, "\n").trim();
  return body.length > 0 && body.length <= 1000 && !/[\u0000-\u0008\u000b-\u001f\u007f]/.test(body) ? body : null;
}

export function listGroupMessages(db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string, before: string | null) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length ||
        !await hasPlanningGroupPermission(tx, groupId, actorId, "read")) return null;
    const anchor = before ? await tx.planningGroupMessage.findFirst({
      where: { id: before, groupId }, select: { id: true, createdAt: true },
    }) : null;
    if (before && !anchor) return null;
    const limit = 25;
    const rows = await tx.planningGroupMessage.findMany({
      where: { groupId, withdrawnAt: null,
        author: { authUserId: { not: null }, adultEligibilityVerified: true, privatePlanningGroupAllowed: true },
        ...(anchor && { OR: [
          { createdAt: { lt: anchor.createdAt } }, { createdAt: anchor.createdAt, id: { lt: anchor.id } },
        ] }) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: limit + 1, select: { ...messageFields, authorId: true },
    });
    return {
      messages: rows.slice(0, limit).map(({ authorId, ...message }) => ({ ...message, mine: authorId === actorId })),
      nextCursor: rows.length > limit ? rows[limit - 1].id : null,
    };
  });
}

export function sendGroupMessage(db: Pick<PrismaClient, "$transaction">, groupId: string, actorId: string,
  operationId: string, body: string) {
  return db.$transaction(async tx => {
    if (!(await lockPlanningGroup(tx, groupId)).length ||
        !await hasPlanningGroupPermission(tx, groupId, actorId, "edit")) return { outcome: "missing" } as const;
    const key = { groupId, authorId: actorId, operationId };
    const existing = await tx.planningGroupMessage.findUnique({ where: { groupId_authorId_operationId: key },
      select: { ...messageFields, withdrawnAt: true } });
    if (existing) {
      const { withdrawnAt, ...message } = existing;
      return !withdrawnAt && message.body === body
        ? { outcome: "saved", created: false, message: { ...message, mine: true } } as const
        : { outcome: "conflict" } as const;
    }
    const message = await tx.planningGroupMessage.create({ data: { ...key, body }, select: messageFields });
    return { outcome: "saved", created: true, message: { ...message, mine: true } } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function withdrawGroupMessage(db: Pick<PrismaClient, "planningGroupMessage">,
  groupId: string, actorId: string, id: string) {
  const where = { id, groupId, authorId: actorId };
  const result = await db.planningGroupMessage.updateMany({
    where: { ...where, withdrawnAt: null }, data: { body: "", withdrawnAt: new Date() },
  });
  return result.count === 1 || Boolean(await db.planningGroupMessage.findFirst({
    where: { ...where, withdrawnAt: { not: null } }, select: { id: true },
  }));
}
