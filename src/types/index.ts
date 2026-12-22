export type ThemeMode = 'light' | 'dark' | 'system';
export type Locale = 'ru' | 'en';

export type FeedTab = 'for_you' | 'following' | 'liked' | string;

export type ProfileTab = 'threads' | 'replies' | 'media' | 'reposts';

export type ActivityFilter = 'all' | 'follows' | 'replies' | 'mentions' | 'reposts' | 'likes';

export type SearchFilter = 'top' | 'recent' | 'profiles' | 'topics';

export type PinnedColumnKind = 'search' | 'activity' | 'profile' | 'insights' | 'saved' | 'following' | 'liked';

export type SettingsSection =
  | 'account'
  | 'privacy'
  | 'content'
  | 'account_status'
  | 'notifications'
  | 'appearance_language'
  | 'more_settings'
  | 'help';

export type PrivacySubView =
  | null
  | 'private_profile'
  | 'mentions_tags'
  | 'online_status'
  | 'messages_policy'
  | 'restricted_profiles'
  | 'blocked_profiles'
  | 'hidden_likes';

export type ContentSubView =
  | null
  | 'hidden_profiles'
  | 'hidden_words'
  | 'hide_unwanted_replies'
  | 'hide_counts'
  | 'sensitive_content'
  | 'political_content';

export type UserRole = 'user' | 'moderator' | 'super_admin' | 'anon';

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  link?: string;
  verified?: boolean;
  isPrivate?: boolean;
  avatarBg?: string;
  avatarAccent?: string;
  avatarInitials?: string;
  avatarImage?: string;
  avatarPath?: string;
  followersCount: number;
  followingCount: number;
  postsCount?: number;
  isFollowing: boolean;
  topics: string[];
  joinedDate: string;
  onboardingCompleted?: boolean;
  onboardingCompletedAt?: string;
}

export interface PostMediaItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  alt: string;
  aspectRatio?: 'square' | 'landscape' | 'portrait';
  storagePath?: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
  durationSec?: number;
}

export interface PollOption {
  id: string;
  text: string;
  votes: number;
}

export interface PostPoll {
  id?: string;
  options: PollOption[];
  votedOptionId?: string;
  endsIn: string;
}

export interface PostItem {
  id: string;
  authorId: string;
  topic?: string;
  content: string;
  createdAt: string;
  timestampMs: number;
  editedAt?: string;
  likesCount: number;
  repliesCount: number;
  repostsCount: number;
  sharesCount: number;
  isLiked: boolean;
  isReposted: boolean;
  isSaved: boolean;
  media?: PostMediaItem[];
  poll?: PostPoll;
  parentPostId?: string;
  rootPostId?: string;
  replyToUsername?: string;
  replyPolicy?: 'anyone' | 'following' | 'mentioned';
  audience?: 'anyone' | 'friends';
  feedCategories: string[];
}

export interface ActivityItem {
  id: string;
  type: Exclude<ActivityFilter, 'all'>;
  actorId: string;
  targetPostId?: string;
  snippet?: string;
  createdAt: string;
  isRead: boolean;
}

export interface MessageAttachmentItem {
  id: string;
  storagePath: string;
  mediaType: 'image' | 'video' | 'audio' | 'file';
  url: string;
  mimeType?: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
}

export interface MessageItem {
  id: string;
  senderId: string;
  text: string;
  createdAt: string;
  attachments?: MessageAttachmentItem[];
}

export interface Conversation {
  id: string;
  participantId: string;
  participantIds?: string[];
  folder: 'inbox' | 'requests';
  unreadCount: number;
  updatedAt: string;
  lastMessagePreview?: string;
  isGroup?: boolean;
  title?: string;
  messages: MessageItem[];
}

export interface CustomList {
  id: string;
  name: string;
  description: string;
  isPublic: boolean;
  memberIds: string[];
  pinned: boolean;
  updatedAt: string;
}

export interface TrendingTopic {
  id: string;
  tag: string;
  postsCount: number;
}

export interface InsightsData {
  period: '7d' | '30d' | '90d';
  views: number;
  viewers: number;
  netFollowers: number;
  interactions: number;
  followersPct: number;
  dates: [string, string];
  series: {
    views: number[];
    viewers: number[];
    followers: number[];
    interactions: number[];
  };
  weekdayActivity: { dayRu: string; dayEn: string; pct: number }[];
}

export type ComposerSubView = 'main' | 'music' | 'location' | 'text_attachment' | 'gif';

export type FeedOrderId = 'for_you' | 'following' | 'ghost_posts' | 'ai_threads' | 'tech_threads';

export interface TextAttachment {
  title: string;
  body: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  duration: string;
  explicit?: boolean;
  previewUrl?: string;
}

export interface LocationItem {
  id: string;
  name: string;
  subtitle?: string;
}

export interface GifItem {
  id: string;
  url: string;
  title: string;
}

export interface ComposerPollDraft {
  options: string[];
  durationHours: 1 | 12 | 24 | 72 | 168;
}

export interface DraftPost {
  id: string;
  topic: string;
  posts: string[];
  replyPolicy: 'anyone' | 'following' | 'mentioned';
  textAttachment?: TextAttachment | null;
  poll?: ComposerPollDraft | null;
  music?: MusicTrack | null;
  location?: LocationItem | null;
  updatedAt: string;
}

export interface MediaLightboxState {
  items: PostMediaItem[];
  index: number;
  videoKey?: string;
  initialMuted?: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
}
