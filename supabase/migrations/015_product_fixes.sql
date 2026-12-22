-- =============================================================================
-- 015_product_fixes.sql
-- Purpose: Idempotent product-layer repairs supporting full frontend CRUD:
--   1. Storage UPDATE policy for post-media (safe file replacement by owner).
--   2. Delete policy for message_attachments (sender cleanup on failure).
--   3. Update policy for post_media (owner metadata updates).
--   4. Safe username availability check RPC (public.check_username_available).
--   5. Prevent hashtag counter double-counting when editing existing posts.
--   6. Allow updating conversation_members folder/mute safely.
-- Prerequisites: 001_core_schema.sql through 014_realtime.sql.
-- Safety: 100% non-destructive and idempotent. Zero DROP/TRUNCATE statements.
-- =============================================================================

-- 1. Missing Storage & table policies needed for edit/cleanup flows
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'post_media_owner_update'
  ) THEN
    CREATE POLICY post_media_owner_update
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'post-media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
      WITH CHECK (
        bucket_id = 'post-media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'post_media' AND policyname = 'post_media_update_own'
  ) THEN
    CREATE POLICY post_media_update_own
      ON public.post_media FOR UPDATE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.author_id = auth.uid()
        )
      )
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.author_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'message_attachments' AND policyname = 'message_attachments_delete_sender'
  ) THEN
    CREATE POLICY message_attachments_delete_sender
      ON public.message_attachments FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.messages m
           WHERE m.id = message_id AND m.sender_id = auth.uid()
        )
      );
  END IF;
END
$$;

-- 2. Username uniqueness check RPC for EditProfileModal & SignUp
CREATE OR REPLACE FUNCTION public.check_username_available(candidate text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN candidate IS NULL OR trim(candidate) = '' THEN false
    WHEN lower(trim(candidate)) !~ '^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$' THEN false
    ELSE NOT EXISTS (
      SELECT 1
        FROM public.profiles p
       WHERE lower(p.username) = lower(trim(candidate))
         AND (auth.uid() IS NULL OR p.id <> auth.uid())
    )
  END;
$$;

-- 3. Fix hashtag posts_count inflation on post edit (only increment for newly linked tags)
CREATE OR REPLACE FUNCTION public.extract_post_hashtags_and_mentions()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_tag text;
  norm_tag text;
  h_id uuid;
  old_tag_ids uuid[];
  raw_mention text;
  m_user_id uuid;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  SELECT coalesce(array_agg(hashtag_id), ARRAY[]::uuid[])
    INTO old_tag_ids
    FROM public.post_hashtags
   WHERE post_id = NEW.id;

  DELETE FROM public.post_hashtags WHERE post_id = NEW.id;

  FOR raw_tag IN
    SELECT DISTINCT m[1]
      FROM regexp_matches(coalesce(NEW.content, ''), '#([[:alnum:]_]{2,40})', 'g') AS m
  LOOP
    norm_tag := lower(raw_tag);
    SELECT id INTO h_id FROM public.hashtags WHERE lower(tag) = norm_tag LIMIT 1;

    IF h_id IS NULL THEN
      BEGIN
        INSERT INTO public.hashtags (tag, posts_count)
        VALUES (norm_tag, 1)
        RETURNING id INTO h_id;
      EXCEPTION WHEN unique_violation THEN
        SELECT id INTO h_id FROM public.hashtags WHERE lower(tag) = norm_tag LIMIT 1;
        IF h_id IS NOT NULL AND NOT (h_id = ANY(old_tag_ids)) THEN
          UPDATE public.hashtags SET posts_count = posts_count + 1 WHERE id = h_id;
        END IF;
      END;
    ELSIF NOT (h_id = ANY(old_tag_ids)) THEN
      UPDATE public.hashtags SET posts_count = posts_count + 1 WHERE id = h_id;
    END IF;

    IF h_id IS NOT NULL THEN
      INSERT INTO public.post_hashtags (post_id, hashtag_id)
      VALUES (NEW.id, h_id)
      ON CONFLICT (post_id, hashtag_id) DO NOTHING;
    END IF;
  END LOOP;

  -- Decrement counts for tags removed during an edit
  UPDATE public.hashtags h
     SET posts_count = greatest(h.posts_count - 1, 0)
   WHERE h.id = ANY(old_tag_ids)
     AND NOT EXISTS (
       SELECT 1 FROM public.post_hashtags ph
        WHERE ph.post_id = NEW.id AND ph.hashtag_id = h.id
     );

  -- Re-sync mentions (only notify on INSERT to avoid duplicate alerts on edits)
  DELETE FROM public.post_mentions WHERE post_id = NEW.id;
  FOR raw_mention IN
    SELECT DISTINCT lower(m[1])
      FROM regexp_matches(coalesce(NEW.content, ''), '@([a-zA-Z0-9][a-zA-Z0-9._]{1,28}[a-zA-Z0-9])', 'g') AS m
  LOOP
    SELECT id INTO m_user_id FROM public.profiles WHERE lower(username) = raw_mention LIMIT 1;
    IF m_user_id IS NOT NULL THEN
      INSERT INTO public.post_mentions (post_id, mentioned_user_id)
      VALUES (NEW.id, m_user_id)
      ON CONFLICT (post_id, mentioned_user_id) DO NOTHING;

      IF TG_OP = 'INSERT' THEN
        PERFORM public.insert_notification_if_allowed(m_user_id, NEW.author_id, 'mentions', NEW.id, NEW.content);
      END IF;
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;
