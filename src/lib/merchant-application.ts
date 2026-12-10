import type { PrismaClient } from "@prisma/client";
import { isAllowlistedOperator } from "./operator-subject.ts";

export const merchantApplicationFields = { id: true, businessName: true, status: true, createdAt: true, reviewedAt: true } as const;

export function merchantOnboardingEnabled() {
  return process.env.ESCAPADE_MERCHANT_ONBOARDING_ENABLED === "true";
}

export function merchantReviewEnabled() {
  return merchantOnboardingEnabled() && process.env.ESCAPADE_MERCHANT_REVIEW_ENABLED === "true";
}

export function isMerchantReviewer(subject: string) {
  return isAllowlistedOperator(subject, process.env.ESCAPADE_MERCHANT_REVIEW_SUBJECTS);
}

export function parseBusinessName(value: unknown) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length > 0 && name.length <= 120 && !/[\u0000-\u001f\u007f]/.test(name) ? name : null;
}

export function saveMerchantApplication(db: Pick<PrismaClient, "$transaction">, userId: string, businessName: string) {
  return db.$transaction(async tx => {
    const { count } = await tx.merchantApplication.createMany({ data: { userId, businessName }, skipDuplicates: true });
    const application = await tx.merchantApplication.findUniqueOrThrow({ where: { userId }, select: merchantApplicationFields });
    return application.businessName === businessName ? { application, created: count === 1 } : null;
  }, { isolationLevel: "ReadCommitted" });
}
