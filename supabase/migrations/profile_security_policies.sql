-- =============================================================================
-- profile_security_policies.sql
-- Purpose: Harden public.profiles ownership, tamper prevention (including id
--          immutability and super_admin-only is_verified changes), and RLS.
-- Safety: Non-destructive & idempotent. Does NOT disable RLS.
-- =============================================================================

CREATE OR REPLACE FUNCTION public.prevent_profile_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND current_setting('role', true) = 'authenticated' THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Profile owner id cannot be changed' USING ERRCODE = '42501';
    END IF;

    IF (
      NEW.followers_count IS DISTINCT FROM OLD.followers_count
      OR NEW.following_count IS DISTINCT FROM OLD.following_count
      OR NEW.posts_count IS DISTINCT FROM OLD.posts_count
    ) THEN
      RAISE EXCEPTION 'Server-managed profile counters cannot be modified directly'
        USING ERRCODE = '42501';
    END IF;

    IF NEW.is_verified IS DISTINCT FROM OLD.is_verified
       AND NOT public.is_super_admin(auth.uid()) THEN
      RAISE EXCEPTION 'Only SUPER_ADMIN can modify verification status'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_prevent_tampering') THEN
    CREATE TRIGGER trg_profiles_prevent_tampering
      BEFORE UPDATE ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_tampering();
  END IF;
END
$$;

-- Enforce safe profile ownership policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_insert_own'
  ) THEN
    ALTER POLICY profiles_insert_own ON public.profiles
      TO authenticated
      WITH CHECK (auth.uid() = id);
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'profiles' AND policyname = 'profiles_update_own'
  ) THEN
    ALTER POLICY profiles_update_own ON public.profiles
      TO authenticated
      USING (auth.uid() = id OR public.is_super_admin(auth.uid()))
      WITH CHECK (auth.uid() = id OR public.is_super_admin(auth.uid()));
  END IF;
END
$$;
