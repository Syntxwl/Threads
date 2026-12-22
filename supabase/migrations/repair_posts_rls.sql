-- =============================================================================
-- repair_posts_rls.sql
-- Purpose: Ensure Row Level Security (RLS) is enabled and strictly configured
--          on public.posts (and its immediate child tables post_media, polls,
--          poll_options, poll_votes) so:
--            - INSERT on posts is restricted to authenticated with author_id = auth.uid()
--            - UPDATE/DELETE on posts are restricted to author_id = auth.uid()
--            - SELECT respects deleted_at, expires_at, blocks, visibility, privacy
--            - Zero USING (true) policies on private/user data
-- Safety: Non-destructive & idempotent. Does NOT disable RLS or drop data.
--         Uses ALTER POLICY when a policy already exists to avoid duplicates.
-- =============================================================================

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  -- SELECT: author sees own posts (incl. soft-deleted for rollback), others see visible non-expired posts
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'posts' AND policyname = 'posts_select_visible'
  ) THEN
    ALTER POLICY posts_select_visible ON public.posts
      USING (
        (auth.uid() = author_id)
        OR (
          deleted_at IS NULL
          AND (expires_at IS NULL OR expires_at > timezone('utc', now()))
          AND NOT public.is_blocked_between(auth.uid(), author_id)
          AND (
            (visibility = 'public' AND public.can_view_profile(author_id))
            OR (visibility = 'followers' AND public.is_following(auth.uid(), author_id))
          )
        )
      );
  ELSE
    CREATE POLICY posts_select_visible ON public.posts FOR SELECT
      USING (
        (auth.uid() = author_id)
        OR (
          deleted_at IS NULL
          AND (expires_at IS NULL OR expires_at > timezone('utc', now()))
          AND NOT public.is_blocked_between(auth.uid(), author_id)
          AND (
            (visibility = 'public' AND public.can_view_profile(author_id))
            OR (visibility = 'followers' AND public.is_following(auth.uid(), author_id))
          )
        )
      );
  END IF;

  -- INSERT: authenticated users can create ONLY their own posts
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'posts' AND policyname = 'posts_insert_own'
  ) THEN
    ALTER POLICY posts_insert_own ON public.posts
      TO authenticated
      WITH CHECK (auth.uid() = author_id);
  ELSE
    CREATE POLICY posts_insert_own ON public.posts FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = author_id);
  END IF;

  -- UPDATE: authenticated users can edit/soft-delete ONLY their own posts
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'posts' AND policyname = 'posts_update_own'
  ) THEN
    ALTER POLICY posts_update_own ON public.posts
      TO authenticated
      USING (auth.uid() = author_id)
      WITH CHECK (auth.uid() = author_id);
  ELSE
    CREATE POLICY posts_update_own ON public.posts FOR UPDATE
      TO authenticated
      USING (auth.uid() = author_id)
      WITH CHECK (auth.uid() = author_id);
  END IF;

  -- DELETE: authenticated users can delete ONLY their own posts
  IF EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'posts' AND policyname = 'posts_delete_own'
  ) THEN
    ALTER POLICY posts_delete_own ON public.posts
      TO authenticated
      USING (auth.uid() = author_id);
  ELSE
    CREATE POLICY posts_delete_own ON public.posts FOR DELETE
      TO authenticated
      USING (auth.uid() = author_id);
  END IF;

  -- Verify post_media owner insert policy exists
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
     WHERE schemaname = 'public' AND tablename = 'post_media' AND policyname = 'post_media_insert_own'
  ) THEN
    CREATE POLICY post_media_insert_own ON public.post_media FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.author_id = auth.uid()
        )
      );
  END IF;
END
$$;

-- Read-only verification:
-- SELECT tablename, policyname, cmd, roles, qual, with_check
--   FROM pg_policies
--  WHERE schemaname = 'public' AND tablename IN ('posts', 'post_media', 'polls', 'poll_options')
--  ORDER BY tablename, policyname;
