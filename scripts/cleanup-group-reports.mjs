import { PrismaClient } from '@prisma/client';
import { retentionCutoff, retentionFixtureTarget } from './retention-fixture.mjs';

const { before, apply } = retentionCutoff('cleanup-group-reports.mjs');
const db = new PrismaClient({ datasourceUrl: retentionFixtureTarget('Group report') });
try {
  const where = { reviewedAt: { lt: before } };
  if (apply) {
    const { count } = await db.planningGroupReport.deleteMany({ where });
    console.log(`Deleted ${count} reviewed group reports.`);
  } else {
    const count = await db.planningGroupReport.count({ where });
    console.log(`Found ${count} reviewed group reports before cutoff. Use --apply to delete them.`);
  }
} finally {
  await db.$disconnect();
}
