-- =============================================================================
-- 009_search.sql
-- Purpose: Hashtags, mentions, synced recent searches, full-text search vectors,
--          and safe search RPC honoring blocks and profile privacy.
-- Prerequisites: 001_core_schema.sql, 002_profiles.sql, 003_posts_and_media.sql, 006_followers.sql.
-- Safety: Non-destructive and idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.hashtags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag text NOT NULL,
  posts_count integer NOT NULL DEFAULT 0 CHECK (posts_count >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS hashtags_tag_lower_uidx
  ON public.hashtags (lower(tag));

CREATE TABLE IF NOT EXISTS public.post_hashtags (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  hashtag_id uuid NOT NULL REFERENCES public.hashtags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, hashtag_id)
);

CREATE TABLE IF NOT EXISTS public.post_mentions (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  mentioned_user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, mentioned_user_id)
);

CREATE TABLE IF NOT EXISTS public.recent_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  query text NOT NULL CHECK (char_length(query) BETWEEN 1 AND 120),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Generated tsvector columns for fast Russian + English search (safe re-run)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'search_vector'
  ) THEN
    ALTER TABLE public.profiles
      ADD COLUMN search_vector tsvector
      GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(username, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(display_name, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(bio, '')), 'B')
      ) STORED;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'posts' AND column_name = 'search_vector'
  ) THEN
    ALTER TABLE public.posts
      ADD COLUMN search_vector tsvector
      GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', coalesce(topic, '')), 'A') ||
        setweight(to_tsvector('simple', coalesce(content, '')), 'B')
      ) STORED;
  END IF;
END
$$;

-- Parameterized search RPC for profiles (username/display_name prefix & similarity)
CREATE OR REPLACE FUNCTION public.search_profiles(
  q text,
  lim integer DEFAULT 20,
  off_n integer DEFAULT 0
)
RETURNS SETOF public.public_profiles
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT pp.*
    FROM public.public_profiles pp
   WHERE trim(coalesce(q, '')) <> ''
     AND NOT public.is_blocked_between(auth.uid(), pp.id)
     AND (
       pp.username ILIKE '%' || trim(q) || '%'
       OR pp.display_name ILIKE '%' || trim(q) || '%'
       OR pp.id IN (
         SELECT p.id FROM public.profiles p
          WHERE p.search_vector @@ plainto_tsquery('simple', trim(q))
       )
     )
   ORDER BY
     (lower(pp.username) = lower(trim(q))) DESC,
     (lower(pp.username) LIKE lower(trim(q)) || '%') DESC,
     pp.followers_count DESC
   LIMIT least(greatest(coalesce(lim, 20), 1), 50)
   OFFSET greatest(coalesce(off_n, 0), 0);
$$;

-- Parameterized search RPC for posts (respects visibility, soft-delete, blocks)
CREATE OR REPLACE FUNCTION public.search_posts(
  q text,
  sort_mode text DEFAULT 'top',
  lim integer DEFAULT 20,
  off_n integer DEFAULT 0
)
RETURNS SETOF public.posts
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT p.*
    FROM public.posts p
   WHERE trim(coalesce(q, '')) <> ''
     AND p.deleted_at IS NULL
     AND p.parent_post_id IS NULL
     AND NOT public.is_blocked_between(auth.uid(), p.author_id)
     AND public.can_view_profile(p.author_id)
     AND (
       p.search_vector @@ plainto_tsquery('simple', trim(q))
       OR p.content ILIKE '%' || trim(q) || '%'
       OR p.topic ILIKE '%' || trim(q) || '%'
     )
   ORDER BY
     CASE WHEN sort_mode = 'recent' THEN p.created_at END DESC NULLS LAST,
     CASE WHEN sort_mode <> 'recent' THEN (p.likes_count + p.replies_count * 2 + p.reposts_count * 2) END DESC NULLS LAST,
     p.created_at DESC
   LIMIT least(greatest(coalesce(lim, 20), 1), 50)
   OFFSET greatest(coalesce(off_n, 0), 0);
$$;
