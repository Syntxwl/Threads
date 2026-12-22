-- =============================================================================
-- fix_admin_action_logging.sql
-- Purpose: Fix "function public.log_admin_action(text, unknown, uuid, jsonb)
--          does not exist" when executing SUPER_ADMIN verification/moderation
--          actions (e.g. toggling verified badge in Admin Panel).
--
-- Root cause:
--   1. public.log_admin_action(text, text, uuid, jsonb) was missing on the
--      target Supabase database (e.g. admin_audit_logs.sql not yet applied).
--   2. Mutating admin RPCs passed untyped string literals ('user', 'post',
--      'report'), causing PostgreSQL to report signature (text, unknown, uuid,
--      jsonb) and abort the transaction.
--   3. Repeat clicks on admin actions could write duplicate audit log rows.
--
-- Security & Safety:
--   - Non-destructive & idempotent (CREATE TABLE/INDEX IF NOT EXISTS,
--     CREATE OR REPLACE FUNCTION).
--   - Zero DROP, zero TRUNCATE statements, zero GRANT ALL, RLS stays enabled.
--   - admin_id is strictly read from auth.uid(), never supplied by client.
--   - log_admin_action enforces public.is_super_admin(auth.uid()) and is
--     REVOKED from PUBLIC, anon, and authenticated (server RPC use only).
-- =============================================================================

-- 1. Ensure existing audit table structure & RLS are intact (no duplicates)
CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  action text NOT NULL CHECK (char_length(action) BETWEEN 1 AND 80),
  target_type text NOT NULL CHECK (target_type IN ('user', 'post', 'report', 'system')),
  target_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object'),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS admin_audit_logs_created_at_idx
  ON public.admin_audit_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS admin_audit_logs_admin_id_idx
  ON public.admin_audit_logs (admin_id, created_at DESC);

ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.admin_audit_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.admin_audit_logs FROM authenticated;
GRANT SELECT ON TABLE public.admin_audit_logs TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public'
       AND tablename = 'admin_audit_logs'
       AND policyname = 'admin_audit_logs_select_admin'
  ) THEN
    CREATE POLICY admin_audit_logs_select_admin ON public.admin_audit_logs FOR SELECT
      TO authenticated
      USING (public.is_super_admin(auth.uid()));
  END IF;
END
$$;

-- 2. Create/replace server-only audit logger with exact signature (text, text, uuid, jsonb)
CREATE OR REPLACE FUNCTION public.log_admin_action(
  p_action text,
  p_target_type text,
  p_target_id uuid DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id uuid := auth.uid();
  v_action text := left(coalesce(nullif(trim(p_action), ''), 'unknown'), 80);
  v_target_type text := lower(trim(coalesce(p_target_type, '')));
  v_details jsonb := CASE
    WHEN p_details IS NOT NULL AND jsonb_typeof(p_details) = 'object' THEN p_details
    ELSE '{}'::jsonb
  END;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_super_admin(v_admin_id) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  IF v_target_type NOT IN ('user', 'post', 'report', 'system') THEN
    RAISE EXCEPTION 'Invalid audit target_type: %', v_target_type USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.admin_audit_logs (admin_id, action, target_type, target_id, details)
  VALUES (v_admin_id, v_action, v_target_type, p_target_id, v_details);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.log_admin_action(text, text, uuid, jsonb) FROM PUBLIC, anon, authenticated;

-- 3. Harden admin_set_user_verified: explicit ::text cast, target existence check,
--    and idempotency guard (no duplicate audit log entry on repeated clicks)
CREATE OR REPLACE FUNCTION public.admin_set_user_verified(
  target_user_id uuid,
  verified boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_verified boolean;
  v_next_verified boolean := coalesce(verified, false);
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  SELECT p.is_verified
    INTO v_prev_verified
    FROM public.profiles p
   WHERE p.id = target_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target profile not found' USING ERRCODE = 'P0002';
  END IF;

  -- Idempotent no-op: do not touch updated_at or append duplicate audit log rows
  IF v_prev_verified IS NOT DISTINCT FROM v_next_verified THEN
    RETURN;
  END IF;

  UPDATE public.profiles
     SET is_verified = v_next_verified,
         updated_at = timezone('utc', now())
   WHERE id = target_user_id;

  PERFORM public.log_admin_action(
    (CASE WHEN v_next_verified THEN 'user_verified' ELSE 'user_unverified' END)::text,
    'user'::text,
    target_user_id,
    jsonb_build_object('verified', v_next_verified, 'previous', v_prev_verified)
  );
END;
$$;

-- 4. Align remaining mutating admin RPCs with explicit ::text casts & duplicate guards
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
  v_clean_reason text := CASE
    WHEN banned THEN nullif(left(trim(coalesce(reason, '')), 500), '')
    ELSE NULL
  END;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  IF target_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Cannot ban your own super_admin account' USING ERRCODE = '22023';
  END IF;

  SELECT ur.is_banned
    INTO v_prev_banned
    FROM public.user_roles ur
   WHERE ur.user_id = target_user_id;

  INSERT INTO public.user_roles (user_id, role, is_banned, banned_reason, banned_at, granted_by)
  VALUES (
    target_user_id,
    'user',
    banned,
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

  IF v_prev_banned IS DISTINCT FROM banned THEN
    PERFORM public.log_admin_action(
      (CASE WHEN banned THEN 'user_banned' ELSE 'user_unbanned' END)::text,
      'user'::text,
      target_user_id,
      jsonb_build_object('reason', v_clean_reason)
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_delete_post(
  target_post_id uuid,
  reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_affected integer;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  UPDATE public.posts
     SET deleted_at = timezone('utc', now()),
         updated_at = timezone('utc', now())
   WHERE id = target_post_id
     AND deleted_at IS NULL;

  GET DIAGNOSTICS v_affected = ROW_COUNT;

  IF v_affected > 0 THEN
    PERFORM public.log_admin_action(
      'post_deleted'::text,
      'post'::text,
      target_post_id,
      jsonb_build_object('reason', left(coalesce(reason, ''), 300))
    );
  END IF;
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
DECLARE
  v_prev_status text;
BEGIN
  IF NOT public.is_super_admin(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: super_admin required' USING ERRCODE = '42501';
  END IF;

  IF new_status NOT IN ('open', 'reviewing', 'resolved', 'dismissed') THEN
    RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
  END IF;

  SELECT r.status
    INTO v_prev_status
    FROM public.reports r
   WHERE r.id = target_report_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_prev_status IS NOT DISTINCT FROM new_status THEN
    RETURN;
  END IF;

  UPDATE public.reports
     SET status = new_status,
         updated_at = timezone('utc', now())
   WHERE id = target_report_id;

  PERFORM public.log_admin_action(
    'report_status_updated'::text,
    'report'::text,
    target_report_id,
    jsonb_build_object('status', new_status, 'previous', v_prev_status, 'note', left(coalesce(note, ''), 300))
  );
END;
$$;

-- 5. Least-privilege execute grants (strictly authenticated; each RPC checks is_super_admin())
REVOKE EXECUTE ON FUNCTION public.admin_set_user_verified(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_verified(uuid, boolean) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_ban(uuid, boolean, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_delete_post(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_post(uuid, text) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.admin_update_report_status(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_update_report_status(uuid, text, text) TO authenticated;

-- 6. Ask PostgREST to reload schema cache
NOTIFY pgrst, 'reload schema';
