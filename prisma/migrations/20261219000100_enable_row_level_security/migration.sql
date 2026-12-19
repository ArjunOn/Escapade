-- Supabase exposes "public" over its REST API to the browser's anon key. The app only reaches these
-- tables through Prisma as their owner, which bypasses RLS, so no policies means no REST access.
DO $$
DECLARE
    target record;
BEGIN
    FOR target IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', target.tablename);
    END LOOP;
END;
$$;
