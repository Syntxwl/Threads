-- =============================================================================
-- 017_auth_profile_safety.sql
-- Purpose: Harden Supabase Auth -> public.profiles provisioning without
--          disabling RLS, altering passwords, or deleting existing accounts:
--   1. Make public.handle_new_user() collision-proof so signup never aborts
--      with "Database error saving new user" if a username already exists or
--      raw_user_meta_data contains non-ASCII/short handles.
--   2. Add safe, owner-only RPC public.ensure_own_profile() so an already
--      authenticated user whose public.profiles row is missing (e.g. account
--      created before migrations) can repair ONLY their own row safely.
--   3. Idempotently backfill missing public.profiles / public.user_settings
--      rows for existing auth.users records (ON CONFLICT DO NOTHING).
-- Prerequisites: 001_core_schema.sql through 016_audit_fixes.sql.
-- Safety: 100% non-destructive & idempotent. Zero DROP/TRUNCATE statements.
--         Does NOT modify existing profiles, passwords, or RLS policies.
--
-- Read-only diagnostic queries (run manually in Supabase SQL Editor):
--   -- 1) Check Auth user state (no passwords exposed):
--   SELECT id, email, email_confirmed_at, last_sign_in_at,
--          banned_until, deleted_at, created_at,
--          raw_user_meta_data->>'username' AS meta_username
--     FROM auth.users
--    ORDER BY created_at DESC
--    LIMIT 20;
--
--   -- 2) Check auth.users missing a row in public.profiles:
--   SELECT u.id, u.email, u.email_confirmed_at
--     FROM auth.users u
--     LEFT JOIN public.profiles p ON p.id = u.id
--    WHERE p.id IS NULL;
--
--   -- 3) Verify signup trigger is attached:
--   SELECT tgname, tgrelid::regclass, tgenabled
--     FROM pg_trigger
--    WHERE tgname = 'trg_on_auth_user_created';
--
--   -- 4) Verify profiles RLS policies:
--   SELECT policyname, cmd, roles
--     FROM pg_policies
--    WHERE schemaname = 'public' AND tablename = 'profiles';
-- =============================================================================

-- 1. Harden handle_new_user() with guaranteed unique username fallback
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_handle text;
  base_username text;
  final_username text;
  display_label text;
  initials_val text;
  attempt integer := 0;
BEGIN
  raw_handle := coalesce(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    NULLIF(split_part(coalesce(NEW.email, ''), '@', 1), ''),
    'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8)
  );

  base_username := public.normalize_username(raw_handle);
  final_username := base_username;

  -- Guarantee collision-free case-insensitive username
  WHILE EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = lower(final_username)
  ) LOOP
    attempt := attempt + 1;
    IF attempt >= 10 THEN
      final_username := 'u_' || substr(replace(NEW.id::text, '-', ''), 1, 16);
      EXIT;
    END IF;
    final_username := left(base_username, 23) || '_' || substr(md5(NEW.id::text || attempt::text), 1, 5);
  END LOOP;

  -- Final safety check against profiles_username_format CHECK
  IF final_username !~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$' THEN
    final_username := 'u_' || substr(replace(NEW.id::text, '-', ''), 1, 16);
  END IF;

  display_label := coalesce(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    final_username
  );

  initials_val := upper(left(regexp_replace(display_label, '[^[:alnum:]]', '', 'g'), 2));
  IF initials_val = '' THEN
    initials_val := upper(left(final_username, 2));
  END IF;

  BEGIN
    INSERT INTO public.profiles (
      id,
      username,
      display_name,
      avatar_url,
      avatar_initials
    )
    VALUES (
      NEW.id,
      final_username,
      left(display_label, 80),
      CASE
        WHEN (NEW.raw_user_meta_data ->> 'avatar_url') ~* '^https?://'
          THEN NEW.raw_user_meta_data ->> 'avatar_url'
        ELSE NULL
      END,
      initials_val
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN unique_violation THEN
    final_username := 'u_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    INSERT INTO public.profiles (
      id,
      username,
      display_name,
      avatar_initials
    )
    VALUES (
      NEW.id,
      final_username,
      left(display_label, 80),
      initials_val
    )
    ON CONFLICT (id) DO NOTHING;
  END;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Ensure trigger on auth.users is attached
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_on_auth_user_created') THEN
    CREATE TRIGGER trg_on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END
