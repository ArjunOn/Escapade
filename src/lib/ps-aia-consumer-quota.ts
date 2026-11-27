import type { PrismaClient } from "@prisma/client";

export async function consumeAvailabilityQuota(db: Pick<PrismaClient, "$queryRaw">, consumerId: string, asOf?: Date) {
  const rows = await db.$queryRaw<{ requests: number }[]>`
    INSERT INTO "PsAiaConsumerQuota" ("consumerId", "minute", "requests")
    VALUES (${consumerId}, date_trunc('minute', COALESCE(${asOf ?? null}::timestamptz, statement_timestamp())), 1)
    ON CONFLICT ("consumerId") DO UPDATE SET
      "requests" = CASE
        WHEN "PsAiaConsumerQuota"."minute" < EXCLUDED."minute" THEN 1
        ELSE "PsAiaConsumerQuota"."requests" + 1
      END,
      "minute" = EXCLUDED."minute"
    WHERE "PsAiaConsumerQuota"."minute" < EXCLUDED."minute"
      OR ("PsAiaConsumerQuota"."minute" = EXCLUDED."minute" AND "PsAiaConsumerQuota"."requests" < 30)
    RETURNING "requests"
  `;
  return rows.length === 1;
}
