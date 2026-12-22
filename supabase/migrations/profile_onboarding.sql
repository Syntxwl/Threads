-- =============================================================================
-- profile_onboarding.sql
-- Purpose: Add persistent onboarding completion tracking to public.profiles so
--          newly registered users complete profile setup once and are never
--          forced back into onboarding after finishing.
-- Safety: Non-destructive & idempotent. Existing profiles are marked completed
--         so active users are not interrupted on next login.
-- =============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

-- Mark pre-existing profiles as already onboarded only if onboarding columns were just created / unset
UPDATE public.profiles
   SET onboarding_completed = true,
       onboarding_completed_at = coalesce(onboarding_completed_at, created_at)
 WHERE onboarding_completed = false
   AND created_at < timezone('utc', now()) - interval '1 minute'
   AND username ~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$';

-- Owner-only RPC to atomically complete onboarding with strict username validation
CREATE OR REPLACE FUNCTION public.complete_profile_onboarding(
  p_username text,
  p_display_name text DEFAULT NULL,
  p_bio text DEFAULT NULL,
  p_website_url text DEFAULT NULL
)
RETURNS public.profiles
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  clean_user text;
  clean_name text;
  clean_bio text;
  clean_url text;
  initials_val text;
  updated_row public.profiles%ROWTYPE;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  clean_user := lower(regexp_replace(trim(coalesce(p_username, '')), '^@+', ''));
  IF clean_user !~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$' THEN
    RAISE EXCEPTION 'Username must be 3-30 chars (a-z, 0-9, ., _) and start/end with letter or digit'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles p
     WHERE lower(p.username) = clean_user
       AND p.id <> uid
  ) THEN
    RAISE EXCEPTION 'Username is already taken' USING ERRCODE = '23505';
  END IF;

  clean_name := left(trim(coalesce(p_display_name, '')), 80);
  IF clean_name = '' THEN
    clean_name := clean_user;
  END IF;

  clean_bio := left(coalesce(p_bio, ''), 500);
  clean_url := nullif(trim(coalesce(p_website_url, '')), '');
  IF clean_url IS NOT NULL AND clean_url !~* '^https?://' THEN
    RAISE EXCEPTION 'Website URL must start with http:// or https://' USING ERRCODE = '22023';
  END IF;

  initials_val := upper(left(regexp_replace(clean_name, '[^[:alnum:]]', '', 'g'), 2));
  IF initials_val = '' THEN
    initials_val := upper(left(clean_user, 2));
  END IF;

  UPDATE public.profiles
     SET username = clean_user,
         display_name = clean_name,
         bio = clean_bio,
         website_url = clean_url,
         avatar_initials = initials_val,
         onboarding_completed = true,
         onboarding_completed_at = timezone('utc', now()),
         updated_at = timezone('utc', now())
   WHERE id = uid
   RETURNING * INTO updated_row;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found for current user' USING ERRCODE = 'P0002';
  END IF;

  RETURN updated_row;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.complete_profile_onboarding(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_profile_onboarding(text, text, text, text) TO authenticated;
