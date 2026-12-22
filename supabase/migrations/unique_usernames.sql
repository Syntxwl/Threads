-- =============================================================================
-- unique_usernames.sql
-- Purpose: Enforce "ONE ACCOUNT = ONE USER" and case-insensitive unique
--          usernames across public.profiles.
-- Safety: Non-destructive & idempotent. Does NOT delete existing accounts.
-- =============================================================================

-- Guarantee case-insensitive unique username index exists
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

-- Ensure normalized format constraint exists (3–30 chars, a-z 0-9 . _, edge alnum)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'profiles_username_format'
       AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format CHECK (
        username ~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$'
      );
  END IF;
END
$$;

-- Safe availability check callable during registration / onboarding
-- (excludes the caller's own profile row if already authenticated)
CREATE OR REPLACE FUNCTION public.check_username_available(candidate text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN candidate IS NULL OR trim(candidate) = '' THEN false
    WHEN lower(regexp_replace(trim(candidate), '^@+', '')) !~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$' THEN false
    ELSE NOT EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE lower(p.username) = lower(regexp_replace(trim(candidate), '^@+', ''))
         AND (auth.uid() IS NULL OR p.id <> auth.uid())
    )
  END;
$$;

GRANT EXECUTE ON FUNCTION public.check_username_available(text) TO anon, authenticated;

-- Read-only duplicate check:
-- SELECT lower(username), count(*) FROM public.profiles GROUP BY 1 HAVING count(*) > 1;
