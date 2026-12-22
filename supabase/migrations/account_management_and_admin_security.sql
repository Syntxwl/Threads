-- =============================================================================
-- account_management_and_admin_security.sql
-- Purpose:
--   1. Strict server-side SUPER_ADMIN (santiz.wel@gmail.com) protection against
--      deletion, banning, or role downgrade at the PostgreSQL layer.
--   2. Role management RPC (public.admin_set_user_role) with audit logging.
--   3. Enhanced user detail inspection RPC (public.admin_get_user_details).
--   4. Filterable read-only audit log RPC (public.admin_get_audit_logs_filtered).
--   5. Immutable protection trigger on public.admin_audit_logs (allowing only
--      FK ON DELETE SET NULL on admin_id so deleting non-owner actors never breaks).
--   6. Service-role-only helpers for secure Edge Function account deletion:
--      - public.get_user_storage_paths(uuid)
--      - public.record_account_deletion_audit(...)
--
-- Safety:
--   - 100% idempotent & non-destructive (CREATE OR REPLACE / IF NOT EXISTS).
--   - Zero DROP TABLE / DROP SCHEMA / TRUNCATE statements.
--   - RLS remains strictly enabled on all tables.
--   - All SECURITY DEFINER functions lock SET search_path = public.
--   - Service-role helpers are explicitly REVOKED from PUBLIC, anon, authenticated.
-- =============================================================================

-- 1. Helper: identifies the protected owner SUPER_ADMIN account strictly server-side
CREATE OR REPLACE FUNCTION public.is_protected_super_admin(target_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN target_user_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1
        FROM auth.users u
        LEFT JOIN public.user_roles ur ON ur.user_id = u.id
       WHERE u.id = target_user_id
         AND (
           lower(coalesce(u.email, '')) = 'santiz.wel@gmail.com'
           OR ur.role = 'super_admin'
         )
    )
  END;
$$;

REVOKE EXECUTE ON FUNCTION public.is_protected_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_protected_super_admin(uuid) TO authenticated;

-- 2. Database-level trigger preventing deletion, ban, or demotion of SUPER_ADMIN
CREATE OR REPLACE FUNCTION public.enforce_super_admin_protection()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
BEGIN
  SELECT lower(coalesce(u.email, ''))
    INTO v_email
    FROM auth.users u
   WHERE u.id = OLD.user_id;

  IF OLD.role = 'super_admin' OR v_email = 'santiz.wel@gmail.com' THEN
    IF TG_OP = 'DELETE' THEN
      RAISE EXCEPTION 'Protected SUPER_ADMIN role record cannot be deleted'
        USING ERRCODE = '42501';
    END IF;

    IF TG_OP = 'UPDATE' THEN
      IF NEW.role IS DISTINCT FROM 'super_admin' THEN
        RAISE EXCEPTION 'Protected SUPER_ADMIN role cannot be downgraded or changed'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.is_banned = true THEN
        RAISE EXCEPTION 'Protected SUPER_ADMIN account cannot be banned'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_user_roles_protect_super_admin'
  ) THEN
    CREATE TRIGGER trg_user_roles_protect_super_admin
      BEFORE UPDATE OR DELETE ON public.user_roles
      FOR EACH ROW EXECUTE FUNCTION public.enforce_super_admin_protection();
  END IF;
END
$$;

-- 3. Make public.admin_audit_logs truly immutable (blocks DELETE and field mutations,
--    while still permitting PostgreSQL FK ON DELETE SET NULL on admin_id alone)
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'admin_audit_logs entries cannot be deleted'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.id = OLD.id
       AND NEW.action = OLD.action
       AND NEW.target_type = OLD.target_type
       AND NEW.target_id IS NOT DISTINCT FROM OLD.target_id
       AND NEW.details = OLD.details
       AND NEW.created_at = OLD.created_at
       AND NEW.admin_id IS NULL THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'admin_audit_logs entries are immutable'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'trg_admin_audit_logs_immutable'
  ) THEN
    CREATE TRIGGER trg_admin_audit_logs_immutable
      BEFORE UPDATE OR DELETE ON public.admin_audit_logs
      FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();
  END IF;
END
$$;

-- Re-verify strict table privileges on admin_audit_logs & user_roles
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_audit_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.admin_audit_logs FROM authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_roles FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.user_roles FROM authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;

