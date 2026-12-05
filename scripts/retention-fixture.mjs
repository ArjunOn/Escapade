export function retentionCutoff(script, args = process.argv.slice(2)) {
  const [option, value, apply, ...extra] = args;
  const before = new Date(value ?? '');
  if (option !== '--before' || !Number.isFinite(+before) || before.toISOString() !== value || before > new Date() ||
      (apply !== undefined && apply !== '--apply') || extra.length) {
    throw new Error(`Usage: node scripts/${script} --before <past UTC ISO timestamp> [--apply]`);
  }
  return { before, apply: apply === '--apply' };
}

export function retentionFixtureTarget(label) {
  const invalidTarget = `${label} cleanup requires the isolated loopback Escapade database.`;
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
  return target.href;
}
