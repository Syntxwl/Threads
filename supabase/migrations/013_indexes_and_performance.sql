-- =============================================================================
-- 013_indexes_and_performance.sql
-- Purpose: Justified B-tree, partial, GIN (FTS + JSONB/array + pg_trgm), and
--          foreign-key covering indexes for every hot query in Threads.
-- Prerequisites: 001_core_schema.sql through 012_functions_and_triggers.sql.
-- Safety: Non-destructive and idempotent (CREATE INDEX IF NOT EXISTS).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Home & topic feeds (posts)
-- -----------------------------------------------------------------------------
-- Accelerates chronological top-level feed (For You / Home refresh)
CREATE INDEX IF NOT EXISTS posts_top_level_created_idx
  ON public.posts (created_at DESC)
  WHERE deleted_at IS NULL AND parent_post_id IS NULL;

-- Accelerates user profile "Threads" tab (ordered newest first)
CREATE INDEX IF NOT EXISTS posts_author_created_idx
  ON public.posts (author_id, created_at DESC)
  WHERE deleted_at IS NULL;

-- Accelerates user profile "Replies" tab
CREATE INDEX IF NOT EXISTS posts_author_replies_idx
  ON public.posts (author_id, created_at DESC)
  WHERE deleted_at IS NULL AND parent_post_id IS NOT NULL;

-- Accelerates thread reply expansion and root thread fetches
CREATE INDEX IF NOT EXISTS posts_parent_created_idx
  ON public.posts (parent_post_id, created_at ASC)
  WHERE deleted_at IS NULL AND parent_post_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS posts_root_created_idx
  ON public.posts (root_post_id, created_at ASC)
  WHERE deleted_at IS NULL;

-- Accelerates category chip filtering (e.g., ghost_posts, ai_threads, tech_threads)
CREATE INDEX IF NOT EXISTS posts_feed_categories_gin_idx
  ON public.posts USING gin (feed_categories)
  WHERE deleted_at IS NULL;

-- Accelerates ghost/expiring post cleanup jobs
CREATE INDEX IF NOT EXISTS posts_expires_at_idx
  ON public.posts (expires_at)
  WHERE expires_at IS NOT NULL AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Media, drafts, polls
-- -----------------------------------------------------------------------------
-- Accelerates ordered carousel loading per post
CREATE INDEX IF NOT EXISTS post_media_post_order_idx
  ON public.post_media (post_id, sort_order ASC);