-- 4. Harden admin_set_user_ban to explicitly block protected SUPER_ADMIN & missing targets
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
DECLARE
  v_prev_banned boolean;
  v_target_exists boolean;
  v_clean_reason text := CASE
    WHEN banned THEN nullif(left(trim(coalesce(reason, '')), 500), '')
    ELSE NULL
  END;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot ban your own account' USING ERRCODE = '22023';
  END IF;

  IF public.is_protected_super_admin(target_user_id) THEN
    RAISE EXCEPTION 'Protected SUPER_ADMIN account cannot be banned' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = target_user_id AND u.deleted_at IS NULL)
    INTO v_target_exists;
  IF NOT v_target_exists THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT ur.is_banned
    INTO v_prev_banned
    FROM public.user_roles ur
   WHERE ur.user_id = target_user_id;

  INSERT INTO public.user_roles (user_id, role, is_banned, banned_reason, banned_at, granted_by)
  VALUES (
    target_user_id,
    'user',
    coalesce(banned, false),
    v_clean_reason,
    CASE WHEN banned THEN timezone('utc', now()) ELSE NULL END,
    auth.uid()
  )
  ON CONFLICT (user_id) DO UPDATE
    SET is_banned = EXCLUDED.is_banned,
        banned_reason = EXCLUDED.banned_reason,
        banned_at = EXCLUDED.banned_at,
        granted_by = auth.uid(),
        updated_at = timezone('utc', now());

  IF v_prev_banned IS DISTINCT FROM coalesce(banned, false) THEN
    PERFORM public.log_admin_action(
      (CASE WHEN banned THEN 'user_banned' ELSE 'user_unbanned' END)::text,
      'user'::text,
      target_user_id,
      jsonb_build_object('reason', v_clean_reason, 'previous', coalesce(v_prev_banned, false))
    );
  END IF;
END;
$$;

-- 5. New RPC: manage user roles (user / moderator) with strict SUPER_ADMIN protection
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  target_user_id uuid,
  new_role text,
  reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean_role text := lower(trim(coalesce(new_role, '')));
  v_prev_role text;
  v_target_exists boolean;
  v_clean_reason text := nullif(left(trim(coalesce(reason, '')), 300), '');
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  IF v_clean_role NOT IN ('user', 'moderator', 'super_admin') THEN
    RAISE EXCEPTION 'Invalid role: %', v_clean_role USING ERRCODE = '22023';
  END IF;

  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot change your own role' USING ERRCODE = '22023';
  END IF;

  IF public.is_protected_super_admin(target_user_id) THEN
    RAISE EXCEPTION 'Protected SUPER_ADMIN role cannot be modified' USING ERRCODE = '42501';
  END IF;

  IF v_clean_role = 'super_admin' THEN
    RAISE EXCEPTION 'Only the confirmed owner account (santiz.wel@gmail.com) can hold super_admin role'
      USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = target_user_id AND u.deleted_at IS NULL)
    INTO v_target_exists;
  IF NOT v_target_exists THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'P0002';
  END IF;

  SELECT coalesce(ur.role, 'user')
    INTO v_prev_role
    FROM public.user_roles ur
   WHERE ur.user_id = target_user_id;
  v_prev_role := coalesce(v_prev_role, 'user');

  IF v_prev_role = v_clean_role THEN
    RETURN;
  END IF;

  INSERT INTO public.user_roles (user_id, role, granted_by)
  VALUES (target_user_id, v_clean_role, auth.uid())
  ON CONFLICT (user_id) DO UPDATE
    SET role = EXCLUDED.role,
        granted_by = auth.uid(),
        updated_at = timezone('utc', now());

  PERFORM public.log_admin_action(
    'user_role_updated'::text,
    'user'::text,
    target_user_id,
    jsonb_build_object(
      'previousRole', v_prev_role,
      'newRole', v_clean_role,
      'reason', v_clean_reason
    )
  );
END;
$$;

