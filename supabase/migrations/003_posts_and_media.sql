-- =============================================================================
-- 003_posts_and_media.sql
-- Purpose: Posts, multi-media attachments, drafts, and polls matching
--          PostItem, PostMediaItem, PostPoll, and DraftPost in src/types/index.ts.
-- Prerequisites: 001_core_schema.sql, 002_profiles.sql.
-- Safety: Non-destructive and idempotent. Soft-delete supported via deleted_at.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  parent_post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  root_post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  reply_to_username text,
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 500),
  topic text CHECK (topic IS NULL OR char_length(topic) <= 80),
  community text CHECK (community IS NULL OR char_length(community) <= 80),
  feed_categories text[] NOT NULL DEFAULT ARRAY['for_you']::text[],
  audience text NOT NULL DEFAULT 'anyone'
    CHECK (audience IN ('anyone', 'friends')),
  reply_policy text NOT NULL DEFAULT 'anyone'
    CHECK (reply_policy IN ('anyone', 'following', 'mentioned')),
  visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'followers', 'private')),
  is_pinned boolean NOT NULL DEFAULT false,
  is_ghost boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  text_attachment jsonb CHECK (
    text_attachment IS NULL OR jsonb_typeof(text_attachment) = 'object'
  ),
  music_attachment jsonb CHECK (
    music_attachment IS NULL OR jsonb_typeof(music_attachment) = 'object'
  ),
  location_attachment jsonb CHECK (
    location_attachment IS NULL OR jsonb_typeof(location_attachment) = 'object'
  ),
  likes_count integer NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  replies_count integer NOT NULL DEFAULT 0 CHECK (replies_count >= 0),
  reposts_count integer NOT NULL DEFAULT 0 CHECK (reposts_count >= 0),
  shares_count integer NOT NULL DEFAULT 0 CHECK (shares_count >= 0),
  edited_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT posts_not_self_parent CHECK (parent_post_id IS NULL OR parent_post_id <> id)
);

-- Multi-media attachments per post (carousel images/videos/GIFs)
CREATE TABLE IF NOT EXISTS public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('image', 'video')),
  storage_bucket text NOT NULL DEFAULT 'post-media',
  storage_path text,
  url text NOT NULL CHECK (url ~* '^https?://'),
  alt text NOT NULL DEFAULT '' CHECK (char_length(alt) <= 400),
  aspect_ratio text NOT NULL DEFAULT 'square'
    CHECK (aspect_ratio IN ('square', 'landscape', 'portrait')),
  mime_type text,
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  duration_sec numeric(8, 2) CHECK (duration_sec IS NULL OR duration_sec >= 0),
  sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Cloud-synced drafts per user (mirrors DraftPost in src/types/index.ts)
CREATE TABLE IF NOT EXISTS public.drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  topic text NOT NULL DEFAULT '',
  posts_json jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(posts_json) = 'array'),
  reply_policy text NOT NULL DEFAULT 'anyone'
    CHECK (reply_policy IN ('anyone', 'following', 'mentioned')),
  text_attachment jsonb,
  poll_draft jsonb,
  music_attachment jsonb,
  location_attachment jsonb,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Polls attached to posts (1 poll per post)
CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL UNIQUE REFERENCES public.posts(id) ON DELETE CASCADE,
  duration_hours integer NOT NULL DEFAULT 24
    CHECK (duration_hours IN (1, 12, 24, 72, 168)),
  ends_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.poll_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  votes_count integer NOT NULL DEFAULT 0 CHECK (votes_count >= 0),
  sort_order smallint NOT NULL DEFAULT 0 CHECK (sort_order >= 0)
);

CREATE TABLE IF NOT EXISTS public.poll_votes (
  poll_id uuid NOT NULL REFERENCES public.polls(id) ON DELETE CASCADE,
  option_id uuid NOT NULL REFERENCES public.poll_options(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (poll_id, user_id)
);

-- Ensure poll_votes.option_id actually belongs to poll_votes.poll_id
CREATE OR REPLACE FUNCTION public.validate_poll_vote()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.poll_options po
     WHERE po.id = NEW.option_id AND po.poll_id = NEW.poll_id
  ) THEN
    RAISE EXCEPTION 'Poll option does not belong to specified poll';
  END IF;
  RETURN NEW;
END;
$$;
