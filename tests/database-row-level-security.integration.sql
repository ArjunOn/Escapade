DO $check$
DECLARE
    exposed text;
BEGIN
    SELECT string_agg(tablename, ', ') INTO exposed FROM pg_tables WHERE schemaname = 'public' AND NOT rowsecurity;
    IF exposed IS NOT NULL THEN
        RAISE EXCEPTION 'Tables without row level security: %', exposed;
    END IF;
END;
$check$;
