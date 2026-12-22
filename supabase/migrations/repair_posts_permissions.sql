-- =============================================================================
-- repair_posts_permissions.sql
-- Purpose: Fix "permission denied for table posts" (and prevent the same error
--          on all other tables/views/RPCs used by the app).
-- Root cause found in audit of migrations 001–017:
--   Migrations created all 32 tables and enabled RLS, but contained ZERO
--   PostgreSQL GRANT statements for schema public, tables, views, or client
--   RPC functions. When default privileges are restricted in Supabase/PG15+,
--   PostgreSQL rejects INSERT/SELECT/UPDATE/DELETE with SQLSTATE 42501
--   ("permission denied for table posts") BEFORE RLS policies are evaluated.
-- Safety: Non-destructive & idempotent. Does NOT disable RLS, does NOT drop
--         tables or data, does NOT grant INSERT/UPDATE/DELETE to anon, and
--         keeps server-only functions revoked from client roles.
--
-- Read-only diagnostic queries (run before/after in Supabase SQL Editor):
--   -- 1) Table owner & RLS state:
--   SELECT c.relname AS table_name,
--          pg_get_userbyid(c.relowner) AS owner,
--          c.relrowsecurity AS rls_enabled,
--          c.relforcerowsecurity AS rls_forced
--     FROM pg_class c
--     JOIN pg_namespace n ON n.oid = c.relnamespace
--    WHERE n.nspname = 'public' AND c.relkind IN ('r', 'v')
--    ORDER BY c.relname;
--
--   -- 2) Check effective privileges on public.posts:
--   SELECT role_name,
--          has_table_privilege(role_name, 'public.posts', 'SELECT') AS can_select,
--          has_table_privilege(role_name, 'public.posts', 'INSERT') AS can_insert,
--          has_table_privilege(role_name, 'public.posts', 'UPDATE') AS can_update,
--          has_table_privilege(role_name, 'public.posts', 'DELETE') AS can_delete
--     FROM (VALUES ('anon'), ('authenticated')) AS r(role_name);
-- =============================================================================

-- 1. Schema usage so anon/authenticated can resolve public.* objects
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2. Explicit least-privilege table grants on public.posts
--    (RLS policies strictly enforce auth.uid() = author_id on writes/edits/deletes)
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.posts FROM anon;
GRANT SELECT ON TABLE public.posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.posts TO authenticated;

-- 3. Public-readable tables (reads filtered by RLS; writes authenticated-only)
DO $$
DECLARE
  tbl text;
  public_read_write_tables text[] := ARRAY[
    'profiles',
    'post_media',
    'polls',
    'poll_options',
    'poll_votes',
    'custom_lists',
    'custom_list_members',
    'follows',
    'post_likes',
    'post_reposts',
    'post_shares'
  ];
  public_read_only_tables text[] := ARRAY[
    'trending_topics',
    'hashtags',
    'post_hashtags',
    'post_mentions'
  ];
  auth_only_rw_tables text[] := ARRAY[
    'user_settings',
    'drafts',
    'post_bookmarks',
    'saved_collections',
    'saved_collection_items',
    'blocked_users',
    'restricted_users',
    'hidden_profiles',
    'conversations',
    'conversation_members',
    'messages',
    'message_attachments',
    'message_reactions',
    'recent_searches'
  ];
BEGIN
  -- Public read (RLS-scoped) + authenticated CRUD (RLS-scoped)
  FOREACH tbl IN ARRAY public_read_write_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
    ) THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon', tbl);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon', tbl);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', tbl);
    END IF;
  END LOOP;

  -- Server-maintained public dictionaries (read-only for clients)
  FOREACH tbl IN ARRAY public_read_only_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
    ) THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.%I FROM anon, authenticated', tbl);
      EXECUTE format('GRANT SELECT ON TABLE public.%I TO anon, authenticated', tbl);
    END IF;
  END LOOP;

  -- Strictly private authenticated-only tables (no anon access at all)
  FOREACH tbl IN ARRAY auth_only_rw_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
       WHERE table_schema = 'public' AND table_name = tbl AND table_type = 'BASE TABLE'
    ) THEN
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon', tbl);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', tbl);
    END IF;
  END LOOP;
END
$$;

-- 4. Notifications: recipients can SELECT/UPDATE/DELETE own rows only (NO client INSERT)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'notifications' AND table_type = 'BASE TABLE'
  ) THEN
    REVOKE ALL ON TABLE public.notifications FROM anon;
    REVOKE INSERT, TRUNCATE ON TABLE public.notifications FROM authenticated;
    GRANT SELECT, UPDATE, DELETE ON TABLE public.notifications TO authenticated;
  END IF;

  -- Reports: authenticated users can INSERT and SELECT their own reports
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = 'reports' AND table_type = 'BASE TABLE'
  ) THEN
    REVOKE ALL ON TABLE public.reports FROM anon;
    REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.reports FROM authenticated;
    GRANT SELECT, INSERT ON TABLE public.reports TO authenticated;
  END IF;

  -- Public profiles view (security_invoker = true)
  IF EXISTS (
    SELECT 1 FROM information_schema.views
     WHERE table_schema = 'public' AND table_name = 'public_profiles'
  ) THEN
    GRANT SELECT ON TABLE public.public_profiles TO anon, authenticated;
  END IF;
END
$$;

-- 5. Safe sequence usage (if any serial/identity sequences exist in public)
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;

-- 6. Execute grants for client-facing RPCs and RLS helper functions
--    (keeps refresh_trending_topics and insert_notification_if_allowed revoked!)
DO $$
DECLARE
  fn_sig text;
  public_fns text[] := ARRAY[
    'public.check_username_available(text)',
    'public.search_profiles(text, integer, integer)',
    'public.search_posts(text, text, integer, integer)',
    'public.is_blocked_between(uuid, uuid)',
    'public.is_following(uuid, uuid)',
    'public.can_view_profile(uuid)',
    'public.is_conversation_member(uuid, uuid)',
    'public.normalize_username(text)'
  ];
  auth_only_fns text[] := ARRAY[
    'public.ensure_own_profile()',
    'public.get_or_create_direct_conversation(uuid)',
    'public.mark_conversation_read(uuid)',
    'public.get_user_insights(text)'
  ];
BEGIN
  FOREACH fn_sig IN ARRAY public_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO anon, authenticated', fn_sig);
    END IF;
  END LOOP;

  FOREACH fn_sig IN ARRAY auth_only_fns LOOP
    IF to_regprocedure(fn_sig) IS NOT NULL THEN
      EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', fn_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn_sig);
    END IF;
  END LOOP;
END
$$;
