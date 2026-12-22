-- =============================================================================
-- verify_schema.sql (READ-ONLY DIAGNOSTIC SCRIPT)
-- Purpose: Run in Supabase Dashboard → SQL Editor after applying migrations
--          001–014 to confirm every table, RLS flag, policy, bucket, trigger,
--          index, and Realtime publication entry is properly in place.
-- Safety: 100% SELECT queries only. Zero mutations.
-- =============================================================================

-- 1. All public tables + RLS status (expect 32 tables, rowsecurity = true on all)
SELECT
  schemaname,
  tablename,
  rowsecurity AS rls_enabled
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 2. Tables WITHOUT RLS enabled (expect 0 rows)
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
  AND rowsecurity = false
ORDER BY tablename;

-- 3. Policy counts per table
SELECT
  schemaname,
  tablename,
  count(*) AS policy_count
FROM pg_policies
WHERE schemaname IN ('public', 'storage')
GROUP BY schemaname, tablename
ORDER BY schemaname, tablename;

-- 4. Storage buckets (expect avatars, post-media, message-media; message-media public = false)
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('avatars', 'post-media', 'message-media')
ORDER BY id;

-- 5. Triggers in public schema and on auth.users
SELECT
  event_object_schema,
  event_object_table,
  trigger_name,
  action_timing,
  event_manipulation
FROM information_schema.triggers
WHERE event_object_schema = 'public'
   OR (event_object_schema = 'auth' AND event_object_table = 'users')
ORDER BY event_object_schema, event_object_table, trigger_name;

-- 6. Realtime publication membership (expect messages, conversation_members, conversations, notifications)
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public'
ORDER BY tablename;

-- 7. Functions missing search_path (security check for SECURITY DEFINER functions; expect 0 rows)
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
  AND NOT EXISTS (
    SELECT 1
      FROM unnest(coalesce(p.proconfig, ARRAY[]::text[])) cfg
     WHERE cfg LIKE 'search_path=%'
  )
ORDER BY p.proname;

-- 8. Index count summary in public schema
SELECT tablename, count(*) AS index_count
FROM pg_indexes
WHERE schemaname = 'public'
GROUP BY tablename
ORDER BY tablename;

-- 9. Check required extensions
SELECT extname, extversion
FROM pg_extension
WHERE extname IN ('pgcrypto', 'pg_trgm', 'unaccent')
ORDER BY extname;