$$;

-- 2. Owner-only RPC to repair a missing profile for the currently signed-in user
CREATE OR REPLACE FUNCTION public.ensure_own_profile()
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  auth_row auth.users%ROWTYPE;
  existing_profile public.profiles%ROWTYPE;
  raw_handle text;
  base_username text;
  final_username text;
  display_label text;
  initials_val text;
  attempt integer := 0;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO existing_profile FROM public.profiles WHERE id = uid;
  IF FOUND THEN
    INSERT INTO public.user_settings (user_id)
    VALUES (uid)
    ON CONFLICT (user_id) DO NOTHING;
    RETURN existing_profile;
  END IF;

  SELECT * INTO auth_row FROM auth.users WHERE id = uid;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Auth user not found' USING ERRCODE = 'P0002';
  END IF;

  raw_handle := coalesce(
    NULLIF(trim(auth_row.raw_user_meta_data ->> 'username'), ''),
    NULLIF(split_part(coalesce(auth_row.email, ''), '@', 1), ''),
    'user_' || substr(replace(uid::text, '-', ''), 1, 8)
  );
  base_username := public.normalize_username(raw_handle);
  final_username := base_username;

  WHILE EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = lower(final_username)
  ) LOOP
    attempt := attempt + 1;
    IF attempt >= 10 THEN
      final_username := 'u_' || substr(replace(uid::text, '-', ''), 1, 16);
      EXIT;
    END IF;
    final_username := left(base_username, 23) || '_' || substr(md5(uid::text || attempt::text), 1, 5);
  END LOOP;

  IF final_username !~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$' THEN
    final_username := 'u_' || substr(replace(uid::text, '-', ''), 1, 16);
  END IF;

  display_label := coalesce(
    NULLIF(trim(auth_row.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(auth_row.raw_user_meta_data ->> 'name'), ''),
    final_username
  );

  initials_val := upper(left(regexp_replace(display_label, '[^[:alnum:]]', '', 'g'), 2));
  IF initials_val = '' THEN
    initials_val := upper(left(final_username, 2));
  END IF;

  INSERT INTO public.profiles (
    id,
    username,
    display_name,
    avatar_initials
  )
  VALUES (
    uid,
    final_username,
    left(display_label, 80),
    initials_val
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (uid)
  ON CONFLICT (user_id) DO NOTHING;

  SELECT * INTO existing_profile FROM public.profiles WHERE id = uid;
  RETURN existing_profile;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.ensure_own_profile() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ensure_own_profile() TO authenticated;

-- 3. Non-destructive backfill for pre-existing auth.users missing profiles/settings
INSERT INTO public.profiles (id, username, display_name, avatar_initials)
SELECT
  u.id,
  'u_' || substr(replace(u.id::text, '-', ''), 1, 16),
  left(
    coalesce(
      NULLIF(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(trim(u.raw_user_meta_data ->> 'name'), ''),
      NULLIF(split_part(coalesce(u.email, ''), '@', 1), ''),
      'user'
    ),
    80
  ),
  upper(
    left(
      coalesce(
        NULLIF(regexp_replace(coalesce(u.raw_user_meta_data ->> 'full_name', split_part(coalesce(u.email, ''), '@', 1)), '[^[:alnum:]]', '', 'g'), ''),
        'U'
      ),
      2
    )
  )
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
WHERE p.id IS NULL
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_settings (user_id)
SELECT p.id
FROM public.profiles p
LEFT JOIN public.user_settings s ON s.user_id = p.id
WHERE s.user_id IS NULL
ON CONFLICT (user_id) DO NOTHING;
