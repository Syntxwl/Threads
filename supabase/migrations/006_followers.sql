-- =============================================================================
-- 006_followers.sql
-- Purpose: Social graph (follows + private follow requests), blocks,
--          restrictions, hidden profiles, and reusable RLS helper functions.
-- Prerequisites: 002_profiles.sql.
-- Safety: Non-destructive and idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'accepted'
    CHECK (status IN ('accepted', 'pending')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (follower_id, following_id),
  CONSTRAINT follows_not_self CHECK (follower_id <> following_id)
);

CREATE TABLE IF NOT EXISTS public.blocked_users (
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (blocker_id, blocked_id),
  CONSTRAINT blocked_users_not_self CHECK (blocker_id <> blocked_id)
);

CREATE TABLE IF NOT EXISTS public.restricted_users (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  restricted_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, restricted_id),
  CONSTRAINT restricted_users_not_self CHECK (user_id <> restricted_id)
);

CREATE TABLE IF NOT EXISTS public.hidden_profiles (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  hidden_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (user_id, hidden_id),
  CONSTRAINT hidden_profiles_not_self CHECK (user_id <> hidden_id)
);

-- Helper: true if either user has blocked the other
CREATE OR REPLACE FUNCTION public.is_blocked_between(user_a uuid, user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN user_a IS NULL OR user_b IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.blocked_users b
       WHERE (b.blocker_id = user_a AND b.blocked_id = user_b)
          OR (b.blocker_id = user_b AND b.blocked_id = user_a)
    )
  END;
$$;

-- Helper: true if viewer has an accepted follow on target
CREATE OR REPLACE FUNCTION public.is_following(viewer_id uuid, target_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN viewer_id IS NULL OR target_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.follows f
       WHERE f.follower_id = viewer_id
         AND f.following_id = target_id
         AND f.status = 'accepted'
    )
  END;
$$;

-- Helper: true if current caller can view target profile's private content
CREATE OR REPLACE FUNCTION public.can_view_profile(target_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN target_id IS NULL THEN false
    WHEN auth.uid() = target_id THEN true
    WHEN public.is_blocked_between(auth.uid(), target_id) THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.profiles p
       WHERE p.id = target_id
         AND (
           p.is_private = false
           OR public.is_following(auth.uid(), target_id)
         )
    )
  END;
$$;
