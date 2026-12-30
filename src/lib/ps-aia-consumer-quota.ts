import type { PrismaClient } from "@prisma/client";

/** Counts one of 30 requests per minute, or per day in the Pacific time Google resets its limits by. False when they are used up. */
export async function consumeAvailabilityQuota(
  db: Pick<PrismaClient, "$queryRaw">, consumerId: string, asOf?: Date, period: "minute" | "day" = "minute",
) {
  const rows = await db.$queryRaw<{ requests: number }[]>`
    INSERT INTO "PsAiaConsumerQuota" ("consumerId", "minute", "requests")
    VALUES (${consumerId}, date_trunc(${period}, COALESCE(${asOf ?? null}::timestamptz, statement_timestamp()), 'America/Los_Angeles'), 1)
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
