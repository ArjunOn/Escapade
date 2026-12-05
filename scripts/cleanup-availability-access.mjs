import { PrismaClient } from '@prisma/client';
import { retentionCutoff, retentionFixtureTarget } from './retention-fixture.mjs';

const { before, apply } = retentionCutoff('cleanup-availability-access.mjs');
const db = new PrismaClient({ datasourceUrl: retentionFixtureTarget('Availability audit') });
try {
  const where = { accessedAt: { lt: before } };
  if (apply) {
    const { count } = await db.psAiaAvailabilityAccess.deleteMany({ where });
    console.log(`Deleted ${count} availability access records.`);
  } else {
    const count = await db.psAiaAvailabilityAccess.count({ where });
    console.log(`Found ${count} availability access records before cutoff. Use --apply to delete them.`);
  }
} finally {
  await db.$disconnect();
}
