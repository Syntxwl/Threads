-- =============================================================================
-- repair_notifications_rls.sql
-- Purpose: Ensure public.notifications has strict owner-only RLS policies,
--          least-privilege GRANTs (no client INSERT), and is registered in the
--          supabase_realtime publication for postgres_changes delivery.
-- Safety: Non-destructive & idempotent. Does NOT disable RLS or touch data.
-- =============================================================================

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notifications FROM anon;
REVOKE INSERT, TRUNCATE ON TABLE public.notifications FROM authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'notifications_select_recipient'
  ) THEN
    ALTER POLICY notifications_select_recipient ON public.notifications
      TO authenticated
      USING (recipient_id = auth.uid());
  ELSE
    CREATE POLICY notifications_select_recipient ON public.notifications FOR SELECT
      TO authenticated
      USING (recipient_id = auth.uid());
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'notifications_update_recipient'
  ) THEN
    ALTER POLICY notifications_update_recipient ON public.notifications
      TO authenticated
      USING (recipient_id = auth.uid())
      WITH CHECK (recipient_id = auth.uid());
  ELSE
    CREATE POLICY notifications_update_recipient ON public.notifications FOR UPDATE
      TO authenticated
      USING (recipient_id = auth.uid())
      WITH CHECK (recipient_id = auth.uid());
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'notifications_delete_recipient'
  ) THEN
    ALTER POLICY notifications_delete_recipient ON public.notifications
      TO authenticated
      USING (recipient_id = auth.uid());
  ELSE
    CREATE POLICY notifications_delete_recipient ON public.notifications FOR DELETE
      TO authenticated
      USING (recipient_id = auth.uid());
  END IF;
END
$$;

-- Ensure only required tables are published to supabase_realtime (idempotent)
DO $$
DECLARE
  tbl text;
  realtime_tables text[] := ARRAY[
    'notifications',
    'messages',
    'conversation_members',
    'conversations'
  ];
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    RAISE NOTICE 'Publication supabase_realtime not found; enable Realtime in Supabase Dashboard.';
    RETURN;
  END IF;

  FOREACH tbl IN ARRAY realtime_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
    ) AND NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
       WHERE pubname = 'supabase_realtime'
         AND schemaname = 'public'
         AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END
$$;

-- Read-only verification:
-- SELECT pubname, schemaname, tablename
--   FROM pg_publication_tables
--  WHERE pubname = 'supabase_realtime' AND schemaname = 'public';
-- SELECT policyname, cmd, roles, qual, with_check
--   FROM pg_policies
--  WHERE schemaname = 'public' AND tablename = 'notifications';