-- 6. New RPC: inspect full user profile & stats inside Admin Panel
CREATE OR REPLACE FUNCTION public.admin_get_user_details(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  SELECT jsonb_build_object(
    'id', u.id,
    'email', u.email::text,
    'username', coalesce(p.username, '')::text,
    'display_name', coalesce(p.display_name, '')::text,
    'bio', coalesce(p.bio, '')::text,
    'website_url', p.website_url,
    'avatar_url', p.avatar_url,
    'is_verified', coalesce(p.is_verified, false),
    'is_private', coalesce(p.is_private, false),
    'is_banned', coalesce(ur.is_banned, false),
    'banned_reason', ur.banned_reason,
    'banned_at', ur.banned_at,
    'role', coalesce(ur.role, 'user')::text,
    'is_protected', public.is_protected_super_admin(u.id),
    'onboarding_completed', coalesce(p.onboarding_completed, false),
    'posts_count', (
      SELECT count(*)::int FROM public.posts po
       WHERE po.author_id = u.id AND po.deleted_at IS NULL AND po.parent_post_id IS NULL
    ),
    'replies_count', (
      SELECT count(*)::int FROM public.posts po
       WHERE po.author_id = u.id AND po.deleted_at IS NULL AND po.parent_post_id IS NOT NULL
    ),
    'followers_count', coalesce(p.followers_count, 0),
    'following_count', coalesce(p.following_count, 0),
    'open_reports_count', (
      SELECT count(*)::int FROM public.reports r
       WHERE r.target_type = 'user' AND r.target_id = u.id AND r.status = 'open'
    ),
    'email_confirmed_at', u.email_confirmed_at,
    'last_sign_in_at', u.last_sign_in_at,
    'created_at', u.created_at
  )
  INTO v_result
  FROM auth.users u
  LEFT JOIN public.profiles p ON p.id = u.id
  LEFT JOIN public.user_roles ur ON ur.user_id = u.id
  WHERE u.id = target_user_id
    AND u.deleted_at IS NULL;

  IF v_result IS NULL THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'P0002';
  END IF;

  RETURN v_result;
END;
$$;

-- 7. New RPC: filterable audit log listing for Admin Panel Journal tab
CREATE OR REPLACE FUNCTION public.admin_get_audit_logs_filtered(
  action_filter text DEFAULT NULL,
  lim integer DEFAULT 50,
  off_n integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  admin_id uuid,
  admin_username text,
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
DECLARE
  v_filter text := nullif(trim(coalesce(action_filter, '')), '');
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.admin_id,
    coalesce(p.username, '')::text AS admin_username,
    l.action,
    l.target_type,
    l.target_id,
    l.details,
    l.created_at
  FROM public.admin_audit_logs l
  LEFT JOIN public.profiles p ON p.id = l.admin_id
  WHERE v_filter IS NULL OR l.action = v_filter
  ORDER BY l.created_at DESC
  LIMIT least(greatest(coalesce(lim, 50), 1), 100)
  OFFSET greatest(coalesce(off_n, 0), 0);
END;
$$;

-- 8. SERVICE-ROLE-ONLY helper: collects all Storage object paths owned by a user
--    before Edge Function deletes the files and removes auth.users row.
CREATE OR REPLACE FUNCTION public.get_user_storage_paths(target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_avatars text[];
  v_post_media text[];
  v_message_media text[];
BEGIN
  SELECT coalesce(array_agg(DISTINCT p.avatar_path), ARRAY[]::text[])
    INTO v_avatars
    FROM public.profiles p
   WHERE p.id = target_user_id
     AND p.avatar_path IS NOT NULL
     AND p.avatar_path <> '';

  SELECT coalesce(array_agg(DISTINCT pm.storage_path), ARRAY[]::text[])
    INTO v_post_media
    FROM public.post_media pm
    JOIN public.posts po ON po.id = pm.post_id
   WHERE po.author_id = target_user_id
     AND pm.storage_path IS NOT NULL
     AND pm.storage_path <> '';

  SELECT coalesce(array_agg(DISTINCT ma.storage_path), ARRAY[]::text[])
    INTO v_message_media
    FROM public.message_attachments ma
    JOIN public.messages m ON m.id = ma.message_id
   WHERE m.sender_id = target_user_id
     AND ma.storage_path IS NOT NULL
     AND ma.storage_path <> '';

  RETURN jsonb_build_object(
    'avatars', to_jsonb(coalesce(v_avatars, ARRAY[]::text[])),
    'postMedia', to_jsonb(coalesce(v_post_media, ARRAY[]::text[])),
    'messageMedia', to_jsonb(coalesce(v_message_media, ARRAY[]::text[]))
  );
END;
$$;

-- 9. SERVICE-ROLE-ONLY helper: writes immutable deletion audit record
CREATE OR REPLACE FUNCTION public.record_account_deletion_audit(
  p_actor_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action text := CASE
    WHEN p_action IN ('account_deleted_self', 'account_deleted_by_admin') THEN p_action
    ELSE 'account_deleted_by_admin'
  END;
  v_details jsonb := CASE
    WHEN p_details IS NOT NULL AND jsonb_typeof(p_details) = 'object' THEN p_details
    ELSE '{}'::jsonb
  END;
BEGIN
  INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  VALUES (p_actor_id, v_action, 'user', p_target_user_id, v_details);
END;
$$;

-- 10. Strict least-privilege execute grants
REVOKE EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(uuid, text, text) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_get_user_details(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_user_details(uuid) TO authenticated;

REVOKE EXECUTE ON FUNCTION public.admin_get_audit_logs_filtered(text, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_audit_logs_filtered(text, integer, integer) TO authenticated;

-- Service-role-only helpers: NEVER callable from browser/client keys
REVOKE EXECUTE ON FUNCTION public.get_user_storage_paths(uuid) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.record_account_deletion_audit(uuid, uuid, text, jsonb) FROM PUBLIC, anon, authenticated;

-- Reload PostgREST schema cache so new RPCs are immediately visible
NOTIFY pgrst, 'reload schema';
