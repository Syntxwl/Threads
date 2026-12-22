-- =============================================================================
-- 014_realtime.sql
-- Purpose: Idempotently publish messaging & notification tables to Supabase
--          Realtime (supabase_realtime publication) without modifying any
--          existing publication entries.
-- Prerequisites: 007_messaging.sql, 008_notifications.sql, 011_rls_policies.sql.
-- Safety: Non-destructive and idempotent. Checks pg_publication_tables first.
-- =============================================================================

DO $$
DECLARE
  tbl text;
  realtime_tables text[] := ARRAY[
    'messages',
    'conversation_members',
    'conversations',
    'notifications'
  ];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'Publication supabase_realtime not found; skipping Realtime setup.';
    RETURN;
  END IF;

  FOREACH tbl IN ARRAY realtime_tables LOOP
    IF NOT EXISTS (
      SELECT 1
        FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END
$$;
