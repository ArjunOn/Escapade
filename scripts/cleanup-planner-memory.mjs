import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
  throw new Error('Usage: node scripts/cleanup-planner-memory.mjs [--apply]');
}

const invalidTarget = 'Planner memory cleanup requires the isolated loopback Escapade database.';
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
  const where = { expiresAt: { lte: new Date() } };
  if (args[0] === '--apply') {
    const { count } = await db.plannerMemory.deleteMany({ where });
    console.log(`Deleted ${count} expired planner memory records.`);
  } else {
    const count = await db.plannerMemory.count({ where });
    console.log(`Found ${count} expired planner memory records. Use --apply to delete them.`);
  }
} finally {
  await db.$disconnect();
}
