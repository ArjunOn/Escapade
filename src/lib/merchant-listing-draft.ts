import { createHash } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { isAllowlistedOperator } from "./operator-subject.ts";
import { merchantOnboardingEnabled, parseBusinessName } from "./merchant-application.ts";

export const merchantDraftFields = { id: true, title: true, description: true, referralUrl: true, createdAt: true, revision: true, submittedRevision: true, reviewDecision: true, reviewedAt: true, publishedAt: true, publicationVersion: true } as const;
type DraftInput = { title: string; description: string; referralUrl: string | null };

function fingerprint(operationId: string, input: DraftInput) {
  return createHash("sha256").update(JSON.stringify([operationId, input.title, input.description, ...(input.referralUrl ? [input.referralUrl] : [])])).digest("hex");
}

async function lockApprovedApplicant(tx: Prisma.TransactionClient, userId: string) {
  const [application] = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "MerchantApplication" WHERE "userId" = ${userId} AND status = 'APPROVED' FOR SHARE
  `;
  return application;
}

export function merchantDraftsEnabled() {
  return merchantOnboardingEnabled() && process.env.ESCAPADE_MERCHANT_DRAFTS_ENABLED === "true";
}

export function merchantReferralsEnabled() {
  return Boolean(process.env.ESCAPADE_MERCHANT_REFERRAL_ORIGINS?.trim());
}

function allowedReferral(value: unknown) {
  if (typeof value !== "string" || value.length > 1024 || /[\s\\?#]/.test(value) || !value.startsWith("https://")) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || !process.env.ESCAPADE_MERCHANT_REFERRAL_ORIGINS
      ?.split(",").some(origin => origin.trim() === url.origin)) return null;
    return url.href.length <= 1024 ? url.href : null;
  } catch {
    return null;
  }
}

export function parseMerchantDraft(input: Record<string, unknown>) {
  const title = parseBusinessName(input.title);
  const description = typeof input.description === "string" ? input.description.trim() : "";
  const suppliedReferral = input.referralUrl !== undefined && input.referralUrl !== null && input.referralUrl !== "";
  const referralUrl = suppliedReferral ? allowedReferral(input.referralUrl) : null;
  if (suppliedReferral && !referralUrl) return null;
  return title && description && description.length <= 2000 && !description.includes("\u0000")
    ? { title, description, referralUrl } : null;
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
  input: DraftInput) {
  return db.$transaction(async tx => {
    const application = await lockApprovedApplicant(tx, userId);
    if (!application) return { outcome: "unavailable" } as const;
    const key = { applicationId: application.id, operationId };
    const creationFingerprint = fingerprint(operationId, input);
    const { count } = await tx.merchantListingDraft.createMany({ data: { ...key, ...input, creationFingerprint }, skipDuplicates: true });
    const { withdrawnAt, creationFingerprint: prior, ...draft } = await tx.merchantListingDraft.findUniqueOrThrow({
      where: { applicationId_operationId: key }, select: { ...merchantDraftFields, withdrawnAt: true, creationFingerprint: true },
    });
    return !withdrawnAt && (prior ?? fingerprint(operationId, draft)) === creationFingerprint
      ? { outcome: "saved", created: count === 1, draft } as const : { outcome: "conflict" } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export function editMerchantDraft(db: Pick<PrismaClient, "$transaction">, userId: string, id: string,
  input: DraftInput & { expectedRevision: number; editId: string }) {
  return db.$transaction(async tx => {
    const application = await lockApprovedApplicant(tx, userId);
    if (!application) return { outcome: "unavailable" } as const;
    const [locked] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "MerchantListingDraft" WHERE id = ${id}
        AND "applicationId" = ${application.id} AND "withdrawnAt" IS NULL FOR UPDATE
    `;
    if (!locked) return { outcome: "unavailable" } as const;
    const { creationFingerprint, operationId, lastEditId, ...draft } = await tx.merchantListingDraft.findUniqueOrThrow({
      where: { id }, select: { ...merchantDraftFields, creationFingerprint: true, operationId: true, lastEditId: true },
    });
    const { editId, expectedRevision, title, description, referralUrl } = input;
    if (lastEditId === editId) return draft.revision === expectedRevision + 1 && draft.title === title && draft.description === description && draft.referralUrl === referralUrl
      ? { outcome: "saved", draft } as const : { outcome: "conflict" } as const;
    if (draft.revision !== expectedRevision) return { outcome: "conflict" } as const;
    const updated = await tx.merchantListingDraft.update({
      where: { id }, data: { title, description, referralUrl, lastEditId: editId, revision: { increment: 1 },
        publishedAt: null, submittedRevision: null, reviewDecision: null, reviewedAt: null, reviewedBySubject: null,
        creationFingerprint: creationFingerprint ?? fingerprint(operationId, draft) }, select: merchantDraftFields,
    });
    return { outcome: "saved", draft: updated } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export function submitMerchantDraft(db: Pick<PrismaClient, "$transaction">, userId: string, id: string, expectedRevision: number) {
  return db.$transaction(async tx => {
    const application = await lockApprovedApplicant(tx, userId);
    if (!application) return { outcome: "unavailable" } as const;
    const where = { id, applicationId: application.id, withdrawnAt: null };
    const drafts = await tx.merchantListingDraft.updateManyAndReturn({
      where: { ...where, revision: expectedRevision },
      data: { submittedRevision: expectedRevision },
      select: merchantDraftFields,
    });
    if (drafts.length) return { outcome: "submitted", draft: drafts[0] } as const;
    const exists = await tx.merchantListingDraft.count({ where });
    return { outcome: exists ? "conflict" : "unavailable" } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export function merchantListingsEnabled() {
  return merchantDraftsEnabled() && process.env.ESCAPADE_MERCHANT_LISTINGS_ENABLED === "true";
}

export function setMerchantListingPublication(db: Pick<PrismaClient, "$transaction">, userId: string,
  input: { id: string; revision: number; version: number; published: boolean }) {
  return db.$transaction(async tx => {
    const application = await lockApprovedApplicant(tx, userId);
    if (!application) return { outcome: "unavailable" } as const;
    const { id, revision, version, published } = input;
    const where = { id, applicationId: application.id, withdrawnAt: null };
    const [draft] = await tx.merchantListingDraft.updateManyAndReturn({
      where: { ...where, revision, reviewDecision: "APPROVED", publicationVersion: version,
        publishedAt: published ? null : { not: null } },
      data: { publishedAt: published ? new Date() : null, publicationVersion: { increment: 1 } },
      select: merchantDraftFields,
    });
    if (draft) return { outcome: "saved", draft } as const;
    const current = await tx.merchantListingDraft.findFirst({ where, select: merchantDraftFields });
    if (!current) return { outcome: "unavailable" } as const;
    if (current.revision === revision && current.reviewDecision === "APPROVED" &&
        current.publicationVersion === version + 1 && Boolean(current.publishedAt) === published) {
      return { outcome: "saved", draft: current } as const;
    }
    return { outcome: "conflict" } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export function canReadMerchantListings(subject: string) {
  return merchantListingsEnabled() && isAllowlistedOperator(subject, process.env.ESCAPADE_MERCHANT_LISTING_READER_SUBJECTS);
}

export const listingCursorPattern = /^[a-z0-9]{1,100}$/;

export async function listPublishedMerchantListings(db: Pick<PrismaClient, "merchantListingDraft">, after: string | null) {
  const limit = 25;
  const rows = await db.merchantListingDraft.findMany({
    where: { publishedAt: { not: null }, application: { status: "APPROVED" }, ...(after !== null && { id: { gt: after } }) },
    orderBy: { id: "asc" }, take: limit + 1, select: { id: true, title: true, description: true, referralUrl: true },
  });
  const listings = rows.slice(0, limit).map(row => ({ ...row, referralUrl: allowedReferral(row.referralUrl) }));
  return { listings, nextCursor: rows.length > limit ? rows[limit - 1].id : null };
}
