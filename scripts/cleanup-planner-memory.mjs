import { PrismaClient } from '@prisma/client';

const args = process.argv.slice(2);
if (new Set(args).size !== args.length || args.some(arg => arg !== '--apply' && arg !== '--itinerary-drafts')) {
  throw new Error('Usage: node scripts/cleanup-planner-memory.mjs [--itinerary-drafts] [--apply]');
}

const invalidTarget = 'Planner retention cleanup requires the isolated loopback Escapade database.';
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
  const drafts = args.includes('--itinerary-drafts');
  const label = drafts ? 'itinerary draft' : 'planner memory';
  if (args.includes('--apply')) {
    const { count } = drafts ? await db.itineraryDraft.deleteMany({ where }) : await db.plannerMemory.deleteMany({ where });
    console.log(`Deleted ${count} expired ${label} records.`);
  } else {
    const count = drafts ? await db.itineraryDraft.count({ where }) : await db.plannerMemory.count({ where });
    console.log(`Found ${count} expired ${label} records. Use --apply to delete them.`);
  }
} finally {
  await db.$disconnect();
}
