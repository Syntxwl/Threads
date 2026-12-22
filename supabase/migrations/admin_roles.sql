-- =============================================================================
-- admin_roles.sql
-- Purpose: Server-side RBAC roles table and strict SUPER_ADMIN verification
--          for the Threads owner account (santiz.wel@gmail.com).
-- Security guarantees:
--   - Roles live strictly in public.user_roles (never in localStorage/metadata).
--   - ONLY an auth.users row with lower(email) = 'santiz.wel@gmail.com' AND
--     email_confirmed_at IS NOT NULL receives 'super_admin'.
--   - Regular users CANNOT insert, update, or delete rows in public.user_roles.
--   - Client-side email spoofing or browser edits cannot grant SUPER_ADMIN.
-- Safety: Non-destructive & idempotent. Zero DROP/TRUNCATE statements.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'moderator', 'super_admin')),
  is_banned boolean NOT NULL DEFAULT false,
  banned_reason text CHECK (banned_reason IS NULL OR char_length(banned_reason) <= 500),
  banned_at timestamptz,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Keep updated_at fresh
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_user_roles_updated_at') THEN
    CREATE TRIGGER trg_user_roles_updated_at
      BEFORE UPDATE ON public.user_roles
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
END
$$;

-- Strict server-side SUPER_ADMIN check: requires BOTH role='super_admin' AND
-- a confirmed auth.users email matching the designated owner account.
CREATE OR REPLACE FUNCTION public.is_super_admin(check_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.user_roles ur
      JOIN auth.users u ON u.id = ur.user_id
     WHERE ur.user_id = check_user_id
       AND ur.role = 'super_admin'
       AND ur.is_banned = false
       AND u.email_confirmed_at IS NOT NULL
       AND lower(u.email) = 'santiz.wel@gmail.com'
       AND u.deleted_at IS NULL
  );
$$;

-- Safe role lookup for the currently signed-in user (never exposes other users)
CREATE OR REPLACE FUNCTION public.get_my_role_info()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NULL THEN
      jsonb_build_object('role', 'anon', 'is_super_admin', false, 'is_banned', false)
    ELSE (
      SELECT jsonb_build_object(
        'role', coalesce(ur.role, 'user'),
        'is_super_admin', public.is_super_admin(auth.uid()),
        'is_banned', coalesce(ur.is_banned, false),
        'banned_reason', ur.banned_reason
      )
      FROM (SELECT auth.uid() AS uid) me
      LEFT JOIN public.user_roles ur ON ur.user_id = me.uid
    )
  END;
$$;

-- Assign super_admin ONLY when the verified owner confirms their email
CREATE OR REPLACE FUNCTION public.sync_owner_super_admin_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.email_confirmed_at IS NOT NULL
     AND NEW.deleted_at IS NULL
     AND lower(coalesce(NEW.email, '')) = 'santiz.wel@gmail.com' THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'super_admin')
    ON CONFLICT (user_id) DO UPDATE
      SET role = 'super_admin',
          is_banned = false,
          updated_at = timezone('utc', now());
  ELSE
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, 'user')
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_auth_user_owner_role') THEN
    CREATE TRIGGER trg_auth_user_owner_role
      AFTER INSERT OR UPDATE OF email_confirmed_at, email ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.sync_owner_super_admin_role();
  END IF;
END
$$;

-- Prevent any non-owner email from ever holding 'super_admin'
CREATE OR REPLACE FUNCTION public.prevent_role_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  target_email text;
  confirmed_at timestamptz;
BEGIN
  IF NEW.role = 'super_admin' THEN
    SELECT lower(email), email_confirmed_at
      INTO target_email, confirmed_at
      FROM auth.users
     WHERE id = NEW.user_id;

    IF target_email IS DISTINCT FROM 'santiz.wel@gmail.com' OR confirmed_at IS NULL THEN
      RAISE EXCEPTION 'Only the confirmed owner account can hold super_admin role'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_user_roles_prevent_escalation') THEN
    CREATE TRIGGER trg_user_roles_prevent_escalation
      BEFORE INSERT OR UPDATE ON public.user_roles
      FOR EACH ROW EXECUTE FUNCTION public.prevent_role_escalation();
  END IF;
END
$$;

-- Backfill existing users safely
INSERT INTO public.user_roles (user_id, role)
SELECT
  u.id,
  CASE
    WHEN lower(coalesce(u.email, '')) = 'santiz.wel@gmail.com'
         AND u.email_confirmed_at IS NOT NULL
         AND u.deleted_at IS NULL
      THEN 'super_admin'
    ELSE 'user'
  END
FROM auth.users u
ON CONFLICT (user_id) DO UPDATE
  SET role = CASE
    WHEN EXCLUDED.role = 'super_admin' THEN 'super_admin'
    ELSE public.user_roles.role
  END;

-- Lock down execute privileges
REVOKE EXECUTE ON FUNCTION public.is_super_admin(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_super_admin(uuid) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.get_my_role_info() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_role_info() TO authenticated;
