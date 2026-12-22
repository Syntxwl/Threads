-- =============================================================================
-- 010_storage.sql
-- Purpose: Create required Storage buckets (preserving any existing buckets &
--          files) and configure folder-scoped RLS policies for storage.objects.
-- Buckets:
--   - avatars       (public read, 5 MB max, images only)
--   - post-media    (public read, 25 MB max, images/videos)
--   - message-media (PRIVATE read, 20 MB max, images/videos/audio)
-- Path conventions:
--   - avatars/{user_id}/{filename}
--   - post-media/{user_id}/{post_id}/{filename}
--   - message-media/{conversation_id}/{user_id}/{filename}
-- Safety: ON CONFLICT (id) DO NOTHING preserves existing buckets and files.
-- =============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  (
    'avatars',
    'avatars',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  ),
  (
    'post-media',
    'post-media',
    true,
    26214400,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
  ),
  (
    'message-media',
    'message-media',
    false,
    20971520,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/ogg']
  )
ON CONFLICT (id) DO NOTHING;

-- Policies on storage.objects (created only if absent — never drops existing policies)
DO $$
BEGIN
  -- 1. AVATARS
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_public_read'
  ) THEN
    CREATE POLICY avatars_public_read
      ON storage.objects FOR SELECT
      USING (bucket_id = 'avatars');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_owner_insert'
  ) THEN
    CREATE POLICY avatars_owner_insert
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_owner_update'
  ) THEN
    CREATE POLICY avatars_owner_update
      ON storage.objects FOR UPDATE
      TO authenticated
      USING (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
      )
      WITH CHECK (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'avatars_owner_delete'
  ) THEN
    CREATE POLICY avatars_owner_delete
      ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'avatars'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  -- 2. POST-MEDIA
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'post_media_public_read'
  ) THEN
    CREATE POLICY post_media_public_read
      ON storage.objects FOR SELECT
      USING (bucket_id = 'post-media');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'post_media_owner_insert'
  ) THEN
    CREATE POLICY post_media_owner_insert
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'post-media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'post_media_owner_delete'
  ) THEN
    CREATE POLICY post_media_owner_delete
      ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'post-media'
        AND (storage.foldername(name))[1] = auth.uid()::text
      );
  END IF;

  -- 3. MESSAGE-MEDIA (strictly private to conversation members)
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'message_media_member_read'
  ) THEN
    CREATE POLICY message_media_member_read
      ON storage.objects FOR SELECT
      TO authenticated
      USING (
        bucket_id = 'message-media'
        AND CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
          ELSE false
        END
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'message_media_member_insert'
  ) THEN
    CREATE POLICY message_media_member_insert
      ON storage.objects FOR INSERT
      TO authenticated
      WITH CHECK (
        bucket_id = 'message-media'
        AND (storage.foldername(name))[2] = auth.uid()::text
        AND CASE
          WHEN (storage.foldername(name))[1] ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            THEN public.is_conversation_member(((storage.foldername(name))[1])::uuid, auth.uid())
          ELSE false
        END
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'storage' AND tablename = 'objects' AND policyname = 'message_media_sender_delete'
  ) THEN
    CREATE POLICY message_media_sender_delete
      ON storage.objects FOR DELETE
      TO authenticated
      USING (
        bucket_id = 'message-media'
        AND (storage.foldername(name))[2] = auth.uid()::text
      );
  END IF;
END
$$;
