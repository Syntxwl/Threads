-- =============================================================================
-- 012_functions_and_triggers.sql
-- Purpose: Automated auth-to-profile provisioning, counter synchronization,
--          message previews/unread counts, notifications, hashtag/mention
--          indexing, updated_at triggers, and safe RPC helpers.
-- Prerequisites: 001_core_schema.sql through 011_rls_policies.sql.
-- Safety: Non-destructive and idempotent. All SECURITY DEFINER functions pin
--         SET search_path = public to prevent search-path hijacking.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Automatic profile + user_settings creation on auth.users signup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  raw_handle text;
  base_username text;
  final_username text;
  display_label text;
  attempt integer := 0;
BEGIN
  raw_handle := coalesce(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    NULLIF(split_part(coalesce(NEW.email, ''), '@', 1), ''),
    'user_' || substr(replace(NEW.id::text, '-', ''), 1, 8)
  );

  base_username := public.normalize_username(raw_handle);
  final_username := base_username;

  -- Guarantee collision-free case-insensitive username
  WHILE EXISTS (
    SELECT 1 FROM public.profiles WHERE lower(username) = lower(final_username)
  ) LOOP
    attempt := attempt + 1;
    final_username := left(base_username, 23) || '_' || substr(md5(NEW.id::text || attempt::text), 1, 5);
    EXIT WHEN attempt >= 10;
  END LOOP;

  display_label := coalesce(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'name'), ''),
    final_username
  );

  INSERT INTO public.profiles (
    id,
    username,
    display_name,
    avatar_url,
    avatar_initials
  )
  VALUES (
    NEW.id,
    final_username,
    left(display_label, 80),
    CASE
      WHEN (NEW.raw_user_meta_data ->> 'avatar_url') ~* '^https?://'
        THEN NEW.raw_user_meta_data ->> 'avatar_url'
      ELSE NULL
    END,
    upper(left(regexp_replace(display_label, '[^[:alnum:]]', '', 'g'), 2))
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 2. Counter synchronization functions
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_post_likes_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET likes_count = greatest(likes_count - 1, 0) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_post_reposts_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET reposts_count = reposts_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET reposts_count = greatest(reposts_count - 1, 0) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_post_shares_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.posts SET shares_count = shares_count + 1 WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.posts SET shares_count = greatest(shares_count - 1, 0) WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_post_counters()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.deleted_at IS NULL THEN
      IF NEW.parent_post_id IS NULL THEN
        UPDATE public.profiles SET posts_count = posts_count + 1 WHERE id = NEW.author_id;
      ELSE
        UPDATE public.posts SET replies_count = replies_count + 1 WHERE id = NEW.parent_post_id;
      END IF;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.deleted_at IS NULL THEN
      IF OLD.parent_post_id IS NULL THEN
        UPDATE public.profiles SET posts_count = greatest(posts_count - 1, 0) WHERE id = OLD.author_id;
      ELSE
        UPDATE public.posts SET replies_count = greatest(replies_count - 1, 0) WHERE id = OLD.parent_post_id;
      END IF;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Handle soft-delete / restore transitions
    IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
      IF NEW.parent_post_id IS NULL THEN
        UPDATE public.profiles SET posts_count = greatest(posts_count - 1, 0) WHERE id = NEW.author_id;
      ELSE
        UPDATE public.posts SET replies_count = greatest(replies_count - 1, 0) WHERE id = NEW.parent_post_id;
      END IF;
    ELSIF OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
      IF NEW.parent_post_id IS NULL THEN
        UPDATE public.profiles SET posts_count = posts_count + 1 WHERE id = NEW.author_id;
      ELSE
        UPDATE public.posts SET replies_count = replies_count + 1 WHERE id = NEW.parent_post_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_follow_counters()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status = 'accepted' THEN
    UPDATE public.profiles SET following_count = following_count + 1 WHERE id = NEW.follower_id;
    UPDATE public.profiles SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
  ELSIF TG_OP = 'DELETE' AND OLD.status = 'accepted' THEN
    UPDATE public.profiles SET following_count = greatest(following_count - 1, 0) WHERE id = OLD.follower_id;
    UPDATE public.profiles SET followers_count = greatest(followers_count - 1, 0) WHERE id = OLD.following_id;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF OLD.status = 'pending' AND NEW.status = 'accepted' THEN
      UPDATE public.profiles SET following_count = following_count + 1 WHERE id = NEW.follower_id;
      UPDATE public.profiles SET followers_count = followers_count + 1 WHERE id = NEW.following_id;
    ELSIF OLD.status = 'accepted' AND NEW.status = 'pending' THEN
      UPDATE public.profiles SET following_count = greatest(following_count - 1, 0) WHERE id = NEW.follower_id;
      UPDATE public.profiles SET followers_count = greatest(followers_count - 1, 0) WHERE id = NEW.following_id;
    END IF;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_poll_option_votes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.poll_options SET votes_count = votes_count + 1 WHERE id = NEW.option_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.poll_options SET votes_count = greatest(votes_count - 1, 0) WHERE id = OLD.option_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND OLD.option_id IS DISTINCT FROM NEW.option_id THEN
    UPDATE public.poll_options SET votes_count = greatest(votes_count - 1, 0) WHERE id = OLD.option_id;
    UPDATE public.poll_options SET votes_count = votes_count + 1 WHERE id = NEW.option_id;
    RETURN NEW;
  END IF;
  RETURN coalesce(NEW, OLD);
END;
$$;

-- -----------------------------------------------------------------------------
-- 3. Messaging metadata + unread counts trigger
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_message_metadata()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  preview text;
BEGIN
  preview := CASE
    WHEN NEW.deleted_at IS NOT NULL THEN ''
    WHEN length(trim(NEW.body)) > 0 THEN left(trim(NEW.body), 120)
    WHEN NEW.shared_post_id IS NOT NULL THEN 'Shared post'
    ELSE 'Attachment'
  END;

  UPDATE public.conversations
     SET last_message_at = NEW.created_at,
         last_message_preview = preview,
         updated_at = timezone('utc', now())
   WHERE id = NEW.conversation_id;

  UPDATE public.conversation_members
     SET unread_count = unread_count + 1
   WHERE conversation_id = NEW.conversation_id
     AND user_id <> NEW.sender_id;

  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 4. Notifications helper & triggers (honoring user_settings and blocks)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.insert_notification_if_allowed(
  p_recipient_id uuid,
  p_actor_id uuid,
  p_type text,
  p_target_post_id uuid DEFAULT NULL,
  p_snippet text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s RECORD;
  allowed boolean := true;
BEGIN
  IF p_recipient_id IS NULL OR p_actor_id IS NULL OR p_recipient_id = p_actor_id THEN
    RETURN;
  END IF;
  IF public.is_blocked_between(p_recipient_id, p_actor_id) THEN
    RETURN;
  END IF;

  SELECT * INTO s FROM public.user_settings WHERE user_id = p_recipient_id;
  IF FOUND THEN
    IF s.pause_notifications THEN
      RETURN;
    END IF;
    allowed := CASE p_type
      WHEN 'likes' THEN s.notify_likes
      WHEN 'replies' THEN s.notify_replies
      WHEN 'mentions' THEN s.notify_mentions
      WHEN 'follows' THEN s.notify_follows
      WHEN 'messages' THEN s.notify_messages
      ELSE true
    END;
  END IF;

  IF allowed THEN
    INSERT INTO public.notifications (recipient_id, actor_id, type, target_post_id, snippet)
    VALUES (p_recipient_id, p_actor_id, p_type, p_target_post_id, left(p_snippet, 240));
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_like()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p_rec RECORD;
BEGIN
  SELECT author_id, content INTO p_rec FROM public.posts WHERE id = NEW.post_id;
  IF FOUND THEN
    PERFORM public.insert_notification_if_allowed(p_rec.author_id, NEW.user_id, 'likes', NEW.post_id, p_rec.content);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_repost()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  p_rec RECORD;
BEGIN
  SELECT author_id, content INTO p_rec FROM public.posts WHERE id = NEW.post_id;
  IF FOUND THEN
    PERFORM public.insert_notification_if_allowed(p_rec.author_id, NEW.user_id, 'reposts', NEW.post_id, p_rec.content);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'accepted' THEN
    PERFORM public.insert_notification_if_allowed(NEW.following_id, NEW.follower_id, 'follows', NULL, NULL);
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_on_reply()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_author uuid;
BEGIN
  IF NEW.parent_post_id IS NOT NULL AND NEW.deleted_at IS NULL THEN
    SELECT author_id INTO parent_author FROM public.posts WHERE id = NEW.parent_post_id;
    IF FOUND THEN
      PERFORM public.insert_notification_if_allowed(parent_author, NEW.author_id, 'replies', NEW.id, NEW.content);
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 5. Hashtag & mention extraction on post insert/update
-- -----------------------------------------------------------------------------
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
  raw_mention text;
  m_user_id uuid;
BEGIN
  IF NEW.deleted_at IS NOT NULL THEN
    RETURN NEW;
  END IF;

  -- Re-sync hashtags for updated post content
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
      END;
    ELSE
      UPDATE public.hashtags SET posts_count = posts_count + 1 WHERE id = h_id;
    END IF;

    IF h_id IS NOT NULL THEN
      INSERT INTO public.post_hashtags (post_id, hashtag_id)
      VALUES (NEW.id, h_id)
      ON CONFLICT (post_id, hashtag_id) DO NOTHING;
    END IF;
  END LOOP;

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

-- -----------------------------------------------------------------------------
-- 6. Safe RPC helpers
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_conversation_read(conv_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF NOT public.is_conversation_member(conv_id, auth.uid()) THEN
    RAISE EXCEPTION 'Not a member of this conversation';
  END IF;

  UPDATE public.conversation_members
     SET unread_count = 0,
         last_read_at = timezone('utc', now())
   WHERE conversation_id = conv_id
     AND user_id = auth.uid();
END;
$$;

CREATE OR REPLACE FUNCTION public.get_user_insights(window_key text DEFAULT '7d')
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  since_ts timestamptz;
  result jsonb;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  since_ts := CASE window_key
    WHEN '30d' THEN timezone('utc', now()) - interval '30 days'
    WHEN '90d' THEN timezone('utc', now()) - interval '90 days'
    ELSE timezone('utc', now()) - interval '7 days'
  END;

  SELECT jsonb_build_object(
    'window', window_key,
    'postsCount', count(*) FILTER (WHERE p.parent_post_id IS NULL),
    'repliesCount', count(*) FILTER (WHERE p.parent_post_id IS NOT NULL),
    'likesReceived', coalesce(sum(p.likes_count), 0),
    'repostsReceived', coalesce(sum(p.reposts_count), 0),
    'sharesReceived', coalesce(sum(p.shares_count), 0),
    'followersCount', (SELECT followers_count FROM public.profiles WHERE id = me),
    'followingCount', (SELECT following_count FROM public.profiles WHERE id = me)
  )
  INTO result
  FROM public.posts p
  WHERE p.author_id = me
    AND p.deleted_at IS NULL
    AND p.created_at >= since_ts;

  RETURN coalesce(result, '{}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_trending_topics(max_items integer DEFAULT 15)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.trending_topics (tag, posts_count, updated_at)
  SELECT h.tag, count(ph.post_id)::integer AS cnt, timezone('utc', now())
    FROM public.hashtags h
    JOIN public.post_hashtags ph ON ph.hashtag_id = h.id
    JOIN public.posts p ON p.id = ph.post_id
   WHERE p.deleted_at IS NULL
     AND p.created_at >= timezone('utc', now()) - interval '7 days'
   GROUP BY h.tag
   ORDER BY cnt DESC
   LIMIT least(greatest(coalesce(max_items, 15), 1), 50)
  ON CONFLICT (lower(tag)) DO UPDATE
    SET posts_count = EXCLUDED.posts_count,
        updated_at = timezone('utc', now());
END;
$$;

-- Restrict server-maintenance RPC from client roles
REVOKE EXECUTE ON FUNCTION public.refresh_trending_topics(integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.insert_notification_if_allowed(uuid, uuid, text, uuid, text) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Attach all triggers idempotently
-- -----------------------------------------------------------------------------
DO $$
BEGIN
  -- auth.users signup hook
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_on_auth_user_created') THEN
    CREATE TRIGGER trg_on_auth_user_created
      AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
  END IF;

  -- updated_at triggers
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_updated_at') THEN
    CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_user_settings_updated_at') THEN
    CREATE TRIGGER trg_user_settings_updated_at BEFORE UPDATE ON public.user_settings
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_updated_at') THEN
    CREATE TRIGGER trg_posts_updated_at BEFORE UPDATE ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_drafts_updated_at') THEN
    CREATE TRIGGER trg_drafts_updated_at BEFORE UPDATE ON public.drafts
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_custom_lists_updated_at') THEN
    CREATE TRIGGER trg_custom_lists_updated_at BEFORE UPDATE ON public.custom_lists
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_trending_topics_updated_at') THEN
    CREATE TRIGGER trg_trending_topics_updated_at BEFORE UPDATE ON public.trending_topics
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_saved_collections_updated_at') THEN
    CREATE TRIGGER trg_saved_collections_updated_at BEFORE UPDATE ON public.saved_collections
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_conversations_updated_at') THEN
    CREATE TRIGGER trg_conversations_updated_at BEFORE UPDATE ON public.conversations
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_messages_updated_at') THEN
    CREATE TRIGGER trg_messages_updated_at BEFORE UPDATE ON public.messages
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_reports_updated_at') THEN
    CREATE TRIGGER trg_reports_updated_at BEFORE UPDATE ON public.reports
      FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
  END IF;

  -- Domain integrity triggers
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_sync_profile_privacy') THEN
    CREATE TRIGGER trg_sync_profile_privacy AFTER INSERT OR UPDATE OF private_profile ON public.user_settings
      FOR EACH ROW EXECUTE FUNCTION public.sync_profile_privacy();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_validate_poll_vote') THEN
    CREATE TRIGGER trg_validate_poll_vote BEFORE INSERT OR UPDATE ON public.poll_votes
      FOR EACH ROW EXECUTE FUNCTION public.validate_poll_vote();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_thread_metadata') THEN
    CREATE TRIGGER trg_posts_thread_metadata BEFORE INSERT ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.set_post_thread_metadata();
  END IF;

  -- Counter sync triggers
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_likes_count') THEN
    CREATE TRIGGER trg_post_likes_count AFTER INSERT OR DELETE ON public.post_likes
      FOR EACH ROW EXECUTE FUNCTION public.sync_post_likes_count();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_reposts_count') THEN
    CREATE TRIGGER trg_post_reposts_count AFTER INSERT OR DELETE ON public.post_reposts
      FOR EACH ROW EXECUTE FUNCTION public.sync_post_reposts_count();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_post_shares_count') THEN
    CREATE TRIGGER trg_post_shares_count AFTER INSERT OR DELETE ON public.post_shares
      FOR EACH ROW EXECUTE FUNCTION public.sync_post_shares_count();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_counters') THEN
    CREATE TRIGGER trg_posts_counters AFTER INSERT OR UPDATE OF deleted_at OR DELETE ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.sync_post_counters();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_follows_counters') THEN
    CREATE TRIGGER trg_follows_counters AFTER INSERT OR UPDATE OF status OR DELETE ON public.follows
      FOR EACH ROW EXECUTE FUNCTION public.sync_follow_counters();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_poll_votes_count') THEN
    CREATE TRIGGER trg_poll_votes_count AFTER INSERT OR UPDATE OF option_id OR DELETE ON public.poll_votes
      FOR EACH ROW EXECUTE FUNCTION public.sync_poll_option_votes();
  END IF;

  -- Messaging metadata & unread counter trigger
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_messages_metadata') THEN
    CREATE TRIGGER trg_messages_metadata AFTER INSERT ON public.messages
      FOR EACH ROW EXECUTE FUNCTION public.sync_message_metadata();
  END IF;

  -- Notifications triggers
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notify_on_like') THEN
    CREATE TRIGGER trg_notify_on_like AFTER INSERT ON public.post_likes
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_like();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notify_on_repost') THEN
    CREATE TRIGGER trg_notify_on_repost AFTER INSERT ON public.post_reposts
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_repost();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notify_on_follow') THEN
    CREATE TRIGGER trg_notify_on_follow AFTER INSERT ON public.follows
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_follow();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_notify_on_reply') THEN
    CREATE TRIGGER trg_notify_on_reply AFTER INSERT ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.notify_on_reply();
  END IF;

  -- Hashtags & mentions parser
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_extract_tags_mentions') THEN
    CREATE TRIGGER trg_posts_extract_tags_mentions AFTER INSERT OR UPDATE OF content ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.extract_post_hashtags_and_mentions();
  END IF;
END
$$;

-- -----------------------------------------------------------------------------
-- 8. Protect server-managed counters & verification flag from client tampering
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_profile_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND current_setting('role', true) = 'authenticated' THEN
    IF NEW.is_verified IS DISTINCT FROM OLD.is_verified
       OR NEW.followers_count IS DISTINCT FROM OLD.followers_count
       OR NEW.following_count IS DISTINCT FROM OLD.following_count
       OR NEW.posts_count IS DISTINCT FROM OLD.posts_count THEN
      RAISE EXCEPTION 'Server-managed profile fields cannot be modified directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.prevent_post_tampering()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND current_setting('role', true) = 'authenticated' THEN
    IF NEW.likes_count IS DISTINCT FROM OLD.likes_count
       OR NEW.replies_count IS DISTINCT FROM OLD.replies_count
       OR NEW.reposts_count IS DISTINCT FROM OLD.reposts_count
       OR NEW.shares_count IS DISTINCT FROM OLD.shares_count
       OR NEW.author_id IS DISTINCT FROM OLD.author_id THEN
      RAISE EXCEPTION 'Server-managed post fields cannot be modified directly';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_profiles_prevent_tampering') THEN
    CREATE TRIGGER trg_profiles_prevent_tampering BEFORE UPDATE ON public.profiles
      FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_tampering();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_posts_prevent_tampering') THEN
    CREATE TRIGGER trg_posts_prevent_tampering BEFORE UPDATE ON public.posts
      FOR EACH ROW EXECUTE FUNCTION public.prevent_post_tampering();
  END IF;
END
$$;

