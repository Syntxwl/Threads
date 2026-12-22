/**
 * Strict TypeScript definitions mirroring Supabase PostgreSQL schema
 * (supabase/migrations/001_core_schema.sql through 014_realtime.sql).
 * Zero mock values — generated strictly from SQL definitions.
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type MentionsTagsPolicy = 'all' | 'following' | 'nobody';
export type OnlineStatusPolicy = 'all' | 'followers' | 'mutuals' | 'nobody';
export type MessagesPolicy = 'following' | 'all';
export type SensitiveMediaPolicy = 'standard' | 'less';
export type ThemePreference = 'light' | 'dark' | 'system';
export type LocalePreference = 'ru' | 'en';
export type PostAudience = 'anyone' | 'friends';
export type ReplyPolicy = 'anyone' | 'following' | 'mentioned';
export type PostVisibility = 'public' | 'followers' | 'private';
export type MediaKind = 'image' | 'video';
export type MediaAspectRatio = 'square' | 'landscape' | 'portrait';
export type FollowStatus = 'accepted' | 'pending';
export type ConversationRole = 'owner' | 'admin' | 'member';
export type ConversationFolder = 'inbox' | 'requests' | 'archived';
export type NotificationType = 'follows' | 'replies' | 'mentions' | 'reposts' | 'likes' | 'messages';
export type ReportTargetType = 'post' | 'user' | 'message' | 'app_problem';
export type ReportStatus = 'open' | 'reviewing' | 'resolved' | 'dismissed';
export type ShareChannel = 'copy_link' | 'direct' | 'external';
export type MessageAttachmentKind = 'image' | 'video' | 'audio' | 'file';
export type UserRoleType = 'user' | 'moderator' | 'super_admin';

export type ProfileRow = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  website_url: string | null;
  is_verified: boolean;
  is_private: boolean;
  avatar_bucket: string;
  avatar_path: string | null;
  avatar_url: string | null;
  avatar_bg: string | null;
  avatar_accent: string | null;
  avatar_initials: string | null;
  topics: string[];
  followers_count: number;
  following_count: number;
  posts_count: number;
  onboarding_completed?: boolean;
  onboarding_completed_at?: string | null;
  joined_at: string;
  created_at: string;
  updated_at: string;
};

export type UserRoleRow = {
  user_id: string;
  role: UserRoleType;
  is_banned: boolean;
  banned_reason: string | null;
  banned_at: string | null;
  granted_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AdminAuditLogRow = {
  id: string;
  admin_id: string | null;
  action: string;
  target_type: 'user' | 'post' | 'report' | 'system';
  target_id: string | null;
  details: Json;
  created_at: string;
};

export type AdminAuditLogWithActorRow = AdminAuditLogRow & {
  admin_username: string;
};

export type AdminUserDetails = {
  id: string;
  email: string;
  username: string;
  display_name: string;
  bio: string;
  website_url: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  is_private: boolean;
  is_banned: boolean;
  banned_reason: string | null;
  banned_at: string | null;
  role: UserRoleType;
  is_protected: boolean;
  onboarding_completed: boolean;
  posts_count: number;
  replies_count: number;
  followers_count: number;
  following_count: number;
  open_reports_count: number;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  created_at: string;
};

export type MyRoleInfo = {
  role: UserRoleType | 'anon';
  is_super_admin: boolean;
  is_banned: boolean;
  banned_reason?: string | null;
};

export type AdminDashboardStats = {
  totalUsers: number;
  totalPosts: number;
  totalReplies: number;
  activeUsers7d: number;
  openReports: number;
  signupsByDay: Array<{ day: string; count: number }>;
};

export type AdminUserListItem = {
  id: string;
  email: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  is_verified: boolean;
  is_banned: boolean;
  role: UserRoleType;
  posts_count: number;
  followers_count: number;
  onboarding_completed: boolean;
  email_confirmed_at: string | null;
  last_sign_in_at: string | null;
  created_at: string;
};

export type AdminReportListItem = {
  id: string;
  reporter_id: string | null;
  reporter_username: string;
  target_type: ReportTargetType;
  target_id: string | null;
  reason: string;
  details: string;
  status: ReportStatus;
  created_at: string;
};

export type AdminSystemHealth = {
  databaseOk: boolean;
  totalTables: number;
  rlsEnabledTables: number;
  storageBuckets: Array<{ id: string; public: boolean; sizeLimit: number | null }>;
  realtimeTables: string[];
};

export type PublicProfileRow = {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  website_url: string | null;
  is_verified: boolean;
  is_private: boolean;
  avatar_url: string | null;
  avatar_bg: string | null;
  avatar_accent: string | null;
  avatar_initials: string | null;
  topics: string[];
  followers_count: number;
  following_count: number;
  posts_count: number;
  joined_at: string;
};

export type UserSettingsRow = {
  user_id: string;
  private_profile: boolean;
  show_instagram_badge: boolean;
  show_recent_views: boolean;
  mentions_policy: MentionsTagsPolicy;
  tags_policy: MentionsTagsPolicy;
  online_status: OnlineStatusPolicy;
  messages_policy: MessagesPolicy;
  private_likes: boolean;
  hidden_words_enabled: boolean;
  custom_hidden_words: string[];
  hide_unwanted_replies: boolean;
  hide_counts: boolean;
  sensitive_media: SensitiveMediaPolicy;
  recommend_political: boolean;
  pause_notifications: boolean;
  notify_likes: boolean;
  notify_replies: boolean;
  notify_mentions: boolean;
  notify_follows: boolean;
  notify_messages: boolean;
  fediverse_enabled: boolean;
  theme: ThemePreference;
  locale: LocalePreference;
  feed_order: string[];
  created_at: string;
  updated_at: string;
};

export type PostRow = {
  id: string;
  author_id: string;
  parent_post_id: string | null;
  root_post_id: string | null;
  reply_to_username: string | null;
  content: string;
  topic: string | null;
  community: string | null;
  feed_categories: string[];
  audience: PostAudience;
  reply_policy: ReplyPolicy;
  visibility: PostVisibility;
  is_pinned: boolean;
  is_ghost: boolean;
  expires_at: string | null;
  text_attachment: Json | null;
  music_attachment: Json | null;
  location_attachment: Json | null;
  likes_count: number;
  replies_count: number;
  reposts_count: number;
  shares_count: number;
  edited_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PostMediaRow = {
  id: string;
  post_id: string;
  type: MediaKind;
  storage_bucket: string;
  storage_path: string | null;
  url: string;
  alt: string;
  aspect_ratio: MediaAspectRatio;
  mime_type: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  duration_sec: number | null;
  sort_order: number;
  created_at: string;
};

export type DraftRow = {
  id: string;
  user_id: string;
  topic: string;
  posts_json: Json;
  reply_policy: ReplyPolicy;
  text_attachment: Json | null;
  poll_draft: Json | null;
  music_attachment: Json | null;
  location_attachment: Json | null;
  created_at: string;
  updated_at: string;
};

export type PollRow = {
  id: string;
  post_id: string;
  duration_hours: 1 | 12 | 24 | 72 | 168;
  ends_at: string;
  created_at: string;
};

export type PollOptionRow = {
  id: string;
  poll_id: string;
  label: string;
  votes_count: number;
  sort_order: number;
};

export type PollVoteRow = {
  poll_id: string;
  option_id: string;
  user_id: string;
  created_at: string;
};

export type CustomListRow = {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  is_public: boolean;
  pinned: boolean;
  created_at: string;
  updated_at: string;
};

export type CustomListMemberRow = {
  list_id: string;
  member_id: string;
  added_at: string;
};

export type TrendingTopicRow = {
  id: string;
  tag: string;
  posts_count: number;
  updated_at: string;
};

export type PostReactionRow = {
  user_id: string;
  post_id: string;
  created_at: string;
};

export type SavedCollectionRow = {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

export type SavedCollectionItemRow = {
  collection_id: string;
  post_id: string;
  added_at: string;
};

export type PostShareRow = {
  id: string;
  post_id: string;
  user_id: string | null;
  channel: ShareChannel;
  created_at: string;
};

export type FollowRow = {
  follower_id: string;
  following_id: string;
  status: FollowStatus;
  created_at: string;
};

export type BlockedUserRow = {
  blocker_id: string;
  blocked_id: string;
  created_at: string;
};

export type RestrictedUserRow = {
  user_id: string;
  restricted_id: string;
  created_at: string;
};

export type HiddenProfileRow = {
  user_id: string;
  hidden_id: string;
  created_at: string;
};

export type ConversationRow = {
  id: string;
  is_group: boolean;
  title: string | null;
  created_by: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  created_at: string;
  updated_at: string;
};

export type ConversationMemberRow = {
  conversation_id: string;
  user_id: string;
  role: ConversationRole;
  folder: ConversationFolder;
  unread_count: number;
  muted: boolean;
  last_read_at: string | null;
  joined_at: string;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  shared_post_id: string | null;
  reply_to_message_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type MessageAttachmentRow = {
  id: string;
  message_id: string;
  storage_bucket: string;
  storage_path: string;
  media_type: MessageAttachmentKind;
  mime_type: string | null;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  created_at: string;
};

export type MessageReactionRow = {
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type NotificationRow = {
  id: string;
  recipient_id: string;
  actor_id: string;
  type: NotificationType;
  target_post_id: string | null;
  snippet: string | null;
  is_read: boolean;
  created_at: string;
};

export type ReportRow = {
  id: string;
  reporter_id: string | null;
  target_type: ReportTargetType;
  target_id: string | null;
  reason: string;
  details: string;
  status: ReportStatus;
  created_at: string;
  updated_at: string;
};

export type HashtagRow = {
  id: string;
  tag: string;
  posts_count: number;
  created_at: string;
};

export type RecentSearchRow = {
  id: string;
  user_id: string;
  query: string;
  created_at: string;
};

export type UserInsightsResult = {
  window: string;
  postsCount: number;
  repliesCount: number;
  likesReceived: number;
  repostsReceived: number;
  sharesReceived: number;
  followersCount: number;
  followingCount: number;
};

type TableDef<
  Row extends Record<string, unknown>,
  Insert extends Record<string, unknown> = Partial<Row>,
  Update extends Record<string, unknown> = Partial<Row>,
> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: '12';
  };
  public: {
    Tables: {
      profiles: TableDef<ProfileRow, Partial<ProfileRow> & Pick<ProfileRow, 'id' | 'username'>>;
      user_settings: TableDef<UserSettingsRow, Partial<UserSettingsRow> & Pick<UserSettingsRow, 'user_id'>>;
      posts: TableDef<PostRow, Partial<PostRow> & Pick<PostRow, 'author_id' | 'content'>>;
      post_media: TableDef<PostMediaRow, Partial<PostMediaRow> & Pick<PostMediaRow, 'post_id' | 'type' | 'url'>>;
      drafts: TableDef<DraftRow, Partial<DraftRow> & Pick<DraftRow, 'user_id'>>;
      polls: TableDef<PollRow, Partial<PollRow> & Pick<PollRow, 'post_id' | 'ends_at'>>;
      poll_options: TableDef<PollOptionRow, Partial<PollOptionRow> & Pick<PollOptionRow, 'poll_id' | 'label'>>;
      poll_votes: TableDef<PollVoteRow, Pick<PollVoteRow, 'poll_id' | 'option_id' | 'user_id'> & Partial<Pick<PollVoteRow, 'created_at'>>>;
      custom_lists: TableDef<CustomListRow, Partial<CustomListRow> & Pick<CustomListRow, 'owner_id' | 'name'>>;
      custom_list_members: TableDef<CustomListMemberRow, Pick<CustomListMemberRow, 'list_id' | 'member_id'>>;
      trending_topics: TableDef<TrendingTopicRow>;
      post_likes: TableDef<PostReactionRow, Pick<PostReactionRow, 'user_id' | 'post_id'>>;
      post_reposts: TableDef<PostReactionRow, Pick<PostReactionRow, 'user_id' | 'post_id'>>;
      post_bookmarks: TableDef<PostReactionRow, Pick<PostReactionRow, 'user_id' | 'post_id'>>;
      saved_collections: TableDef<SavedCollectionRow, Partial<SavedCollectionRow> & Pick<SavedCollectionRow, 'user_id' | 'name'>>;
      saved_collection_items: TableDef<SavedCollectionItemRow, Pick<SavedCollectionItemRow, 'collection_id' | 'post_id'>>;
      post_shares: TableDef<PostShareRow, Partial<PostShareRow> & Pick<PostShareRow, 'post_id'>>;
      follows: TableDef<FollowRow, Partial<FollowRow> & Pick<FollowRow, 'follower_id' | 'following_id'>>;
      blocked_users: TableDef<BlockedUserRow, Pick<BlockedUserRow, 'blocker_id' | 'blocked_id'>>;
      restricted_users: TableDef<RestrictedUserRow, Pick<RestrictedUserRow, 'user_id' | 'restricted_id'>>;
      hidden_profiles: TableDef<HiddenProfileRow, Pick<HiddenProfileRow, 'user_id' | 'hidden_id'>>;
      conversations: TableDef<ConversationRow>;
      conversation_members: TableDef<ConversationMemberRow, Partial<ConversationMemberRow> & Pick<ConversationMemberRow, 'conversation_id' | 'user_id'>>;
      messages: TableDef<MessageRow, Partial<MessageRow> & Pick<MessageRow, 'conversation_id' | 'sender_id' | 'body'>>;
      message_attachments: TableDef<MessageAttachmentRow, Partial<MessageAttachmentRow> & Pick<MessageAttachmentRow, 'message_id' | 'storage_path' | 'media_type'>>;
      message_reactions: TableDef<MessageReactionRow, Pick<MessageReactionRow, 'message_id' | 'user_id' | 'emoji'>>;
      notifications: TableDef<NotificationRow>;
      reports: TableDef<ReportRow, Partial<ReportRow> & Pick<ReportRow, 'target_type' | 'reason'>>;
      hashtags: TableDef<HashtagRow>;
      post_hashtags: TableDef<{ post_id: string; hashtag_id: string }>;
      post_mentions: TableDef<{ post_id: string; mentioned_user_id: string }>;
      recent_searches: TableDef<RecentSearchRow, Partial<RecentSearchRow> & Pick<RecentSearchRow, 'user_id' | 'query'>>;
      user_roles: TableDef<UserRoleRow>;
      admin_audit_logs: TableDef<AdminAuditLogRow>;
    };
    Views: {
      public_profiles: {
        Row: PublicProfileRow;
        Relationships: [];
      };
    };
    Functions: {
      check_username_available: {
        Args: { candidate: string };
        Returns: boolean;
      };
      ensure_own_profile: {
        Args: Record<string, never>;
        Returns: ProfileRow;
      };
      get_or_create_direct_conversation: {
        Args: { target_user_id: string };
        Returns: string;
      };
      mark_conversation_read: {
        Args: { conv_id: string };
        Returns: undefined;
      };
      get_user_insights: {
        Args: { window_key?: string };
        Returns: UserInsightsResult;
      };
      get_suggested_profiles: {
        Args: { lim?: number };
        Returns: PublicProfileRow[];
      };
      search_profiles: {
        Args: { q: string; lim?: number; off_n?: number };
        Returns: PublicProfileRow[];
      };
      search_posts: {
        Args: { q: string; sort_mode?: string; lim?: number; off_n?: number };
        Returns: PostRow[];
      };
      complete_profile_onboarding: {
        Args: {
          p_username: string;
          p_display_name?: string | null;
          p_bio?: string | null;
          p_website_url?: string | null;
        };
        Returns: ProfileRow;
      };
      get_my_role_info: {
        Args: Record<string, never>;
        Returns: MyRoleInfo;
      };
      admin_get_dashboard_stats: {
        Args: Record<string, never>;
        Returns: AdminDashboardStats;
      };
      admin_list_users: {
        Args: { search_q?: string; lim?: number; off_n?: number };
        Returns: AdminUserListItem[];
      };
      admin_set_user_ban: {
        Args: { target_user_id: string; banned: boolean; reason?: string | null };
        Returns: undefined;
      };
      admin_set_user_verified: {
        Args: { target_user_id: string; verified: boolean };
        Returns: undefined;
      };
      admin_delete_post: {
        Args: { target_post_id: string; reason?: string | null };
        Returns: undefined;
      };
      admin_list_reports: {
        Args: { status_filter?: string | null; lim?: number };
        Returns: AdminReportListItem[];
      };
      admin_update_report_status: {
        Args: { target_report_id: string; new_status: ReportStatus; note?: string | null };
        Returns: undefined;
      };
      admin_get_audit_logs: {
        Args: { lim?: number };
        Returns: AdminAuditLogRow[];
      };
      admin_get_audit_logs_filtered: {
        Args: { action_filter?: string | null; lim?: number; off_n?: number };
        Returns: AdminAuditLogWithActorRow[];
      };
      admin_set_user_role: {
        Args: { target_user_id: string; new_role: UserRoleType; reason?: string | null };
        Returns: undefined;
      };
      admin_get_user_details: {
        Args: { target_user_id: string };
        Returns: AdminUserDetails;
      };
      admin_get_system_health: {
        Args: Record<string, never>;
        Returns: AdminSystemHealth;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
