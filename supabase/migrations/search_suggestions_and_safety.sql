-- =============================================================================
-- search_suggestions_and_safety.sql
-- Purpose: Safe server-side follow suggestions RPC and hardened search RPCs.
--   - Adds public.get_suggested_profiles(lim integer) honoring RLS, blocks
--     (both directions), hidden_profiles, privacy (is_private = false), and
--     banned accounts (public.user_roles.is_banned = true).
--   - Hardens public.search_profiles and public.search_posts to escape LIKE
--     wildcards (\, %, _), strip leading '@' in profile searches, and exclude
--     banned accounts while keeping RLS and privacy/block checks intact.
-- Safety: Non-destructive and idempotent. Zero DROP/TRUNCATE statements.
--         Does NOT create duplicate recommendation tables or disable RLS.
-- =============================================================================

-- Safe follow suggestions strictly from real public profiles
CREATE OR REPLACE FUNCTION public.get_suggested_profiles(
  lim integer DEFAULT 20
)
RETURNS SETOF public.public_profiles
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    p.id,
    p.username,
    p.display_name,
    p.bio,
    p.website_url,
    p.is_verified,
    p.is_private,
    p.avatar_url,
    p.avatar_bg,
    p.avatar_accent,
    p.avatar_initials,
    p.topics,
    p.followers_count,
    p.following_count,
    p.posts_count,
    p.joined_at
  FROM public.profiles p
  WHERE (auth.uid() IS NULL OR p.id <> auth.uid())
    AND p.is_private = false
    AND NOT public.is_blocked_between(auth.uid(), p.id)
    AND (
      auth.uid() IS NULL
      OR NOT EXISTS (
        SELECT 1
          FROM public.hidden_profiles hp
         WHERE hp.user_id = auth.uid()
           AND hp.hidden_id = p.id
      )
    )
    AND NOT EXISTS (
      SELECT 1
        FROM public.user_roles ur
       WHERE ur.user_id = p.id
         AND ur.is_banned = true
    )
  ORDER BY
    CASE
      WHEN auth.uid() IS NOT NULL AND public.is_following(auth.uid(), p.id) THEN 1
      ELSE 0
    END ASC,
    p.followers_count DESC,
    p.posts_count DESC,
    p.joined_at DESC
  LIMIT least(greatest(coalesce(lim, 20), 1), 50);
$$;

REVOKE ALL ON FUNCTION public.get_suggested_profiles(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_suggested_profiles(integer) TO authenticated, anon;

-- Hardened profile search: strips leading '@', escapes LIKE wildcards, honors blocks & bans
CREATE OR REPLACE FUNCTION public.search_profiles(
  q text,
  lim integer DEFAULT 20,
  off_n integer DEFAULT 0
)
RETURNS SETOF public.public_profiles
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  raw_q text := trim(regexp_replace(coalesce(q, ''), '^@+', ''));
  escaped_q text;
BEGIN
  IF raw_q = '' THEN
    RETURN;
  END IF;

  escaped_q := replace(replace(replace(raw_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');

  RETURN QUERY
  SELECT pp.*
    FROM public.public_profiles pp
   WHERE NOT public.is_blocked_between(auth.uid(), pp.id)
     AND NOT EXISTS (
       SELECT 1
         FROM public.user_roles ur
        WHERE ur.user_id = pp.id
          AND ur.is_banned = true
     )
     AND (
       pp.username ILIKE '%' || escaped_q || '%' ESCAPE E'\\'
       OR pp.display_name ILIKE '%' || escaped_q || '%' ESCAPE E'\\'
       OR pp.id IN (
         SELECT p.id
           FROM public.profiles p
          WHERE p.search_vector @@ plainto_tsquery('simple', raw_q)
       )
     )
   ORDER BY
     (lower(pp.username) = lower(raw_q)) DESC,
     (lower(pp.username) LIKE lower(escaped_q) || '%' ESCAPE E'\\') DESC,
     pp.followers_count DESC
   LIMIT least(greatest(coalesce(lim, 20), 1), 50)
   OFFSET greatest(coalesce(off_n, 0), 0);
END;
$$;

-- Hardened post search: escapes LIKE wildcards, preserves visibility/soft-delete/block/ban checks
CREATE OR REPLACE FUNCTION public.search_posts(
  q text,
  sort_mode text DEFAULT 'top',
  lim integer DEFAULT 20,
  off_n integer DEFAULT 0
)
RETURNS SETOF public.posts
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  raw_q text := trim(coalesce(q, ''));
  escaped_q text;
BEGIN
  IF raw_q = '' THEN
    RETURN;
  END IF;

  escaped_q := replace(replace(replace(raw_q, E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_');

  RETURN QUERY
  SELECT p.*
    FROM public.posts p
   WHERE p.deleted_at IS NULL
     AND p.parent_post_id IS NULL
     AND NOT public.is_blocked_between(auth.uid(), p.author_id)
     AND public.can_view_profile(p.author_id)
     AND NOT EXISTS (
       SELECT 1
         FROM public.user_roles ur
        WHERE ur.user_id = p.author_id
          AND ur.is_banned = true
     )
     AND (
       p.search_vector @@ plainto_tsquery('simple', raw_q)
       OR p.content ILIKE '%' || escaped_q || '%' ESCAPE E'\\'
       OR p.topic ILIKE '%' || escaped_q || '%' ESCAPE E'\\'
     )
   ORDER BY
     CASE WHEN sort_mode = 'recent' THEN p.created_at END DESC NULLS LAST,
     CASE WHEN sort_mode <> 'recent' THEN (p.likes_count + p.replies_count * 2 + p.reposts_count * 2) END DESC NULLS LAST,
     p.created_at DESC
   LIMIT least(greatest(coalesce(lim, 20), 1), 50)
   OFFSET greatest(coalesce(off_n, 0), 0);
END;
$$;

-- Note: RLS remains strictly enabled on profiles, follows, blocked_users,
-- hidden_profiles, user_roles, and posts.
