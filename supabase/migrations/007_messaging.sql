-- =============================================================================
-- 007_messaging.sql
-- Purpose: Direct & group conversations, participants (inbox/requests/archived),
--          messages, private attachments, and reactions matching MessagesPage.tsx.
-- Prerequisites: 002_profiles.sql, 003_posts_and_media.sql, 006_followers.sql.
-- Safety: Non-destructive and idempotent.
-- =============================================================================

CREATE TABLE IF NOT EXISTS public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  is_group boolean NOT NULL DEFAULT false,
  title text CHECK (title IS NULL OR char_length(title) <= 80),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_message_at timestamptz,
  last_message_preview text,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member'
    CHECK (role IN ('owner', 'admin', 'member')),
  folder text NOT NULL DEFAULT 'inbox'
    CHECK (folder IN ('inbox', 'requests', 'archived')),
  unread_count integer NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  muted boolean NOT NULL DEFAULT false,
  last_read_at timestamptz,
  joined_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 2000),
  shared_post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL,
  reply_to_message_id uuid REFERENCES public.messages(id) ON DELETE SET NULL,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  updated_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.message_attachments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  storage_bucket text NOT NULL DEFAULT 'message-media',
  storage_path text NOT NULL,
  media_type text NOT NULL CHECK (media_type IN ('image', 'video', 'audio', 'file')),
  mime_type text,
  size_bytes bigint CHECK (size_bytes IS NULL OR size_bytes >= 0),
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now())
);

CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 16),
  created_at timestamptz NOT NULL DEFAULT timezone('utc', now()),
  PRIMARY KEY (message_id, user_id, emoji)
);

-- Membership check helper (avoids RLS recursion on conversation_members)
CREATE OR REPLACE FUNCTION public.is_conversation_member(conv_id uuid, check_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN conv_id IS NULL OR check_user_id IS NULL THEN false
    ELSE EXISTS (
      SELECT 1 FROM public.conversation_members cm
       WHERE cm.conversation_id = conv_id
         AND cm.user_id = check_user_id
    )
  END;
$$;

-- Safe RPC to start or reuse a 1:1 direct conversation honoring blocks & message policy
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(target_user_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  me uuid := auth.uid();
  existing_conv_id uuid;
  target_policy text;
  target_folder text;
BEGIN
  IF me IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF target_user_id IS NULL OR target_user_id = me THEN
    RAISE EXCEPTION 'Invalid recipient';
  END IF;
  IF public.is_blocked_between(me, target_user_id) THEN
    RAISE EXCEPTION 'Messaging unavailable for this user';
  END IF;

  SELECT cm1.conversation_id
    INTO existing_conv_id
    FROM public.conversation_members cm1
    JOIN public.conversation_members cm2
      ON cm2.conversation_id = cm1.conversation_id
     AND cm2.user_id = target_user_id
    JOIN public.conversations c
      ON c.id = cm1.conversation_id
     AND c.is_group = false
   WHERE cm1.user_id = me
   LIMIT 1;

  IF existing_conv_id IS NOT NULL THEN
    RETURN existing_conv_id;
  END IF;

  SELECT coalesce(us.messages_policy, 'following')
    INTO target_policy
    FROM public.user_settings us
   WHERE us.user_id = target_user_id;

  IF target_policy = 'following' AND NOT public.is_following(target_user_id, me) THEN
    target_folder := 'requests';
  ELSE
    target_folder := 'inbox';
  END IF;

  INSERT INTO public.conversations (is_group, created_by)
  VALUES (false, me)
  RETURNING id INTO existing_conv_id;

  INSERT INTO public.conversation_members (conversation_id, user_id, role, folder)
  VALUES
    (existing_conv_id, me, 'owner', 'inbox'),
    (existing_conv_id, target_user_id, 'member', target_folder);

  RETURN existing_conv_id;
END;
$$;
