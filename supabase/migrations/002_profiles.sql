-- =============================================================================
-- 002_profiles.sql
-- Purpose: User profiles and per-account settings matching frontend TypeScript
--          types (UserProfile in src/types/index.ts & SettingsState in useAppStore.ts).
-- Prerequisites: 001_core_schema.sql, Supabase auth.users table.
-- Safety: Non-destructive and idempotent (CREATE TABLE IF NOT EXISTS).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 500),
  website_url text CHECK (
    website_url IS NULL
    OR website_url = ''
    OR website_url ~* '^https?://'
  ),
  is_verified boolean NOT NULL DEFAULT false,
  is_private boolean NOT NULL DEFAULT false,
  avatar_bucket text NOT NULL DEFAULT 'avatars',
  avatar_path text,
  avatar_url text,
  avatar_bg text,
  avatar_accent text,
  avatar_initials text CHECK (avatar_initials IS NULL OR char_length(avatar_initials) <= 3),
  topics text[] NOT NULL DEFAULT '{}'::text[],
  followers_count integer NOT NULL DEFAULT 0 CHECK (followers_count >= 0),
  following_count integer NOT NULL DEFAULT 0 CHECK (following_count >= 0),
  posts_count integer NOT NULL DEFAULT 0 CHECK (posts_count >= 0),
  joined_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT profiles_username_format CHECK (
    username ~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$'
  )
);

-- Case-insensitive unique username constraint (index avoids rigid constraint errors)
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_uidx
  ON public.profiles (lower(username));

-- Mirror of SettingsState (src/store/useAppStore.ts) — private per user
CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  private_profile boolean NOT NULL DEFAULT false,
  show_instagram_badge boolean NOT NULL DEFAULT true,
  show_recent_views boolean NOT NULL DEFAULT false,
  mentions_policy text NOT NULL DEFAULT 'all'
    CHECK (mentions_policy IN ('all', 'following', 'nobody')),
  tags_policy text NOT NULL DEFAULT 'all'
    CHECK (tags_policy IN ('all', 'following', 'nobody')),
  online_status text NOT NULL DEFAULT 'all'
    CHECK (online_status IN ('all', 'followers', 'mutuals', 'nobody')),
  messages_policy text NOT NULL DEFAULT 'following'
    CHECK (messages_policy IN ('following', 'all')),
  private_likes boolean NOT NULL DEFAULT false,
  hidden_words_enabled boolean NOT NULL DEFAULT true,
  custom_hidden_words text[] NOT NULL DEFAULT '{}'::text[],
  hide_unwanted_replies boolean NOT NULL DEFAULT true,
  hide_counts boolean NOT NULL DEFAULT false,
  sensitive_media text NOT NULL DEFAULT 'standard'
    CHECK (sensitive_media IN ('standard', 'less')),
  recommend_political boolean NOT NULL DEFAULT false,
  pause_notifications boolean NOT NULL DEFAULT false,
  notify_likes boolean NOT NULL DEFAULT true,
  notify_replies boolean NOT NULL DEFAULT true,
  notify_mentions boolean NOT NULL DEFAULT true,
  notify_follows boolean NOT NULL DEFAULT true,
  notify_messages boolean NOT NULL DEFAULT true,
  fediverse_enabled boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'dark'
    CHECK (theme IN ('light', 'dark', 'system')),
  locale text NOT NULL DEFAULT 'ru'
    CHECK (locale IN ('ru', 'en')),
  feed_order text[] NOT NULL DEFAULT ARRAY['for_you', 'following', 'ghost_posts', 'ai_threads', 'tech_threads']::text[],
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

-- Keep profiles.is_private in sync whenever user_settings.private_profile changes
CREATE OR REPLACE FUNCTION public.sync_profile_privacy()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.profiles
     SET is_private = NEW.private_profile
   WHERE id = NEW.user_id
     AND is_private IS DISTINCT FROM NEW.private_profile;
  RETURN NEW;
END;
$$;

-- Safe public projection (excludes private settings and any auth.users PII)
CREATE OR REPLACE VIEW public.public_profiles
WITH (security_invoker = true) AS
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
FROM public.profiles p;

-- Verification query (read-only)
-- SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'public' AND table_name IN ('profiles', 'user_settings');
