-- =============================================================================
-- admin_rls_policies.sql
-- Purpose: Strict RLS policies, least-privilege GRANTs, and server-verified
--          SUPER_ADMIN RPC APIs for Dashboard, Users, Moderation, and System.
-- Security guarantees:
--   - Every admin RPC verifies public.is_super_admin(auth.uid()) FIRST.
--   - Ordinary users receive SQLSTATE 42501 on every admin read/write.
--   - Every mutating admin action writes an entry into public.admin_audit_logs.
--   - Regular users CANNOT read admin_audit_logs or other users' roles.
-- Safety: Non-destructive & idempotent. Zero DROP/TRUNCATE, zero USING (true).
-- =============================================================================

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

-- Table grants (strictly authenticated-only, writes revoked on roles & audit logs)
REVOKE ALL ON TABLE public.user_roles FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.user_roles FROM authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;

REVOKE ALL ON TABLE public.admin_audit_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.admin_audit_logs FROM authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'user_roles' AND policyname = 'user_roles_select_self_or_admin'
  ) THEN
    CREATE POLICY user_roles_select_self_or_admin ON public.user_roles FOR SELECT
      TO authenticated
      USING (user_id = auth.uid() OR public.is_super_admin(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'admin_audit_logs' AND policyname = 'admin_audit_logs_select_admin'
  ) THEN
    CREATE POLICY admin_audit_logs_select_admin ON public.admin_audit_logs FOR SELECT
      TO authenticated
      USING (public.is_super_admin(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'reports' AND policyname = 'reports_select_admin'
  ) THEN
    CREATE POLICY reports_select_admin ON public.reports FOR SELECT
      TO authenticated
      USING (public.is_super_admin(auth.uid()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'reports' AND policyname = 'reports_update_admin'
  ) THEN
    CREATE POLICY reports_update_admin ON public.reports FOR UPDATE
      TO authenticated
      USING (public.is_super_admin(auth.uid()))
      WITH CHECK (public.is_super_admin(auth.uid()));
  END IF;
END
$$;

-- 1. Dashboard stats (real counts only)
CREATE OR REPLACE FUNCTION public.admin_get_dashboard_stats()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  total_users bigint;
  total_posts bigint;
  total_replies bigint;
  active_users_7d bigint;
  open_reports bigint;
  recent_signups jsonb;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  SELECT count(*) INTO total_users FROM auth.users WHERE deleted_at IS NULL;
  SELECT count(*) INTO total_posts FROM public.posts WHERE deleted_at IS NULL AND parent_post_id IS NULL;
  SELECT count(*) INTO total_replies FROM public.posts WHERE deleted_at IS NULL AND parent_post_id IS NOT NULL;
  SELECT count(*) INTO active_users_7d
    FROM auth.users
   WHERE deleted_at IS NULL
     AND last_sign_in_at >= timezone('utc', now()) - interval '7 days';
  SELECT count(*) INTO open_reports FROM public.reports WHERE status = 'open';

  SELECT coalesce(jsonb_agg(row_to_json(d)), '[]'::jsonb)
    INTO recent_signups
    FROM (
      SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
             count(*)::int AS count
        FROM auth.users
       WHERE deleted_at IS NULL
         AND created_at >= timezone('utc', now()) - interval '14 days'
       GROUP BY 1
       ORDER BY 1 ASC
    ) d;

  RETURN jsonb_build_object(
    'totalUsers', total_users,
    'totalPosts', total_posts,
    'totalReplies', total_replies,
    'activeUsers7d', active_users_7d,
    'openReports', open_reports,
    'signupsByDay', recent_signups
  );
END;
$$;

-- 2. Users management list (search by username or email)
CREATE OR REPLACE FUNCTION public.admin_list_users(
  search_q text DEFAULT '',
  lim integer DEFAULT 50,
  off_n integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  email text,
  username text,
  display_name text,
  avatar_url text,
  is_verified boolean,
  is_banned boolean,
  role text,
  posts_count integer,
  followers_count integer,
  onboarding_completed boolean,
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  q text := lower(trim(coalesce(search_q, '')));
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    u.id,
    u.email::text,
    coalesce(p.username, '')::text,
    coalesce(p.display_name, '')::text,
    p.avatar_url,
    coalesce(p.is_verified, false),
    coalesce(ur.is_banned, false),
    coalesce(ur.role, 'user')::text,
    coalesce(p.posts_count, 0),
    coalesce(p.followers_count, 0),
    coalesce(p.onboarding_completed, false),
    u.email_confirmed_at,
    u.last_sign_in_at,
    u.created_at
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.user_roles ur ON ur.user_id = u.id
  WHERE u.deleted_at IS NULL
    AND (
      q = ''
      OR lower(coalesce(u.email, '')) LIKE '%' || q || '%'
      OR lower(coalesce(p.username, '')) LIKE '%' || q || '%'
      OR lower(coalesce(p.display_name, '')) LIKE '%' || q || '%'
    )
  ORDER BY u.created_at DESC
  LIMIT least(greatest(coalesce(lim, 50), 1), 100)
  OFFSET greatest(coalesce(off_n, 0), 0);
END;
$$;

-- 3. Ban / unban user (cannot ban self / super_admin)
CREATE OR REPLACE FUNCTION public.admin_set_user_ban(
  target_user_id uuid,
  banned boolean,
  reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;
  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot ban your own super_admin account' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.user_roles (user_id, role, is_banned, banned_reason, banned_at, granted_by)
  VALUES (
    target_user_id,
    'user',
    banned,
    CASE WHEN banned THEN left(trim(coalesce(reason, '')), 500) ELSE NULL END,
    CASE WHEN banned THEN timezone('utc', now()) ELSE NULL END,
    auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET is_banned = EXCLUDED.is_banned,
        banned_reason = EXCLUDED.banned_reason,
        banned_at = EXCLUDED.banned_at,
        granted_by = auth.uid(),
        updated_at = timezone('utc', now());

  PERFORM public.log_admin_action(
    CASE WHEN banned THEN 'user_banned' ELSE 'user_unbanned' END,
    'user',
    target_user_id,
    jsonb_build_object('reason', reason)
  );
END;
$$;

-- 4. Toggle verification badge
CREATE OR REPLACE FUNCTION public.admin_set_user_verified(
  target_user_id uuid,
  verified boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
     SET is_verified = verified,
         updated_at = timezone('utc', now())
   WHERE id = target_user_id;

  PERFORM public.log_admin_action(
    CASE WHEN verified THEN 'user_verified' ELSE 'user_unverified' END,
    'user',
    target_user_id,
    jsonb_build_object('verified', verified)
  );
END;
$$;

-- 5. Moderate / soft-delete post
CREATE OR REPLACE FUNCTION public.admin_delete_post(
  target_post_id uuid,
  reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.posts
     SET deleted_at = timezone('utc', now()),
         updated_at = timezone('utc', now())
   WHERE id = target_post_id
     AND deleted_at IS NULL;

  PERFORM public.log_admin_action(
    'post_deleted',
    'post',
    target_post_id,
    jsonb_build_object('reason', left(coalesce(reason, ''), 300))
  );
END;
$$;

-- 6. Reports list & status update
CREATE OR REPLACE FUNCTION public.admin_list_reports(
  status_filter text DEFAULT NULL,
  lim integer DEFAULT 50
)
RETURNS TABLE (
  id uuid,
  reporter_id uuid,
  reporter_username text,
  target_type text,
  target_id uuid,
  reason text,
  details text,
  status text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    r.reporter_id,
    coalesce(p.username, '')::text AS reporter_username,
    r.target_type,
    r.target_id,
    r.reason,
    r.details,
    r.status,
    r.created_at
  FROM public.reports r
  LEFT JOIN public.profiles p ON p.id = r.reporter_id
  WHERE status_filter IS NULL OR status_filter = '' OR r.status = status_filter
  ORDER BY r.created_at DESC
  LIMIT least(greatest(coalesce(lim, 50), 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_report_status(
  target_report_id uuid,
  new_status text,
  note text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;
  IF new_status NOT IN ('open', 'reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
  END IF;

  UPDATE public.reports
     SET status = new_status,
         updated_at = timezone('utc', now())
   WHERE id = target_report_id;

  PERFORM public.log_admin_action(
    'report_status_updated',
    'report',
    target_report_id,
    jsonb_build_object('status', new_status, 'note', left(coalesce(note, ''), 300))
  );
END;
$$;

-- 7. Audit logs & System health RPCs
CREATE OR REPLACE FUNCTION public.admin_get_audit_logs(lim integer DEFAULT 50)
RETURNS TABLE (
  id uuid,
  admin_id uuid,
  action text,
  target_type text,
  target_id uuid,
  details jsonb,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT l.id, l.admin_id, l.action, l.target_type, l.target_id, l.details, l.created_at
    FROM public.admin_audit_logs l
   ORDER BY l.created_at DESC
   LIMIT least(greatest(coalesce(lim, 50), 1), 100);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_system_health()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  rls_tables integer;
  total_tables integer;
  buckets jsonb;
  realtime_tables jsonb;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  SELECT count(*)::int INTO total_tables
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r';

  SELECT count(*)::int INTO rls_tables
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relrowsecurity = true;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id,
    'public', b.public,
    'sizeLimit', b.file_size_limit
  )), '[]'::jsonb)
    INTO buckets
    FROM storage.buckets b
   WHERE b.id IN ('avatars', 'post-media', 'message-media');

  SELECT coalesce(jsonb_agg(tablename ORDER BY tablename), '[]'::jsonb)
    INTO realtime_tables
    FROM pg_publication_tables
   WHERE pubname = 'supabase_realtime' AND schemaname = 'public';

  RETURN jsonb_build_object(
    'databaseOk', true,
    'totalTables', total_tables,
    'rlsEnabledTables', rls_tables,
    'storageBuckets', buckets,
    'realtimeTables', realtime_tables
  );
END;
$$;

-- Restrict ALL admin RPCs strictly to authenticated (each RPC enforces is_super_admin())
REVOKE EXECUTE ON FUNCTION public.admin_get_dashboard_stats() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_dashboard_stats() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_users(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users(text, integer, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_verified(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_verified(uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_delete_post(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_post(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_list_reports(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_reports(text, integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_report_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_report_status(uuid, text, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_get_audit_logs(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_audit_logs(integer) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_get_system_health() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_system_health() TO authenticated;
