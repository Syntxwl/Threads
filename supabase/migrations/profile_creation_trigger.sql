-- =============================================================================
-- profile_creation_trigger.sql
-- Purpose: Guarantee ONE auth.users row = ONE public.profiles row on signup,
--          defaulting new signups to onboarding_completed = false so they
--          enter the post-registration onboarding screen cleanly.
-- Safety: Non-destructive & idempotent. Never overwrites existing profiles.
-- =============================================================================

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
      avatar_initials,
      onboarding_completed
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
      initials_val,
      false
    )
    ON CONFLICT (id) DO NOTHING;
  EXCEPTION WHEN unique_violation THEN
    final_username := 'u_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 16);
    INSERT INTO public.profiles (
      id,
      username,
      display_name,
      avatar_initials,
      onboarding_completed
    )
    VALUES (
      NEW.id,
      final_username,
      left(display_label, 80),
      initials_val,
      false
    )
    ON CONFLICT (id) DO NOTHING;
  END;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_on_auth_user_created') THEN
    CREATE TRIGGER trg_on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;
END
$$;
