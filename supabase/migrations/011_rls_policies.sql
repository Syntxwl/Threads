-- =============================================================================
-- 011_rls_policies.sql
-- Purpose: Enable Row Level Security (RLS) on all 32 public tables and define
--          strict, idempotent access policies honoring ownership, privacy,
--          blocks, and conversation membership.
-- Prerequisites: 001_core_schema.sql through 010_storage.sql.
-- Safety: Non-destructive and idempotent. Never drops existing policies and
--         never uses USING (true) on private user data.
-- =============================================================================

-- 1. Enable RLS on every application table
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_list_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trending_topics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_reposts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_collection_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocked_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.restricted_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hidden_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hashtags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_hashtags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_mentions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recent_searches ENABLE ROW LEVEL SECURITY;

-- 2. Create policies idempotently (checks pg_policies before creating)
DO $$
BEGIN
  -- ---------------------------------------------------------------------------
  -- PROFILES
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='profiles_select_visible') THEN
    CREATE POLICY profiles_select_visible ON public.profiles FOR SELECT
      USING (
        auth.uid() = id
        OR NOT public.is_blocked_between(auth.uid(), id)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='profiles_insert_own') THEN
    CREATE POLICY profiles_insert_own ON public.profiles FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='profiles' AND policyname='profiles_update_own') THEN
    CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- USER SETTINGS (strictly owner-only)
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='user_settings' AND policyname='user_settings_owner_all') THEN
    CREATE POLICY user_settings_owner_all ON public.user_settings FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- POSTS
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='posts' AND policyname='posts_select_visible') THEN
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

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='posts' AND policyname='posts_insert_own') THEN
    CREATE POLICY posts_insert_own ON public.posts FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = author_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='posts' AND policyname='posts_update_own') THEN
    CREATE POLICY posts_update_own ON public.posts FOR UPDATE
      TO authenticated
      USING (auth.uid() = author_id)
      WITH CHECK (auth.uid() = author_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='posts' AND policyname='posts_delete_own') THEN
    CREATE POLICY posts_delete_own ON public.posts FOR DELETE
      TO authenticated
      USING (auth.uid() = author_id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- POST MEDIA
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_media' AND policyname='post_media_select_visible') THEN
    CREATE POLICY post_media_select_visible ON public.post_media FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (
               p.author_id = auth.uid()
               OR (p.deleted_at IS NULL AND public.can_view_profile(p.author_id) AND NOT public.is_blocked_between(auth.uid(), p.author_id))
             )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_media' AND policyname='post_media_insert_own') THEN
    CREATE POLICY post_media_insert_own ON public.post_media FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.author_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_media' AND policyname='post_media_delete_own') THEN
    CREATE POLICY post_media_delete_own ON public.post_media FOR DELETE
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.author_id = auth.uid()
        )
      );
  END IF;

  -- ---------------------------------------------------------------------------
  -- DRAFTS (strictly owner-only)
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='drafts' AND policyname='drafts_owner_all') THEN
    CREATE POLICY drafts_owner_all ON public.drafts FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- POLLS / OPTIONS / VOTES
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='polls' AND policyname='polls_select_visible') THEN
    CREATE POLICY polls_select_visible ON public.polls FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (p.author_id = auth.uid() OR (p.deleted_at IS NULL AND public.can_view_profile(p.author_id)))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='polls' AND policyname='polls_insert_own') THEN
    CREATE POLICY polls_insert_own ON public.polls FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.author_id = auth.uid())
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='poll_options' AND policyname='poll_options_select_visible') THEN
    CREATE POLICY poll_options_select_visible ON public.poll_options FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.polls pl
            JOIN public.posts p ON p.id = pl.post_id
           WHERE pl.id = poll_id
             AND (p.author_id = auth.uid() OR (p.deleted_at IS NULL AND public.can_view_profile(p.author_id)))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='poll_options' AND policyname='poll_options_insert_own') THEN
    CREATE POLICY poll_options_insert_own ON public.poll_options FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.polls pl
            JOIN public.posts p ON p.id = pl.post_id
           WHERE pl.id = poll_id AND p.author_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='poll_votes' AND policyname='poll_votes_select_own') THEN
    CREATE POLICY poll_votes_select_own ON public.poll_votes FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='poll_votes' AND policyname='poll_votes_insert_own') THEN
    CREATE POLICY poll_votes_insert_own ON public.poll_votes FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
          SELECT 1 FROM public.polls pl
            JOIN public.posts p ON p.id = pl.post_id
           WHERE pl.id = poll_id
             AND pl.ends_at > timezone('utc', now())
             AND p.deleted_at IS NULL
             AND public.can_view_profile(p.author_id)
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='poll_votes' AND policyname='poll_votes_delete_own') THEN
    CREATE POLICY poll_votes_delete_own ON public.poll_votes FOR DELETE
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- CUSTOM LISTS & MEMBERS
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='custom_lists' AND policyname='custom_lists_select_visible') THEN
    CREATE POLICY custom_lists_select_visible ON public.custom_lists FOR SELECT
      USING (owner_id = auth.uid() OR (is_public = true AND NOT public.is_blocked_between(auth.uid(), owner_id)));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='custom_lists' AND policyname='custom_lists_owner_write') THEN
    CREATE POLICY custom_lists_owner_write ON public.custom_lists FOR ALL
      TO authenticated
      USING (owner_id = auth.uid())
      WITH CHECK (owner_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='custom_list_members' AND policyname='custom_list_members_select_visible') THEN
    CREATE POLICY custom_list_members_select_visible ON public.custom_list_members FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.custom_lists cl
           WHERE cl.id = list_id
             AND (cl.owner_id = auth.uid() OR (cl.is_public = true AND NOT public.is_blocked_between(auth.uid(), cl.owner_id)))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='custom_list_members' AND policyname='custom_list_members_owner_write') THEN
    CREATE POLICY custom_list_members_owner_write ON public.custom_list_members FOR ALL
      TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.custom_lists cl WHERE cl.id = list_id AND cl.owner_id = auth.uid())
      )
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.custom_lists cl WHERE cl.id = list_id AND cl.owner_id = auth.uid())
      );
  END IF;

  -- ---------------------------------------------------------------------------
  -- TRENDING TOPICS (public read-only reference catalog; written by server RPC)
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='trending_topics' AND policyname='trending_topics_public_read') THEN
    CREATE POLICY trending_topics_public_read ON public.trending_topics FOR SELECT
      USING (true);
  END IF;

  -- ---------------------------------------------------------------------------
  -- REACTIONS: LIKES, REPOSTS, BOOKMARKS, COLLECTIONS, SHARES
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_likes' AND policyname='post_likes_select_visible') THEN
    CREATE POLICY post_likes_select_visible ON public.post_likes FOR SELECT
      USING (
        auth.uid() = user_id
        OR EXISTS (
          SELECT 1 FROM public.user_settings us
           WHERE us.user_id = post_likes.user_id AND us.private_likes = false
        )
        OR NOT EXISTS (
          SELECT 1 FROM public.user_settings us
           WHERE us.user_id = post_likes.user_id
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_likes' AND policyname='post_likes_insert_own') THEN
    CREATE POLICY post_likes_insert_own ON public.post_likes FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.deleted_at IS NULL
             AND NOT public.is_blocked_between(auth.uid(), p.author_id)
             AND public.can_view_profile(p.author_id)
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_likes' AND policyname='post_likes_delete_own') THEN
    CREATE POLICY post_likes_delete_own ON public.post_likes FOR DELETE
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_reposts' AND policyname='post_reposts_select_visible') THEN
    CREATE POLICY post_reposts_select_visible ON public.post_reposts FOR SELECT
      USING (
        auth.uid() = user_id
        OR (public.can_view_profile(user_id) AND NOT public.is_blocked_between(auth.uid(), user_id))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_reposts' AND policyname='post_reposts_insert_own') THEN
    CREATE POLICY post_reposts_insert_own ON public.post_reposts FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.deleted_at IS NULL
             AND NOT public.is_blocked_between(auth.uid(), p.author_id)
             AND public.can_view_profile(p.author_id)
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_reposts' AND policyname='post_reposts_delete_own') THEN
    CREATE POLICY post_reposts_delete_own ON public.post_reposts FOR DELETE
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  -- Bookmarks & collections are strictly private to owner
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_bookmarks' AND policyname='post_bookmarks_owner_all') THEN
    CREATE POLICY post_bookmarks_owner_all ON public.post_bookmarks FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='saved_collections' AND policyname='saved_collections_owner_all') THEN
    CREATE POLICY saved_collections_owner_all ON public.saved_collections FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='saved_collection_items' AND policyname='saved_collection_items_owner_all') THEN
    CREATE POLICY saved_collection_items_owner_all ON public.saved_collection_items FOR ALL
      TO authenticated
      USING (
        EXISTS (SELECT 1 FROM public.saved_collections sc WHERE sc.id = collection_id AND sc.user_id = auth.uid())
      )
      WITH CHECK (
        EXISTS (SELECT 1 FROM public.saved_collections sc WHERE sc.id = collection_id AND sc.user_id = auth.uid())
      );
  END IF;

  -- Shares: users see own share records; authenticated users can log shares of visible posts
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_shares' AND policyname='post_shares_select_own') THEN
    CREATE POLICY post_shares_select_own ON public.post_shares FOR SELECT
      TO authenticated
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_shares' AND policyname='post_shares_insert_own') THEN
    CREATE POLICY post_shares_insert_own ON public.post_shares FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = user_id
        AND EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id AND p.deleted_at IS NULL
             AND public.can_view_profile(p.author_id)
        )
      );
  END IF;

  -- ---------------------------------------------------------------------------
  -- SOCIAL GRAPH: FOLLOWS, BLOCKS, RESTRICTIONS, HIDDEN PROFILES
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='follows_select_visible') THEN
    CREATE POLICY follows_select_visible ON public.follows FOR SELECT
      USING (
        auth.uid() = follower_id
        OR auth.uid() = following_id
        OR (status = 'accepted' AND NOT public.is_blocked_between(auth.uid(), follower_id) AND NOT public.is_blocked_between(auth.uid(), following_id))
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='follows_insert_own') THEN
    CREATE POLICY follows_insert_own ON public.follows FOR INSERT
      TO authenticated
      WITH CHECK (
        auth.uid() = follower_id
        AND follower_id <> following_id
        AND NOT public.is_blocked_between(follower_id, following_id)
        AND (
          status = 'pending'
          OR (
            status = 'accepted'
            AND EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = following_id AND p.is_private = false)
          )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='follows_update_target') THEN
    CREATE POLICY follows_update_target ON public.follows FOR UPDATE
      TO authenticated
      USING (auth.uid() = following_id)
      WITH CHECK (auth.uid() = following_id AND status IN ('accepted', 'pending'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='follows' AND policyname='follows_delete_participant') THEN
    CREATE POLICY follows_delete_participant ON public.follows FOR DELETE
      TO authenticated
      USING (auth.uid() = follower_id OR auth.uid() = following_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='blocked_users' AND policyname='blocked_users_owner_all') THEN
    CREATE POLICY blocked_users_owner_all ON public.blocked_users FOR ALL
      TO authenticated
      USING (auth.uid() = blocker_id)
      WITH CHECK (auth.uid() = blocker_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='restricted_users' AND policyname='restricted_users_owner_all') THEN
    CREATE POLICY restricted_users_owner_all ON public.restricted_users FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hidden_profiles' AND policyname='hidden_profiles_owner_all') THEN
    CREATE POLICY hidden_profiles_owner_all ON public.hidden_profiles FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;

  -- ---------------------------------------------------------------------------
  -- MESSAGING (strictly private to conversation members)
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversations' AND policyname='conversations_select_member') THEN
    CREATE POLICY conversations_select_member ON public.conversations FOR SELECT
      TO authenticated
      USING (public.is_conversation_member(id, auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversations' AND policyname='conversations_insert_auth') THEN
    CREATE POLICY conversations_insert_auth ON public.conversations FOR INSERT
      TO authenticated
      WITH CHECK (created_by = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversations' AND policyname='conversations_update_member') THEN
    CREATE POLICY conversations_update_member ON public.conversations FOR UPDATE
      TO authenticated
      USING (public.is_conversation_member(id, auth.uid()))
      WITH CHECK (public.is_conversation_member(id, auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversation_members' AND policyname='conversation_members_select_member') THEN
    CREATE POLICY conversation_members_select_member ON public.conversation_members FOR SELECT
      TO authenticated
      USING (public.is_conversation_member(conversation_id, auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversation_members' AND policyname='conversation_members_insert_creator') THEN
    CREATE POLICY conversation_members_insert_creator ON public.conversation_members FOR INSERT
      TO authenticated
      WITH CHECK (
        user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.conversations c
           WHERE c.id = conversation_id AND c.created_by = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversation_members' AND policyname='conversation_members_update_own') THEN
    CREATE POLICY conversation_members_update_own ON public.conversation_members FOR UPDATE
      TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='conversation_members' AND policyname='conversation_members_delete_own') THEN
    CREATE POLICY conversation_members_delete_own ON public.conversation_members FOR DELETE
      TO authenticated
      USING (user_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='messages' AND policyname='messages_select_member') THEN
    CREATE POLICY messages_select_member ON public.messages FOR SELECT
      TO authenticated
      USING (public.is_conversation_member(conversation_id, auth.uid()));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='messages' AND policyname='messages_insert_member') THEN
    CREATE POLICY messages_insert_member ON public.messages FOR INSERT
      TO authenticated
      WITH CHECK (
        sender_id = auth.uid()
        AND public.is_conversation_member(conversation_id, auth.uid())
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='messages' AND policyname='messages_update_sender') THEN
    CREATE POLICY messages_update_sender ON public.messages FOR UPDATE
      TO authenticated
      USING (sender_id = auth.uid())
      WITH CHECK (sender_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='message_attachments' AND policyname='message_attachments_select_member') THEN
    CREATE POLICY message_attachments_select_member ON public.message_attachments FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.messages m
           WHERE m.id = message_id
             AND public.is_conversation_member(m.conversation_id, auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='message_attachments' AND policyname='message_attachments_insert_sender') THEN
    CREATE POLICY message_attachments_insert_sender ON public.message_attachments FOR INSERT
      TO authenticated
      WITH CHECK (
        EXISTS (
          SELECT 1 FROM public.messages m
           WHERE m.id = message_id AND m.sender_id = auth.uid()
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='message_reactions' AND policyname='message_reactions_select_member') THEN
    CREATE POLICY message_reactions_select_member ON public.message_reactions FOR SELECT
      TO authenticated
      USING (
        EXISTS (
          SELECT 1 FROM public.messages m
           WHERE m.id = message_id
             AND public.is_conversation_member(m.conversation_id, auth.uid())
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='message_reactions' AND policyname='message_reactions_write_own') THEN
    CREATE POLICY message_reactions_write_own ON public.message_reactions FOR ALL
      TO authenticated
      USING (user_id = auth.uid())
      WITH CHECK (
        user_id = auth.uid()
        AND EXISTS (
          SELECT 1 FROM public.messages m
           WHERE m.id = message_id
             AND public.is_conversation_member(m.conversation_id, auth.uid())
        )
      );
  END IF;

  -- ---------------------------------------------------------------------------
  -- NOTIFICATIONS & REPORTS
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='notifications_select_recipient') THEN
    CREATE POLICY notifications_select_recipient ON public.notifications FOR SELECT
      TO authenticated
      USING (recipient_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='notifications_update_recipient') THEN
    CREATE POLICY notifications_update_recipient ON public.notifications FOR UPDATE
      TO authenticated
      USING (recipient_id = auth.uid())
      WITH CHECK (recipient_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='notifications_delete_recipient') THEN
    CREATE POLICY notifications_delete_recipient ON public.notifications FOR DELETE
      TO authenticated
      USING (recipient_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='reports' AND policyname='reports_insert_own') THEN
    CREATE POLICY reports_insert_own ON public.reports FOR INSERT
      TO authenticated
      WITH CHECK (reporter_id = auth.uid());
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='reports' AND policyname='reports_select_own') THEN
    CREATE POLICY reports_select_own ON public.reports FOR SELECT
      TO authenticated
      USING (reporter_id = auth.uid());
  END IF;

  -- ---------------------------------------------------------------------------
  -- SEARCH: HASHTAGS, POST_HASHTAGS, POST_MENTIONS, RECENT_SEARCHES
  -- ---------------------------------------------------------------------------
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='hashtags' AND policyname='hashtags_public_read') THEN
    CREATE POLICY hashtags_public_read ON public.hashtags FOR SELECT
      USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_hashtags' AND policyname='post_hashtags_public_read') THEN
    CREATE POLICY post_hashtags_public_read ON public.post_hashtags FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (p.author_id = auth.uid() OR (p.deleted_at IS NULL AND public.can_view_profile(p.author_id)))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='post_mentions' AND policyname='post_mentions_select_visible') THEN
    CREATE POLICY post_mentions_select_visible ON public.post_mentions FOR SELECT
      USING (
        mentioned_user_id = auth.uid()
        OR EXISTS (
          SELECT 1 FROM public.posts p
           WHERE p.id = post_id
             AND (p.author_id = auth.uid() OR (p.deleted_at IS NULL AND public.can_view_profile(p.author_id)))
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='recent_searches' AND policyname='recent_searches_owner_all') THEN
    CREATE POLICY recent_searches_owner_all ON public.recent_searches FOR ALL
      TO authenticated
      USING (auth.uid() = user_id)
      WITH CHECK (auth.uid() = user_id);
  END IF;
END
$$;