-- Accelerates user's drafts modal sorted by most recently edited
CREATE INDEX IF NOT EXISTS drafts_user_updated_idx
  ON public.drafts (user_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS poll_options_poll_order_idx
  ON public.poll_options (poll_id, sort_order ASC);

CREATE INDEX IF NOT EXISTS poll_votes_option_idx
  ON public.poll_votes (option_id);

-- -----------------------------------------------------------------------------
-- 3. Reactions & bookmarks
-- -----------------------------------------------------------------------------
-- Accelerates "who liked" & post reaction hydration
CREATE INDEX IF NOT EXISTS post_likes_post_created_idx
  ON public.post_likes (post_id, created_at DESC);

-- Accelerates profile "Reposts" tab
CREATE INDEX IF NOT EXISTS post_reposts_user_created_idx
  ON public.post_reposts (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS post_reposts_post_idx
  ON public.post_reposts (post_id);

-- Accelerates SavedPage sorted newest saved first
CREATE INDEX IF NOT EXISTS post_bookmarks_user_created_idx
  ON public.post_bookmarks (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS post_bookmarks_post_idx
  ON public.post_bookmarks (post_id);

CREATE INDEX IF NOT EXISTS saved_collections_user_idx
  ON public.saved_collections (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS saved_collection_items_post_idx
  ON public.saved_collection_items (post_id);

CREATE INDEX IF NOT EXISTS post_shares_post_created_idx
  ON public.post_shares (post_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. Social graph & moderation lists
-- -----------------------------------------------------------------------------
-- Accelerates follower lookups & pending follow requests
CREATE INDEX IF NOT EXISTS follows_following_status_idx
  ON public.follows (following_id, status, created_at DESC);

-- Accelerates Following feed join on follower_id
CREATE INDEX IF NOT EXISTS follows_follower_status_idx
  ON public.follows (follower_id, status);

-- Fast bidirectional block checks inside RLS helper is_blocked_between()
CREATE INDEX IF NOT EXISTS blocked_users_blocked_idx
  ON public.blocked_users (blocked_id, blocker_id);

CREATE INDEX IF NOT EXISTS restricted_users_restricted_idx
  ON public.restricted_users (restricted_id);

CREATE INDEX IF NOT EXISTS hidden_profiles_hidden_idx
  ON public.hidden_profiles (hidden_id);

-- -----------------------------------------------------------------------------
-- 5. Custom lists & trending
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS custom_lists_owner_idx
  ON public.custom_lists (owner_id, pinned DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS custom_list_members_member_idx
  ON public.custom_list_members (member_id);

CREATE INDEX IF NOT EXISTS trending_topics_rank_idx
  ON public.trending_topics (posts_count DESC, updated_at DESC);

-- -----------------------------------------------------------------------------
-- 6. Direct & group messaging
-- -----------------------------------------------------------------------------
-- Accelerates inbox / requests / archived folder listing per user
CREATE INDEX IF NOT EXISTS conversation_members_user_folder_idx
  ON public.conversation_members (user_id, folder, unread_count DESC);

-- Accelerates conversation sorting by last activity
CREATE INDEX IF NOT EXISTS conversations_last_message_idx
  ON public.conversations (last_message_at DESC NULLS LAST);

-- Accelerates paginated chat history inside a conversation
CREATE INDEX IF NOT EXISTS messages_conversation_created_idx
  ON public.messages (conversation_id, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS messages_sender_idx
  ON public.messages (sender_id);

CREATE INDEX IF NOT EXISTS message_attachments_message_idx
  ON public.message_attachments (message_id);

CREATE INDEX IF NOT EXISTS message_reactions_message_idx
  ON public.message_reactions (message_id);

-- -----------------------------------------------------------------------------
-- 7. Notifications & reports
-- -----------------------------------------------------------------------------
-- Accelerates ActivityPage chronological list & unread badge count
CREATE INDEX IF NOT EXISTS notifications_recipient_created_idx
  ON public.notifications (recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS notifications_recipient_unread_idx
  ON public.notifications (recipient_id, created_at DESC)
  WHERE is_read = false;

CREATE INDEX IF NOT EXISTS notifications_recipient_type_idx
  ON public.notifications (recipient_id, type, created_at DESC);

CREATE INDEX IF NOT EXISTS reports_status_created_idx
  ON public.reports (status, created_at DESC);

CREATE INDEX IF NOT EXISTS reports_reporter_idx
  ON public.reports (reporter_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 8. Full-text search & trigram similarity (Russian + English)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS profiles_search_vector_gin_idx
  ON public.profiles USING gin (search_vector);

CREATE INDEX IF NOT EXISTS profiles_username_trgm_idx
  ON public.profiles USING gin (username gin_trgm_ops);

CREATE INDEX IF NOT EXISTS profiles_display_name_trgm_idx
  ON public.profiles USING gin (display_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS posts_search_vector_gin_idx
  ON public.posts USING gin (search_vector)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS posts_content_trgm_idx
  ON public.posts USING gin (content gin_trgm_ops)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS posts_topic_trgm_idx
  ON public.posts USING gin (topic gin_trgm_ops)
  WHERE deleted_at IS NULL AND topic IS NOT NULL;

CREATE INDEX IF NOT EXISTS post_hashtags_hashtag_idx
  ON public.post_hashtags (hashtag_id);

CREATE INDEX IF NOT EXISTS post_mentions_user_idx
  ON public.post_mentions (mentioned_user_id);

CREATE INDEX IF NOT EXISTS recent_searches_user_created_idx
  ON public.recent_searches (user_id, created_at DESC);
