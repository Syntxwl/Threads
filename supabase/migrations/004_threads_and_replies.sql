-- =============================================================================
-- 004_threads_and_replies.sql
-- Purpose: Thread hierarchy integrity (root_post_id / reply chain), custom
--          feeds/lists (CustomList), and trending topics (TrendingTopic).
-- Prerequisites: 003_posts_and_media.sql.
-- Safety: Non-destructive and idempotent.
-- =============================================================================

-- Automatically resolve root_post_id and reply_to_username for threaded replies
CREATE OR REPLACE FUNCTION public.set_post_thread_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_rec RECORD;
BEGIN
  IF NEW.parent_post_id IS NULL THEN
    NEW.root_post_id := NEW.id;
    RETURN NEW;
  END IF;

  SELECT p.id, p.root_post_id, pr.username
    INTO parent_rec
    FROM public.posts p
    JOIN public.profiles pr ON pr.id = p.author_id
   WHERE p.id = NEW.parent_post_id
     AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent post % does not exist or was deleted', NEW.parent_post_id;
  END IF;

  NEW.root_post_id := coalesce(parent_rec.root_post_id, parent_rec.id);
  IF NEW.reply_to_username IS NULL OR NEW.reply_to_username = '' THEN
    NEW.reply_to_username := parent_rec.username;
  END IF;

  RETURN NEW;
END;
$$;

-- Custom user feeds / lists (mirrors CustomList in src/types/index.ts)
CREATE TABLE IF NOT EXISTS public.custom_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  description text NOT NULL DEFAULT '' CHECK (char_length(description) <= 240),
  is_public boolean NOT NULL DEFAULT false,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.custom_list_members (
  list_id uuid NOT NULL REFERENCES public.custom_lists(id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (list_id, member_id)
);

-- Aggregated trending topics (mirrors TrendingTopic in src/types/index.ts)
CREATE TABLE IF NOT EXISTS public.trending_topics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tag text NOT NULL,
  posts_count integer NOT NULL DEFAULT 0 CHECK (posts_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE UNIQUE INDEX IF NOT EXISTS trending_topics_tag_lower_uidx
  ON public.trending_topics (lower(tag));
