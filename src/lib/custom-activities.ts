import type { PrismaClient } from "@prisma/client";

export function parseCustomActivity(input: unknown) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const { operationId, title, category, description, costMinor, lat, lng } = input as Record<string, unknown>;
  if (typeof operationId !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(operationId) ||
      typeof title !== "string" || !title.trim() || title.trim().length > 160 ||
      typeof category !== "string" || !category.trim() || category.trim().length > 80 ||
      (description != null && (typeof description !== "string" || description.trim().length > 2000)) ||
      typeof costMinor !== "string" || !/^(?:0|[1-9]\d{0,18})$/.test(costMinor)) return null;
  const cost = BigInt(costMinor);
  if (cost > BigInt("9223372036854775807")) return null;
  if ((lat != null || lng != null) &&
      (typeof lat !== "number" || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
       typeof lng !== "number" || !Number.isFinite(lng) || Math.abs(lng) > 180)) return null;
  return { operationId, title: title.trim(), category: category.trim(),
    lat: typeof lat === "number" ? lat : null, lng: typeof lng === "number" ? lng : null,
    description: typeof description === "string" ? description.trim() || null : null, costMinor: cost };
}

const fields = { id: true, title: true, category: true, description: true, costMinor: true, lat: true, lng: true } as const;

export async function createCustomActivity(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  input: NonNullable<ReturnType<typeof parseCustomActivity>>,
) {
  return db.$transaction(async tx => {
    const inserted = await tx.activity.createMany({ data: { ...input, userId }, skipDuplicates: true });
    const row = await tx.activity.findUniqueOrThrow({
      where: { userId_operationId: { userId, operationId: input.operationId } },
      select: fields,
    });
    if (row.title !== input.title || row.description !== input.description ||
        row.category !== input.category || row.costMinor !== input.costMinor ||
        row.lat !== input.lat || row.lng !== input.lng) return { outcome: "conflict" } as const;
    return { outcome: "saved", created: inserted.count === 1,
      activity: { ...row, costMinor: row.costMinor.toString(), currency: "USD" } } as const;
  }, { isolationLevel: "ReadCommitted" });
}

export async function listCustomActivities(
  db: Pick<PrismaClient, "activity">,
  userId: string,
  filters: { text: string; category: string; after: string | null },
) {
  const limit = 25;
  const rows = await db.activity.findMany({
    where: {
      userId, operationId: { not: null },
      ...(filters.after && { id: { gt: filters.after } }),
      ...(filters.category && { category: { equals: filters.category, mode: "insensitive" } }),
      ...(filters.text && { OR: [
        { title: { contains: filters.text, mode: "insensitive" } },
        { description: { contains: filters.text, mode: "insensitive" } },
      ] }),
    },
    orderBy: { id: "asc" }, select: fields, take: limit + 1,
  });
  return {
    activities: rows.slice(0, limit).map(row => ({ ...row, costMinor: row.costMinor.toString(), currency: "USD" })),
    nextCursor: rows.length > limit ? rows[limit - 1].id : null,
  };
}
