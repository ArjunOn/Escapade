import type { PrismaClient } from "@prisma/client";
import { merchantOnboardingEnabled, parseBusinessName } from "./merchant-application.ts";

export const merchantDraftFields = { id: true, title: true, description: true, createdAt: true } as const;

export function merchantDraftsEnabled() {
  return merchantOnboardingEnabled() && process.env.ESCAPADE_MERCHANT_DRAFTS_ENABLED === "true";
}

export function parseMerchantDraft(input: Record<string, unknown>) {
  const title = parseBusinessName(input.title);
  const description = typeof input.description === "string" ? input.description.trim() : "";
  return title && description && description.length <= 2000 && !description.includes("\u0000")
    ? { title, description } : null;
}

export async function listMerchantDrafts(db: Pick<PrismaClient, "merchantListingDraft">, userId: string, after: string | null) {
  const limit = 25;
  const rows = await db.merchantListingDraft.findMany({
    where: { application: { userId }, withdrawnAt: null, ...(after && { id: { gt: after } }) },
    select: merchantDraftFields, orderBy: { id: "asc" }, take: limit + 1,
  });
  return { drafts: rows.slice(0, limit), nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}

export function saveMerchantDraft(db: Pick<PrismaClient, "$transaction">, userId: string, operationId: string,
  input: NonNullable<ReturnType<typeof parseMerchantDraft>>) {
  return db.$transaction(async tx => {
    const [application] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "MerchantApplication" WHERE "userId" = ${userId} AND status = 'APPROVED' FOR SHARE
    `;
    if (!application) return { outcome: "unavailable" } as const;
    const key = { applicationId: application.id, operationId };
    const { count } = await tx.merchantListingDraft.createMany({ data: { ...key, ...input }, skipDuplicates: true });
    const { withdrawnAt, ...draft } = await tx.merchantListingDraft.findUniqueOrThrow({
      where: { applicationId_operationId: key }, select: { ...merchantDraftFields, withdrawnAt: true },
    });
    return !withdrawnAt && draft.title === input.title && draft.description === input.description
      ? { outcome: "saved", created: count === 1, draft } as const : { outcome: "conflict" } as const;
  }, { isolationLevel: "ReadCommitted" });
}
