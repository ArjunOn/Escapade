/**
 * Supabase's transaction pooler (port 6543) hands each query to any free connection, so Prisma's
 * prepared statements fail at random unless `pgbouncer=true` is set. Add it when it is missing.
 */
export function prismaDatabaseUrl(value: string | undefined): string | undefined {
  if (!value || !URL.canParse(value)) return value;
  const url = new URL(value);
  if (url.port !== "6543" || url.searchParams.has("pgbouncer")) return value;
  url.searchParams.set("pgbouncer", "true");
  return url.toString();
}
