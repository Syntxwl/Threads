-- =============================================================================
-- 008_notifications.sql
-- Purpose: Activity/notifications matching ActivityItem in src/types/index.ts
--          plus user moderation reports from ReportProblemModal.
-- Prerequisites: 002_profiles.sql, 003_posts_and_media.sql.
-- Safety: Non-destructive and idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL
    CHECK (type IN ('follows', 'replies', 'mentions', 'reposts', 'likes', 'messages')),
  target_post_id uuid REFERENCES public.posts(id) ON DELETE CASCADE,
  snippet text CHECK (snippet IS NULL OR char_length(snippet) <= 240),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT notifications_not_self CHECK (recipient_id <> actor_id)
);

-- Moderation & problem reports (wires ReportProblemModal and content flagging)
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type text NOT NULL
    CHECK (target_type IN ('post', 'user', 'message', 'app_problem')),
  target_id uuid,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 120),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 2000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'reviewing', 'resolved', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);
