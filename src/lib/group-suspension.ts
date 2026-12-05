import type { PrismaClient } from "@prisma/client";
import { lockPlanningGroup } from "./planning-group.ts";

export function changeGroupSuspension(
  db: Pick<PrismaClient, "$transaction">,
  input: { groupId: string; operationId: string; operatorSubject: string; reportId: string | null; expectedSuspendedAt: Date | null },
) {
  return db.$transaction(async tx => {
    const [group] = await lockPlanningGroup(tx, input.groupId);
    if (!group) return "missing";
    const suspended = input.reportId !== null;
    const { groupId, operationId, operatorSubject, reportId, expectedSuspendedAt } = input;
    const previous = await tx.planningGroupSafetyAction.findUnique({
      where: { groupId_operationId: { groupId, operationId } },
    });
    if (previous) return previous.operatorSubject === operatorSubject && previous.reportId === reportId ? "saved" : "conflict";
    if (Boolean(group.suspendedAt) === suspended) return "conflict";
    if (!suspended && group.suspendedAt?.getTime() !== expectedSuspendedAt?.getTime()) return "conflict";
    if (suspended) {
      const [report] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "PlanningGroupReport" WHERE id = ${reportId} AND "groupId" = ${groupId}
          AND "escalatedAt" IS NOT NULL AND "reviewedAt" IS NULL FOR SHARE
      `;
      if (!report) return "missing";
    }
    const now = new Date();
    await tx.planningGroup.update({ where: { id: groupId }, data: { suspendedAt: suspended ? now : null } });
    await tx.planningGroupSafetyAction.create({ data: { groupId, operationId, operatorSubject, reportId, suspended, createdAt: now } });
    return "saved";
  });
}
