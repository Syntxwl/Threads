-- =============================================================================
-- 016_audit_fixes.sql
-- Purpose: Targeted non-destructive fixes discovered during full SQL <-> TS audit:
--   1. Add 'video/quicktime' to message-media bucket allowed_mime_types so
--      iPhone .mov attachments match storageService.ts and MessagesPage.tsx.
--   2. Fix normalize_username() so truncating to 30 chars cannot leave a
--      trailing '.' or '_' that violates profiles_username_format CHECK.
--   3. Send follow notification when a pending private follow request is
--      accepted via UPDATE status = 'accepted' (not only on INSERT).
--   4. Decrement hashtag posts_count when a post is soft-deleted.
--   5. Tighten post_media / polls / poll_options SELECT RLS policies to also
--      enforce posts.visibility and posts.expires_at (matching posts_select_visible).
--   6. Allow Storage UPDATE on message-media? Intentionally omitted so sent
--      chat attachments remain immutable.
-- Prerequisites: 001_core_schema.sql through 015_product_fixes.sql.
-- Safety: 100% non-destructive & idempotent. Zero DROP/TRUNCATE statements.
--         Does NOT modify or delete existing users, posts, messages, or media.
-- Rollback notes:
--   - Bucket MIME list: UPDATE storage.buckets SET allowed_mime_types = ...
--   - Functions: re-run previous definition from 001/012/015.
--   - Policies: ALTER POLICY ... back to previous USING expression.
-- Verification (read-only):
--   SELECT id, public, file_size_limit, allowed_mime_types
--     FROM storage.buckets WHERE id IN ('avatars','post-media','message-media');
--   SELECT public.normalize_username('a___________________________.__z');
--   SELECT policyname, tablename FROM pg_policies
--    WHERE schemaname = 'public'
--      AND policyname IN ('post_media_select_visible','polls_select_visible','poll_options_select_visible');
-- =============================================================================

-- 1. Add missing 'video/quicktime' MIME type to existing private message-media bucket
UPDATE storage.buckets
   SET allowed_mime_types = (
     SELECT array_agg(DISTINCT m ORDER BY m)
       FROM unnest(
         coalesce(allowed_mime_types, ARRAY[]::text[]) ||
         ARRAY['video/quicktime']::text[]
       ) AS m
   )
 WHERE id = 'message-media'
   AND NOT ('video/quicktime' = ANY(coalesce(allowed_mime_types, ARRAY[]::text[])));

-- 2. Ensure normalize_username() never returns leading/trailing '.' or '_' after truncation
CREATE OR REPLACE FUNCTION public.normalize_username(raw_input text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
  cleaned text;
BEGIN
  cleaned := lower(coalesce(raw_input, ''));
  cleaned := regexp_replace(cleaned, '[^a-z0-9._]+', '_', 'g');
  cleaned := regexp_replace(cleaned, '_{2,}', '_', 'g');
  cleaned := regexp_replace(cleaned, '^[._]+|[._]+$', '', 'g');
  cleaned := left(cleaned, 30);
  cleaned := regexp_replace(cleaned, '^[._]+|[._]+$', '', 'g');
  IF length(cleaned) < 3 THEN
    cleaned := 'user_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8);
  END IF;
  RETURN cleaned;
END;
$$;

-- 3. Notify user when a pending private follow request transitions to 'accepted'
CREATE OR REPLACE FUNCTION public.notify_on_follow_accepted()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
    PERFORM public.insert_notification_if_allowed(NEW.following_id, NEW.follower_id, 'follows', NULL, NULL);
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notify_on_follow_accepted') THEN
    CREATE TRIGGER trg_notify_on_follow_accepted
      AFTER UPDATE OF status ON public.follows
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_follow_accepted();
  END IF;
END
$$;

-- 4. Keep hashtags.posts_count accurate on post soft-delete
CREATE OR REPLACE FUNCTION public.sync_hashtags_on_soft_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    UPDATE public.hashtags h
       SET posts_count = greatest(h.posts_count - 1, 0)
     WHERE h.id IN (
       SELECT ph.hashtag_id FROM public.post_hashtags ph WHERE ph.post_id = NEW.id
     );
  ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    UPDATE public.hashtags h
       SET posts_count = h.posts_count + 1
     WHERE h.id IN (
       SELECT ph.hashtag_id FROM public.post_hashtags ph WHERE ph.post_id = NEW.id
     );
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_hashtags_soft_delete') THEN
    CREATE TRIGGER trg_posts_hashtags_soft_delete
      AFTER UPDATE OF deleted_at ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.sync_hashtags_on_soft_delete();
  END IF;
END
$$;

-- 5. Align post_media / polls / poll_options SELECT RLS with posts visibility & expiry
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'post_media' AND policyname = 'post_media_select_visible'
  ) THEN
    ALTER POLICY post_media_select_visible ON public.post_media
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (
               p.author_id = auth.uid()
               OR (
                 p.deleted_at IS NULL
                 AND (p.expires_at IS NULL OR p.expires_at > timezone('utc', now()))
                 AND NOT public.is_blocked_between(auth.uid(), p.author_id)
                 AND (
                   (p.visibility = 'public' AND public.can_view_profile(p.author_id))
                   OR (p.visibility = 'followers' AND public.is_following(auth.uid(), p.author_id))
                 )
               )
             )
        )
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'polls' AND policyname = 'polls_select_visible'
  ) THEN
    ALTER POLICY polls_select_visible ON public.polls
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (
               p.author_id = auth.uid()
               OR (
                 p.deleted_at IS NULL
                 AND (p.expires_at IS NULL OR p.expires_at > timezone('utc', now()))
                 AND NOT public.is_blocked_between(auth.uid(), p.author_id)
                 AND (
                   (p.visibility = 'public' AND public.can_view_profile(p.author_id))
                   OR (p.visibility = 'followers' AND public.is_following(auth.uid(), p.author_id))
                 )
               )
             )
        )
      );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'poll_options' AND policyname = 'poll_options_select_visible'
  ) THEN
    ALTER POLICY poll_options_select_visible ON public.poll_options
      USING (
        EXISTS (
          SELECT 1 FROM public.polls pl
            JOIN public.posts p ON p.id = pl.post_id
           WHERE pl.id = poll_id
             AND (
               p.author_id = auth.uid()
               OR (
                 p.deleted_at IS NULL
                 AND (p.expires_at IS NULL OR p.expires_at > timezone('utc', now()))
                 AND NOT public.is_blocked_between(auth.uid(), p.author_id)
                 AND (
                   (p.visibility = 'public' AND public.can_view_profile(p.author_id))
                   OR (p.visibility = 'followers' AND public.is_following(auth.uid(), p.author_id))
                 )
               )
             )
        )
      );
  END IF;
END
$$;
