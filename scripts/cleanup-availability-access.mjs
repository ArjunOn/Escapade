import { PrismaClient } from '@prisma/client';

const [, , option, value, apply, ...extra] = process.argv;
const before = new Date(value ?? '');
if (option !== '--before' || !Number.isFinite(+before) || before.toISOString() !== value || before > new Date() ||
    (apply !== undefined && apply !== '--apply') || extra.length) {
  throw new Error('Usage: node scripts/cleanup-availability-access.mjs --before <past UTC ISO timestamp> [--apply]');
}

const invalidTarget = 'Availability audit cleanup requires the isolated loopback Escapade database.';
let target;
try {
  target = new URL(process.env.DATABASE_URL ?? '');
} catch {
  throw new Error(invalidTarget);
}
if (!['postgresql:', 'postgres:'].includes(target.protocol) || target.hostname !== '127.0.0.1' ||
    target.username !== 'escapade_test' || target.pathname !== '/escapade_m0' || target.search || target.hash) {
  throw new Error(invalidTarget);
}

const db = new PrismaClient({ datasourceUrl: target.href });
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
