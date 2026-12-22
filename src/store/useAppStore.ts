import { create } from 'zustand';
import {
  ActivityItem,
  Conversation,
  CustomList,
  DraftPost,
  FeedOrderId,
  FeedTab,
  InsightsData,
  Locale,
  MediaLightboxState,
  MessageItem,
  PinnedColumnKind,
  PostItem,
  ThemeMode,
  ToastMessage,
  TrendingTopic,
  UserProfile,
  UserRole,
} from '../types';
import { dedupePostsPreservingOrder, feedAdapter } from '../services/feedAdapter';
import { profileService } from '../services/profileService';
import { adminService } from '../services/adminService';
import { messagingService } from '../services/messagingService';
import { notificationsService } from '../services/notificationsService';
import { searchService } from '../services/searchService';
import { rememberAccount } from '../services/savedAccounts';
import { getSupabase, isSupabaseConfigured, syncRealtimeAuth } from '../services/supabaseClient';
import type { AuthUserSession } from '../services/authAdapter';
import type { UserSettingsRow } from '../types/database';

const THEME_STORAGE_KEY = 'threads_clone_theme';
const LOCALE_STORAGE_KEY = 'threads_clone_locale';
const DRAFTS_STORAGE_KEY = 'threads_clone_drafts';
const SETTINGS_STORAGE_KEY = 'threads_clone_settings';
const PINNED_COLUMNS_KEY = 'threads_clone_pinned_columns';
const RECENT_SEARCHES_KEY = 'threads_clone_recent_searches';
const FEED_ORDER_KEY = 'threads_clone_feed_order';
// Legacy keys kept ONLY to purge old shadow keys on startup/signout.
// Auth session persistence is managed strictly by Supabase Auth.
const LEGACY_AUTH_SESSION_STATE_KEY = 'threads_clone_auth_session_state';
const LEGACY_AUTH_ACCESS_TOKEN_KEY = 'threads_clone_auth_access_token';

const PAGE_SIZE = 20;

export type RealtimeConnectionState =
  | 'idle'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'error';

const REALTIME_RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000];
const MAX_REALTIME_RECONNECT_ATTEMPTS = REALTIME_RECONNECT_DELAYS_MS.length;

let activeRealtimeUnsubscribers: Array<() => void> = [];
let activeRealtimeUserId: string | null = null;
let realtimeReconnectTimer: number | null = null;
let realtimeReconnectAttempts = 0;
let realtimeNotifiedFailure = false;
let activeHydrationId = 0;
let activeHydrationUserId: string | null = null;
let activeHydrationPromise: Promise<{
  profileOk: boolean;
  profileErrorCode?: string;
  profileErrorMessage?: string;
}> | null = null;

function clearRealtimeReconnectTimer(): void {
  if (realtimeReconnectTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(realtimeReconnectTimer);
  }
  realtimeReconnectTimer = null;
}

function teardownRealtime(): void {
  clearRealtimeReconnectTimer();
  realtimeReconnectAttempts = 0;
  realtimeNotifiedFailure = false;
  for (const unsub of activeRealtimeUnsubscribers) {
    try {
      unsub();
    } catch (err) {
      console.warn('[useAppStore] realtime unsubscribe error:', err);
    }
  }
  activeRealtimeUnsubscribers = [];
  activeRealtimeUserId = null;
  notificationsService.unsubscribeAll();
  messagingService.unsubscribeAll();
}

function attachRealtimeSubscriptions(
  userId: string,
  accessToken: string | null | undefined,
  options: { force?: boolean } = {}
): void {
  const store = useAppStore.getState;
  if (!isSupabaseConfigured() || !userId || store().currentUserId !== userId) return;

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    clearRealtimeReconnectTimer();
    useAppStore.setState({ realtimeStatus: 'offline' });
    return;
  }

  // Keep healthy active channels alive instead of tearing them down (avoids WS 1006 churn)
  if (
    !options.force &&
    activeRealtimeUserId === userId &&
    notificationsService.isSubscribedFor(userId) &&
    messagingService.isSubscribedToConversationsListFor(userId)
  ) {
    syncRealtimeAuth(accessToken ?? store().authAccessToken);
    return;
  }

  clearRealtimeReconnectTimer();

  // Only tear down existing channels when switching user or performing an explicit reconnect
  if (activeRealtimeUserId && activeRealtimeUserId !== userId) {
    teardownRealtime();
  } else if (options.force) {
    for (const unsub of activeRealtimeUnsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors during controlled reconnect
      }
    }
    activeRealtimeUnsubscribers = [];
  }

  activeRealtimeUserId = userId;
  useAppStore.setState({
    realtimeStatus: realtimeReconnectAttempts > 0 ? 'reconnecting' : 'connecting',
  });

  const scheduleReconnect = (reason: string, err?: Error) => {
    if (store().currentUserId !== userId || activeRealtimeUserId !== userId) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      clearRealtimeReconnectTimer();
      useAppStore.setState({ realtimeStatus: 'offline' });
      return;
    }
    if (realtimeReconnectTimer !== null) return;

    if (realtimeReconnectAttempts >= MAX_REALTIME_RECONNECT_ATTEMPTS) {
      useAppStore.setState({ realtimeStatus: 'error' });
      if (!realtimeNotifiedFailure) {
        realtimeNotifiedFailure = true;
        console.warn(`[useAppStore] realtime failed after ${MAX_REALTIME_RECONNECT_ATTEMPTS} retries (${reason}):`, err);
        const isRu = store().locale === 'ru';
        store().pushToast(
          isRu
            ? 'Не удалось восстановить соединение в реальном времени.'
            : 'Could not restore live connection.'
        );
      }
      return;
    }

    const delay =
      REALTIME_RECONNECT_DELAYS_MS[realtimeReconnectAttempts] ??
      REALTIME_RECONNECT_DELAYS_MS[REALTIME_RECONNECT_DELAYS_MS.length - 1];
    realtimeReconnectAttempts += 1;
    useAppStore.setState({ realtimeStatus: 'reconnecting' });
    console.warn(`[useAppStore] realtime ${reason}; reconnecting in ${delay}ms (attempt ${realtimeReconnectAttempts}/${MAX_REALTIME_RECONNECT_ATTEMPTS})`);

    if (typeof window !== 'undefined') {
      realtimeReconnectTimer = window.setTimeout(async () => {
        realtimeReconnectTimer = null;
        if (store().currentUserId !== userId || activeRealtimeUserId !== userId) return;
        let freshToken = store().authAccessToken;
        const supabase = getSupabase();
        if (supabase) {
          try {
            const { data } = await supabase.auth.getSession();
            freshToken = data.session?.access_token ?? freshToken;
          } catch {
            // Fall back to existing session token
          }
        }
        attachRealtimeSubscriptions(userId, freshToken, { force: true });
      }, delay);
    }
  };

  const tokenToUse = accessToken ?? store().authAccessToken;

  const unsubNotif = notificationsService.subscribeToNotifications(
    userId,
    (item, actor) => {
      if (actor) store().upsertUsers([actor]);
      store().prependActivity(item);
    },
    (status, err) => {
      if (status === 'SUBSCRIBED') {
        clearRealtimeReconnectTimer();
        realtimeReconnectAttempts = 0;
        realtimeNotifiedFailure = false;
        useAppStore.setState({ realtimeStatus: 'connected' });
        return;
      }
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        scheduleReconnect(status, err);
      }
    },
    { accessToken: tokenToUse, force: Boolean(options.force) }
  );

  const unsubConvs = messagingService.subscribeToConversationsList(
    userId,
    () => {
      void messagingService.fetchConversations(userId).then((res) => {
        if (res.ok && res.data && store().currentUserId === userId) {
          store().upsertUsers(res.data.users);
          useAppStore.setState((state) => {
            const msgCache = new Map(state.conversations.map((c) => [c.id, c.messages]));
            return {
              conversations: res.data!.conversations.map((c) => ({
                ...c,
                messages: msgCache.get(c.id) ?? c.messages,
              })),
            };
          });
        }
      });
    },
    {
      accessToken: tokenToUse,
      force: Boolean(options.force),
      onStatus: (status, err) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          scheduleReconnect(`conv-members:${status}`, err);
        }
      },
    }
  );

  activeRealtimeUnsubscribers = [unsubNotif, unsubConvs];
}

function safeReadStorage(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or sandbox SecurityError
  }
}

export type AuthSessionState = 'loading' | 'active' | 'signed_out';

function getInitialAuthState(): AuthSessionState {
  if (typeof window === 'undefined') return 'loading';
  // When Supabase is configured, ALWAYS start in 'loading' until Supabase Auth
  // verifies/restores the persisted session — never assume signed_out prematurely.
  if (isSupabaseConfigured()) return 'loading';
  // Unconfigured preview shell without Supabase env vars
  return 'active';
}

function purgeLegacyTokenStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LEGACY_AUTH_ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(LEGACY_AUTH_SESSION_STATE_KEY);
  } catch (err) {
    console.warn('[useAppStore] purgeLegacyTokenStorage failed:', err);
  }
}

function clearAccountScopedStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SETTINGS_STORAGE_KEY);
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
}

function getInitialAccessToken(): string | null {
  purgeLegacyTokenStorage();
  return null;
}

const DEFAULT_FEED_ORDER: FeedOrderId[] = [
  'for_you',
  'following',
  'ghost_posts',
  'ai_threads',
  'tech_threads',
];

function sanitizeFeedOrder(stored: unknown): FeedOrderId[] {
  if (!Array.isArray(stored)) return DEFAULT_FEED_ORDER;
  const validSet = new Set<FeedOrderId>(DEFAULT_FEED_ORDER);
  const seen = new Set<FeedOrderId>();
  const cleaned: FeedOrderId[] = [];
  for (const item of stored) {
    if (typeof item === 'string' && validSet.has(item as FeedOrderId) && !seen.has(item as FeedOrderId)) {
      seen.add(item as FeedOrderId);
      cleaned.push(item as FeedOrderId);
    }
  }
  for (const fallback of DEFAULT_FEED_ORDER) {
    if (!seen.has(fallback)) cleaned.push(fallback);
  }
  return cleaned;
}

function readJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

function getInitialTheme(): ThemeMode {
  const stored = safeReadStorage(THEME_STORAGE_KEY);
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  return 'dark';
}

function getInitialLocale(): Locale {
  const stored = safeReadStorage(LOCALE_STORAGE_KEY);
  if (stored === 'ru' || stored === 'en') return stored;
  return 'ru';
}

export interface SettingsState {
  privateProfile: boolean;
  showInstagramBadge: boolean;
  showRecentViews: boolean;
  mentionsPolicy: 'all' | 'following' | 'nobody';
  tagsPolicy: 'all' | 'following' | 'nobody';
  onlineStatus: 'all' | 'followers' | 'mutuals' | 'nobody';
  messagesPolicy: 'following' | 'all';
  privateLikes: boolean;
  hiddenWordsEnabled: boolean;
  customHiddenWords: string[];
  hideUnwantedReplies: boolean;
  hideCounts: boolean;
  sensitiveMedia: 'standard' | 'less';
  recommendPolitical: boolean;
  pauseNotifications: boolean;
  notifyLikes: boolean;
  notifyReplies: boolean;
  notifyMentions: boolean;
  notifyFollows: boolean;
  notifyMessages: boolean;
  fediverseEnabled: boolean;
}

const DEFAULT_SETTINGS: SettingsState = {
  privateProfile: false,
  showInstagramBadge: true,
  showRecentViews: false,
  mentionsPolicy: 'all',
  tagsPolicy: 'all',
  onlineStatus: 'all',
  messagesPolicy: 'following',
  privateLikes: false,
  hiddenWordsEnabled: true,
  customHiddenWords: [],
  hideUnwantedReplies: true,
  hideCounts: false,
  sensitiveMedia: 'standard',
  recommendPolitical: false,
  pauseNotifications: false,
  notifyLikes: true,
  notifyReplies: true,
  notifyMentions: true,
  notifyFollows: true,
  notifyMessages: true,
  fediverseEnabled: false,
};

function mapSettingsKeyToDb(key: keyof SettingsState, value: SettingsState[keyof SettingsState]): Partial<UserSettingsRow> {
  const map: Record<keyof SettingsState, string> = {
    privateProfile: 'private_profile',
    showInstagramBadge: 'show_instagram_badge',
    showRecentViews: 'show_recent_views',
    mentionsPolicy: 'mentions_policy',
    tagsPolicy: 'tags_policy',
    onlineStatus: 'online_status',
    messagesPolicy: 'messages_policy',
    privateLikes: 'private_likes',
    hiddenWordsEnabled: 'hidden_words_enabled',
    customHiddenWords: 'custom_hidden_words',
    hideUnwantedReplies: 'hide_unwanted_replies',
    hideCounts: 'hide_counts',
    sensitiveMedia: 'sensitive_media',
    recommendPolitical: 'recommend_political',
    pauseNotifications: 'pause_notifications',
    notifyLikes: 'notify_likes',
    notifyReplies: 'notify_replies',
    notifyMentions: 'notify_mentions',
    notifyFollows: 'notify_follows',
    notifyMessages: 'notify_messages',
    fediverseEnabled: 'fediverse_enabled',
  };
  return { [map[key]]: value } as Partial<UserSettingsRow>;
}

function mapDbSettingsToLocal(row: UserSettingsRow): Partial<SettingsState> {
  return {
    privateProfile: Boolean(row.private_profile),
    showInstagramBadge: Boolean(row.show_instagram_badge),
    showRecentViews: Boolean(row.show_recent_views),
    mentionsPolicy: row.mentions_policy,
    tagsPolicy: row.tags_policy,
    onlineStatus: row.online_status,
    messagesPolicy: row.messages_policy,
    privateLikes: Boolean(row.private_likes),
    hiddenWordsEnabled: Boolean(row.hidden_words_enabled),
    customHiddenWords: Array.isArray(row.custom_hidden_words) ? row.custom_hidden_words : [],
    hideUnwantedReplies: Boolean(row.hide_unwanted_replies),
    hideCounts: Boolean(row.hide_counts),
    sensitiveMedia: row.sensitive_media,
    recommendPolitical: Boolean(row.recommend_political),
    pauseNotifications: Boolean(row.pause_notifications),
    notifyLikes: Boolean(row.notify_likes),
    notifyReplies: Boolean(row.notify_replies),
    notifyMentions: Boolean(row.notify_mentions),
    notifyFollows: Boolean(row.notify_follows),
    notifyMessages: Boolean(row.notify_messages),
    fediverseEnabled: Boolean(row.fediverse_enabled),
  };
}

function mergeUsers(existing: UserProfile[], incoming: UserProfile[]): UserProfile[] {
  if (incoming.length === 0) return existing;
  const map = new Map<string, UserProfile>();
  for (const u of existing) map.set(u.id, u);
  for (const u of incoming) {
    const prev = map.get(u.id);
    map.set(u.id, prev ? { ...prev, ...u } : u);
  }
  return Array.from(map.values());
}

export type FeedRefreshState = 'idle' | 'pulling' | 'armed' | 'refreshing';

interface LikeSyncTracker {
  confirmedLiked: boolean;
  confirmedCount: number;
  desiredLiked: boolean;
  inFlight: boolean;
}

const likeSyncRegistry = new Map<string, LikeSyncTracker>();

interface AppStore {
  // Backend & Auth State (No fake accounts or seeded data)
  isBackendConnected: boolean;
  authHydrated: boolean;
  authSessionState: AuthSessionState;
  isPasswordRecovery: boolean;
  authAccessToken: string | null;
  currentUserId: string | null;
  // Server-verified role flags (memory only — NEVER persisted to localStorage)
  userRole: UserRole;
  isSuperAdmin: boolean;
  isBanned: boolean;
  bannedReason: string | null;
  roleChecked: boolean;
  realtimeStatus: RealtimeConnectionState;
  users: UserProfile[];
  posts: PostItem[];
  activities: ActivityItem[];
  conversations: Conversation[];
  lists: CustomList[];
  trendingTopics: TrendingTopic[];
  insights: InsightsData | null;

  // Feed pagination & status
  hasMorePosts: boolean;
  isLoadingFeed: boolean;
  feedError: string | null;
  feedOffset: number;
  feedHydratedTab: string | null;

  // Shared Feed Refresh State (keeps MobileHeader wordmark synced with real HomePage refresh)
  feedRefreshState: FeedRefreshState;
  feedPullProgress: number;
  feedRefreshCycle: number;

  // Local User UI Preferences & Workspace State
  theme: ThemeMode;
  locale: Locale;
  activeFeed: FeedTab;
  feedOrder: FeedOrderId[];
  pinnedColumns: PinnedColumnKind[];
  recentSearches: string[];
  settings: SettingsState;
  drafts: DraftPost[];
  toasts: ToastMessage[];

  // Modals & Overlays
  isComposerOpen: boolean;
  composerReplyToPostId: string | null;
  composerReplyRootPostId: string | null;
  composerInitialTopic: string;
  composerOpenDrafts: boolean;
  isCreateFeedOpen: boolean;
  isFeedEditorOpen: boolean;
  isEditProfileOpen: boolean;
  isLogoutConfirmOpen: boolean;
  isAccountSwitcherOpen: boolean;
  isReportProblemOpen: boolean;
  isSplashVisible: boolean;
  isMobileFeedsDrawerOpen: boolean;
  lightbox: MediaLightboxState | null;

  // Entity Upsert Helpers
  upsertUsers: (users: UserProfile[]) => void;
  upsertPosts: (posts: PostItem[], options?: { prepend?: boolean }) => void;
  adjustPostRepliesCount: (postId: string, delta: number) => void;
  removePostLocal: (postId: string) => void;
  setActivities: (items: ActivityItem[]) => void;
  prependActivity: (item: ActivityItem) => void;
  setConversations: (items: Conversation[]) => void;
  upsertConversation: (conv: Conversation) => void;
  setConversationMessages: (conversationId: string, messages: MessageItem[]) => void;
  appendMessage: (conversationId: string, message: MessageItem) => void;
  setLists: (lists: CustomList[]) => void;
  setTrendingTopics: (topics: TrendingTopic[]) => void;
  setInsights: (insights: InsightsData | null) => void;
  setAuthHydrated: (hydrated: boolean) => void;
  setPasswordRecovery: (active: boolean) => void;
  markSignedOutUnauthenticated: () => void;

  // Preference Actions
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: Locale) => void;
  setActiveFeed: (feed: FeedTab) => void;
  setFeedOrder: (order: FeedOrderId[]) => void;
  pinColumn: (column: PinnedColumnKind) => void;
  unpinColumn: (column: PinnedColumnKind) => void;
  toggleTwoColumnLayout: () => void;
  setFeedPullState: (state: FeedRefreshState, progress: number) => void;
  loadFeed: (options?: { reset?: boolean; tab?: string }) => Promise<void>;
  loadMoreFeed: () => Promise<void>;
  triggerFeedRefresh: (options?: {
    task?: () => Promise<void>;
    errorMessage?: string;
    notifyWhenUnconfigured?: boolean;
  }) => Promise<void>;
  addRecentSearch: (query: string) => void;
  clearRecentSearches: () => void;
  updateSetting: <K extends keyof SettingsState>(key: K, value: SettingsState[K]) => void;
  addHiddenWord: (word: string) => void;
  removeHiddenWord: (word: string) => void;
  resetPreferences: () => void;

  // Session & Auth Lifecycle Actions
  enterSession: (options?: {
    accessToken?: string | null;
    userProfile?: UserProfile;
    connected?: boolean;
  }) => void;
  hydrateForSession: (
    session: AuthUserSession,
    options?: { force?: boolean }
  ) => Promise<{
    profileOk: boolean;
    profileErrorCode?: string;
    profileErrorMessage?: string;
  }>;
  signOutSession: () => void;
  refreshMyRole: () => Promise<void>;
  setRealtimeStatus: (status: RealtimeConnectionState) => void;
  reconnectRealtime: (options?: { resetBackoff?: boolean; accessToken?: string | null; force?: boolean }) => void;
  setSplashVisible: (visible: boolean) => void;
  setLogoutConfirmOpen: (open: boolean) => void;
  setAccountSwitcherOpen: (open: boolean) => void;
  setReportProblemOpen: (open: boolean) => void;

  // Drafts (real local persistence)
  saveDraft: (draft: Omit<DraftPost, 'id' | 'updatedAt'>) => void;
  deleteDraft: (id: string) => void;

  // Real Backend-Backed Social Actions (optimistic with rollback on error)
  toggleLike: (postId: string) => boolean;
  toggleRepost: (postId: string) => boolean;
  toggleSave: (postId: string) => boolean;
  votePoll: (postId: string, optionId: string) => boolean;
  toggleFollow: (userId: string) => boolean;
  updatePost: (postId: string, content: string, topic?: string | null) => Promise<boolean>;
  deletePost: (postId: string) => Promise<boolean>;
  markActivityRead: (id: string) => void;
  markAllActivitiesRead: () => void;

  // Modal & Lightbox Controls
  openComposer: (options?: {
    replyToPostId?: string | null;
    replyRootPostId?: string | null;
    topic?: string;
    openDrafts?: boolean;
  }) => void;
  closeComposer: () => void;
  setCreateFeedOpen: (open: boolean) => void;
  setFeedEditorOpen: (open: boolean) => void;
  setEditProfileOpen: (open: boolean) => void;
  setMobileFeedsDrawerOpen: (open: boolean) => void;
  openLightbox: (state: MediaLightboxState) => void;
  setLightboxIndex: (index: number) => void;
  closeLightbox: () => void;
  pushToast: (text: string) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppStore>((set, get) => ({
  isBackendConnected: false,
  authHydrated: !isSupabaseConfigured(),
  authSessionState: getInitialAuthState(),
  isPasswordRecovery: false,
  authAccessToken: getInitialAccessToken(),
  currentUserId: null,
  userRole: 'user',
  isSuperAdmin: false,
  isBanned: false,
  bannedReason: null,
  roleChecked: false,
  realtimeStatus: 'idle',
  users: [],
  posts: [],
  activities: [],
  conversations: [],
  lists: [],
  trendingTopics: [],
  insights: null,

  hasMorePosts: false,
  isLoadingFeed: false,
  feedError: null,
  feedOffset: 0,
  feedHydratedTab: null,

  feedRefreshState: 'idle',
  feedPullProgress: 0,
  feedRefreshCycle: 0,

  theme: getInitialTheme(),
  locale: getInitialLocale(),
  activeFeed: 'for_you',
  feedOrder: sanitizeFeedOrder(readJsonStorage<unknown>(FEED_ORDER_KEY, DEFAULT_FEED_ORDER)),
  pinnedColumns: readJsonStorage<PinnedColumnKind[]>(PINNED_COLUMNS_KEY, []),
  recentSearches: readJsonStorage<string[]>(RECENT_SEARCHES_KEY, []),
  settings: { ...DEFAULT_SETTINGS, ...readJsonStorage<Partial<SettingsState>>(SETTINGS_STORAGE_KEY, {}) },
  drafts: readJsonStorage<DraftPost[]>(DRAFTS_STORAGE_KEY, []),
  toasts: [],

  isComposerOpen: false,
  composerReplyToPostId: null,
  composerReplyRootPostId: null,
  composerInitialTopic: '',
  composerOpenDrafts: false,
  isCreateFeedOpen: false,
  isFeedEditorOpen: false,
  isEditProfileOpen: false,
  isLogoutConfirmOpen: false,
  isAccountSwitcherOpen: false,
  isReportProblemOpen: false,
  isSplashVisible: false,
  isMobileFeedsDrawerOpen: false,
  lightbox: null,

  upsertUsers: (incoming) =>
    set((state) => ({ users: mergeUsers(state.users, incoming) })),

  upsertPosts: (incoming, options) =>
    set((state) => {
      if (incoming.length === 0) return state;
      const merged = options?.prepend ? [...incoming, ...state.posts] : [...state.posts, ...incoming];
      return { posts: dedupePostsPreservingOrder(merged) };
    }),

  adjustPostRepliesCount: (postId, delta) =>
    set((state) => ({
      posts: state.posts.map((p) =>
        p.id === postId
          ? { ...p, repliesCount: Math.max(0, p.repliesCount + delta) }
          : p
      ),
    })),

  removePostLocal: (postId) =>
    set((state) => ({ posts: state.posts.filter((p) => p.id !== postId) })),

  setActivities: (activities) => set({ activities }),

  prependActivity: (item) =>
    set((state) => {
      if (state.activities.some((a) => a.id === item.id)) return state;
      return { activities: [item, ...state.activities] };
    }),

  setConversations: (conversations) => set({ conversations }),

  upsertConversation: (conv) =>
    set((state) => {
      const idx = state.conversations.findIndex((c) => c.id === conv.id);
      if (idx === -1) return { conversations: [conv, ...state.conversations] };
      const next = [...state.conversations];
      next[idx] = { ...next[idx], ...conv, messages: conv.messages.length ? conv.messages : next[idx].messages };
      return { conversations: next };
    }),

  setConversationMessages: (conversationId, messages) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId ? { ...c, messages } : c
      ),
    })),

  appendMessage: (conversationId, message) =>
    set((state) => ({
      conversations: state.conversations.map((c) => {
        if (c.id !== conversationId) return c;
        if (c.messages.some((m) => m.id === message.id)) return c;
        return {
          ...c,
          messages: [...c.messages, message],
          updatedAt: message.createdAt,
          lastMessagePreview: message.text || c.lastMessagePreview,
        };
      }),
    })),

  setLists: (lists) => set({ lists }),
  setTrendingTopics: (trendingTopics) => set({ trendingTopics }),
  setInsights: (insights) => set({ insights }),
  setAuthHydrated: (authHydrated) => set({ authHydrated }),
  setPasswordRecovery: (isPasswordRecovery) => set({ isPasswordRecovery }),
  markSignedOutUnauthenticated: () =>
    set((state) => ({
      authHydrated: true,
      authSessionState: state.currentUserId ? state.authSessionState : 'signed_out',
    })),

  setTheme: (theme) => {
    safeWriteStorage(THEME_STORAGE_KEY, theme);
    set({ theme });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void profileService.updateSettings(uid, { theme });
    }
  },

  setLocale: (locale) => {
    safeWriteStorage(LOCALE_STORAGE_KEY, locale);
    set({ locale });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void profileService.updateSettings(uid, { locale });
    }
  },

  setActiveFeed: (activeFeed) => set({ activeFeed }),

  setFeedOrder: (order) => {
    const clean = sanitizeFeedOrder(order);
    writeJsonStorage(FEED_ORDER_KEY, clean);
    set({ feedOrder: clean });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void profileService.updateSettings(uid, { feed_order: clean });
    }
  },

  pinColumn: (column) =>
    set((state) => {
      if (state.pinnedColumns.includes(column)) return state;
      const next = [...state.pinnedColumns, column].slice(0, 2);
      writeJsonStorage(PINNED_COLUMNS_KEY, next);
      return { pinnedColumns: next };
    }),

  unpinColumn: (column) =>
    set((state) => {
      const next = state.pinnedColumns.filter((c) => c !== column);
      writeJsonStorage(PINNED_COLUMNS_KEY, next);
      return { pinnedColumns: next };
    }),

  toggleTwoColumnLayout: () =>
    set((state) => {
      const next: PinnedColumnKind[] = state.pinnedColumns.length > 0 ? [] : ['activity'];
      writeJsonStorage(PINNED_COLUMNS_KEY, next);
      return { pinnedColumns: next };
    }),

  setFeedPullState: (feedRefreshState, feedPullProgress) =>
    set((state) => {
      const clamped = Math.max(0, Math.min(1, feedPullProgress));
      if (
        state.feedRefreshState === feedRefreshState &&
        Math.abs(state.feedPullProgress - clamped) < 0.01
      ) {
        return state;
      }
      return { feedRefreshState, feedPullProgress: clamped };
    }),

  loadFeed: async (options) => {
    if (!isSupabaseConfigured()) {
      set({ isLoadingFeed: false, feedError: null, hasMorePosts: false });
      return;
    }
    const reset = options?.reset ?? true;
    const tab = options?.tab ?? get().activeFeed;
    const offset = reset ? 0 : get().feedOffset;
    set({ isLoadingFeed: true, feedError: null });

    const res = await feedAdapter.fetchFeedPage({
      tab,
      limit: PAGE_SIZE,
      offset,
      currentUserId: get().currentUserId,
    });

    if (!res.ok) {
      set({
        isLoadingFeed: false,
        feedError: res.code === 'backend_not_configured' ? null : (res.message || 'Failed to load feed'),
      });
      return;
    }

    const incomingPosts = res.posts ?? [];
    const incomingUsers = res.users ?? [];
    set((state) => ({
      isLoadingFeed: false,
      isBackendConnected: true,
      feedError: null,
      feedHydratedTab: tab,
      users: mergeUsers(state.users, incomingUsers),
      posts: reset
        ? dedupePostsPreservingOrder(incomingPosts)
        : dedupePostsPreservingOrder([...state.posts, ...incomingPosts]),
      hasMorePosts: Boolean(res.hasMore),
      feedOffset: offset + incomingPosts.length,
    }));
  },

  loadMoreFeed: async () => {
    if (get().isLoadingFeed || !get().hasMorePosts) return;
    await get().loadFeed({ reset: false, tab: get().activeFeed });
  },

  triggerFeedRefresh: async (options) => {
    if (get().feedRefreshState === 'refreshing') return;
    set((state) => ({
      feedRefreshState: 'refreshing',
      feedPullProgress: 1,
      feedRefreshCycle: state.feedRefreshCycle + 1,
    }));

    const MIN_TRACE_MS = 1480;
    const startedAt = Date.now();
    let errorToToast: string | null = null;

    try {
      if (options?.task) {
        await options.task();
      } else {
        const result = await feedAdapter.fetchFeedPage({
          tab: get().activeFeed,
          limit: PAGE_SIZE,
          offset: 0,
          currentUserId: get().currentUserId,
        });
        if (result.ok && result.posts) {
          set((state) => ({
            posts: dedupePostsPreservingOrder(result.posts!),
            users: mergeUsers(state.users, result.users ?? []),
            hasMorePosts: Boolean(result.hasMore),
            feedOffset: result.posts!.length,
            isBackendConnected: true,
            feedError: null,
          }));
        } else if (result.code === 'backend_not_configured') {
          if (options?.notifyWhenUnconfigured && options.errorMessage) {
            errorToToast = options.errorMessage;
          }
        } else if (options?.errorMessage || result.message) {
          errorToToast = result.message || options?.errorMessage || null;
        }
      }
    } catch {
      if (options?.errorMessage) {
        errorToToast = options.errorMessage;
      }
    } finally {
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, MIN_TRACE_MS - elapsed);
      if (remaining > 0) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, remaining);
        });
      }
      set({ feedRefreshState: 'idle', feedPullProgress: 0 });
      if (errorToToast) {
        get().pushToast(errorToToast);
      }
    }
  },

  enterSession: (options) => {
    purgeLegacyTokenStorage();
    set((state) => ({
      authHydrated: true,
      authSessionState: 'active',
      authAccessToken: options?.accessToken ?? state.authAccessToken,
      isBackendConnected: options?.connected ?? state.isBackendConnected,
      currentUserId: options?.userProfile?.id ?? state.currentUserId,
      users: options?.userProfile ? mergeUsers(state.users, [options.userProfile]) : state.users,
    }));
  },

  hydrateForSession: async (session, options) => {
    // Deduplicate concurrent hydration calls for the same user (e.g. getSession + INITIAL_SESSION
    // or signInWithPassword + SIGNED_IN) so we never abort in-flight hydration or double-fetch.
    if (
      !options?.force &&
      activeHydrationPromise &&
      activeHydrationUserId === session.id
    ) {
      if (session.accessToken && get().authAccessToken !== session.accessToken) {
        syncRealtimeAuth(session.accessToken);
        set({ authAccessToken: session.accessToken });
      }
      return activeHydrationPromise;
    }

    const hydrationId = ++activeHydrationId;
    activeHydrationUserId = session.id;

    const run = async (): Promise<{
      profileOk: boolean;
      profileErrorCode?: string;
      profileErrorMessage?: string;
    }> => {
      const prevUserId = get().currentUserId;
      const isAccountSwitch = Boolean(
        (prevUserId && prevUserId !== session.id) ||
          (activeRealtimeUserId && activeRealtimeUserId !== session.id)
      );

      // On account switch, immediately tear down ALL previous Realtime channels
      // AND clear ALL previous user-scoped state so zero data or admin flags leak.
      if (isAccountSwitch) {
        teardownRealtime();
        clearAccountScopedStorage();
        set({
          userRole: 'user',
          isSuperAdmin: false,
          isBanned: false,
          bannedReason: null,
          roleChecked: false,
          realtimeStatus: 'idle',
          users: [],
          posts: [],
          activities: [],
          conversations: [],
          lists: [],
          trendingTopics: [],
          insights: null,
          hasMorePosts: false,
          isLoadingFeed: false,
          feedError: null,
          feedOffset: 0,
          activeFeed: 'for_you',
          recentSearches: [],
          settings: { ...DEFAULT_SETTINGS },
          isComposerOpen: false,
          composerReplyToPostId: null,
          composerReplyRootPostId: null,
          composerInitialTopic: '',
          isCreateFeedOpen: false,
          isFeedEditorOpen: false,
          isEditProfileOpen: false,
          isLogoutConfirmOpen: false,
          isMobileFeedsDrawerOpen: false,
          lightbox: null,
        });
      }

      syncRealtimeAuth(session.accessToken);

      // Persist ONLY non-sensitive display metadata for multi-account switcher UI
      if (session.email) {
        rememberAccount({
          id: session.id,
          email: session.email,
          username: session.username,
          displayName: session.displayName,
          avatarImage: session.avatarUrl,
        });
      }

      // Immediately establish authenticated session identity and mark authHydrated = true
      // so refreshing any protected route (/profile, /post/:id, /admin, /) stays on that route immediately.
      const existingProfile = get().users.find((u) => u.id === session.id);
      get().enterSession({
        accessToken: session.accessToken,
        connected: true,
        userProfile: existingProfile ?? {
          id: session.id,
          username: session.username,
          displayName: session.displayName,
          bio: '',
          avatarImage: session.avatarUrl,
          followersCount: 0,
          followingCount: 0,
          isFollowing: false,
          topics: [],
          joinedDate: '',
        },
      });

      const initialFeedTab = isAccountSwitch ? 'for_you' : get().activeFeed;
      if (isAccountSwitch || get().posts.length === 0) {
        set({ isLoadingFeed: true, feedError: null, feedHydratedTab: null });
      }

      try {
        // Hydrate real profile, role, settings, feed, notifications, conversations, lists, trending, recent searches
        // Use Promise.allSettled so a single failing/slow secondary query NEVER aborts session restoration.
        const settled = await Promise.allSettled([
          profileService.fetchProfileById(session.id, session.id),
          adminService.fetchMyRoleInfo(),
          profileService.fetchSettings(session.id),
          feedAdapter.fetchFeedPage({
            tab: initialFeedTab,
            limit: PAGE_SIZE,
            offset: 0,
            currentUserId: session.id,
          }),
          notificationsService.fetchNotifications(session.id, 40),
          messagingService.fetchConversations(session.id),
          feedAdapter.fetchLists(session.id),
          searchService.fetchTrendingTopics(15),
          searchService.fetchRecentSearches(session.id, 10),
        ]);

        const unwrap = <T extends { ok: boolean }>(
          res: PromiseSettledResult<T>,
          label: string
        ): T => {
          if (res.status === 'fulfilled') return res.value;
          console.warn(`[useAppStore.hydrateForSession] ${label} rejected:`, res.reason);
          return { ok: false } as T;
        };

        const initialProfileRes = unwrap(settled[0], 'fetchProfileById');
        const roleRes = unwrap(settled[1], 'fetchMyRoleInfo');
        const settingsRes = unwrap(settled[2], 'fetchSettings');
        const feedRes = unwrap(settled[3], 'fetchFeedPage');
        const notifRes = unwrap(settled[4], 'fetchNotifications');
        const convRes = unwrap(settled[5], 'fetchConversations');
        const listsRes = unwrap(settled[6], 'fetchLists');
        const trendingRes = unwrap(settled[7], 'fetchTrendingTopics');
        const recentRes = unwrap(settled[8], 'fetchRecentSearches');

        // Abort immediately if a newer hydration, account switch, or sign-out occurred
        if (hydrationId !== activeHydrationId || get().currentUserId !== session.id) {
          return {
            profileOk: false,
          };
        }

        // If Auth succeeded but the public.profiles row is missing (e.g. account created before trigger),
        // safely invoke owner-only ensure_own_profile() RPC to repair ONLY auth.uid()'s row.
        let profileRes = initialProfileRes;
        if (!profileRes.ok && profileRes.code === 'not_found') {
          try {
            const ensured = await profileService.ensureOwnProfile();
            if (hydrationId !== activeHydrationId || get().currentUserId !== session.id) {
              return { profileOk: false };
            }
            if (ensured.ok && ensured.data) {
              profileRes = ensured;
            }
          } catch (ensureErr) {
            console.warn('[useAppStore.hydrateForSession] ensureOwnProfile failed:', ensureErr);
          }
        }

        // Refresh non-sensitive saved account metadata with actual profile info
        if (profileRes.ok && profileRes.data && session.email) {
          rememberAccount({
            id: session.id,
            email: session.email,
            username: profileRes.data.username || session.username,
            displayName: profileRes.data.displayName || session.displayName,
            avatarImage: profileRes.data.avatarImage ?? session.avatarUrl,
            verified: Boolean(profileRes.data.verified),
          });
        }

        set((state) => {
          if (hydrationId !== activeHydrationId || state.currentUserId !== session.id) {
            return state;
          }

          let nextUsers = state.users;
          if (profileRes.ok && profileRes.data) nextUsers = mergeUsers(nextUsers, [profileRes.data]);
          if (feedRes.ok && feedRes.users) nextUsers = mergeUsers(nextUsers, feedRes.users);
          if (notifRes.ok && notifRes.data?.users) nextUsers = mergeUsers(nextUsers, notifRes.data.users);
          if (convRes.ok && convRes.data?.users) nextUsers = mergeUsers(nextUsers, convRes.data.users);

          let nextSettings = state.settings;
          let nextTheme = state.theme;
          let nextLocale = state.locale;
          let nextFeedOrder = state.feedOrder;
          if (settingsRes.ok && settingsRes.data) {
            nextSettings = { ...DEFAULT_SETTINGS, ...mapDbSettingsToLocal(settingsRes.data) };
            writeJsonStorage(SETTINGS_STORAGE_KEY, nextSettings);
            if (settingsRes.data.theme) nextTheme = settingsRes.data.theme;
            if (settingsRes.data.locale) nextLocale = settingsRes.data.locale;
            if (Array.isArray(settingsRes.data.feed_order) && settingsRes.data.feed_order.length > 0) {
              nextFeedOrder = sanitizeFeedOrder(settingsRes.data.feed_order);
            }
          }

          return {
            authHydrated: true,
            isBackendConnected: true,
            userRole: roleRes.ok && roleRes.data ? roleRes.data.role : state.userRole,
            isSuperAdmin: roleRes.ok && roleRes.data ? Boolean(roleRes.data.is_super_admin) : state.isSuperAdmin,
            isBanned: roleRes.ok && roleRes.data ? Boolean(roleRes.data.is_banned) : state.isBanned,
            bannedReason:
              roleRes.ok && roleRes.data
                ? roleRes.data.banned_reason || null
                : state.bannedReason,
            roleChecked: roleRes.ok ? true : state.roleChecked,
            users: nextUsers,
            posts: feedRes.ok && feedRes.posts ? dedupePostsPreservingOrder(feedRes.posts) : state.posts,
            hasMorePosts: feedRes.ok ? Boolean(feedRes.hasMore) : state.hasMorePosts,
            feedOffset: feedRes.ok && feedRes.posts ? feedRes.posts.length : state.feedOffset,
            isLoadingFeed: false,
            feedHydratedTab: feedRes.ok ? initialFeedTab : state.feedHydratedTab,
            feedError:
              !feedRes.ok && state.posts.length === 0
                ? 'message' in feedRes && typeof feedRes.message === 'string'
                  ? feedRes.message
                  : null
                : null,
            activities: notifRes.ok && notifRes.data ? notifRes.data.items : state.activities,
            conversations: convRes.ok && convRes.data ? convRes.data.conversations : state.conversations,
            lists: listsRes.ok && listsRes.data ? listsRes.data : state.lists,
            trendingTopics: trendingRes.ok && trendingRes.data ? trendingRes.data : state.trendingTopics,
            recentSearches:
              recentRes.ok && recentRes.data
                ? recentRes.data
                : isAccountSwitch
                  ? []
                  : state.recentSearches,
            settings: nextSettings,
            theme: nextTheme,
            locale: nextLocale,
            feedOrder: nextFeedOrder,
          };
        });

        // Guard against overlapping hydrateForSession calls
        if (hydrationId !== activeHydrationId || get().currentUserId !== session.id) {
          return {
            profileOk: Boolean(profileRes.ok && profileRes.data),
            profileErrorCode: profileRes.ok ? undefined : profileRes.code,
            profileErrorMessage: profileRes.ok ? undefined : profileRes.message,
          };
        }

        // Ensure exactly one controlled Realtime subscription set per active session
        attachRealtimeSubscriptions(session.id, session.accessToken, { force: isAccountSwitch });

        return {
          profileOk: Boolean(profileRes.ok && profileRes.data),
          profileErrorCode: profileRes.ok ? undefined : profileRes.code,
          profileErrorMessage: profileRes.ok ? undefined : profileRes.message,
        };
      } catch (err) {
        console.error('[useAppStore.hydrateForSession] unexpected error:', err);
        set({ authHydrated: true, isLoadingFeed: false });
        return {
          profileOk: false,
          profileErrorMessage: err instanceof Error ? err.message : 'Hydration failed',
        };
      } finally {
        if (hydrationId === activeHydrationId) {
          activeHydrationPromise = null;
          activeHydrationUserId = null;
        }
      }
    };

    activeHydrationPromise = run();
    return activeHydrationPromise;
  },

  signOutSession: () => {
    activeHydrationId += 1;
    activeHydrationPromise = null;
    activeHydrationUserId = null;
    likeSyncRegistry.clear();
    teardownRealtime();
    purgeLegacyTokenStorage();
    clearAccountScopedStorage();
    set({
      authHydrated: true,
      authSessionState: 'signed_out',
      isPasswordRecovery: false,
      authAccessToken: null,
      currentUserId: null,
      userRole: 'user',
      isSuperAdmin: false,
      isBanned: false,
      bannedReason: null,
      roleChecked: false,
      realtimeStatus: 'idle',
      isBackendConnected: false,
      users: [],
      posts: [],
      activities: [],
      conversations: [],
      lists: [],
      trendingTopics: [],
      insights: null,
      hasMorePosts: false,
      isLoadingFeed: false,
      feedError: null,
      feedOffset: 0,
      feedHydratedTab: null,
      activeFeed: 'for_you',
      recentSearches: [],
      settings: { ...DEFAULT_SETTINGS },
      isLogoutConfirmOpen: false,
      isAccountSwitcherOpen: false,
      isComposerOpen: false,
      composerReplyToPostId: null,
      composerReplyRootPostId: null,
      composerInitialTopic: '',
      isCreateFeedOpen: false,
      isFeedEditorOpen: false,
      isEditProfileOpen: false,
      isMobileFeedsDrawerOpen: false,
      lightbox: null,
    });
  },

  setRealtimeStatus: (realtimeStatus) => {
    if (realtimeStatus === 'offline') {
      clearRealtimeReconnectTimer();
    }
    set({ realtimeStatus });
  },

  reconnectRealtime: (options) => {
    const uid = get().currentUserId;
    if (!uid || !isSupabaseConfigured()) return;
    if (options?.resetBackoff) {
      realtimeReconnectAttempts = 0;
      realtimeNotifiedFailure = false;
    }
    attachRealtimeSubscriptions(uid, options?.accessToken ?? get().authAccessToken, {
      force: options?.force ?? true,
    });
  },

  refreshMyRole: async () => {
    if (!isSupabaseConfigured() || !get().currentUserId) {
      set({
        userRole: 'user',
        isSuperAdmin: false,
        isBanned: false,
        bannedReason: null,
        roleChecked: true,
      });
      return;
    }
    const uid = get().currentUserId;
    const roleRes = await adminService.fetchMyRoleInfo();
    if (get().currentUserId !== uid) return;
    set({
      userRole: roleRes.ok && roleRes.data ? roleRes.data.role : 'user',
      isSuperAdmin: Boolean(roleRes.ok && roleRes.data?.is_super_admin),
      isBanned: Boolean(roleRes.ok && roleRes.data?.is_banned),
      bannedReason: roleRes.ok && roleRes.data?.banned_reason ? roleRes.data.banned_reason : null,
      roleChecked: true,
    });
  },

  setSplashVisible: (isSplashVisible) => set({ isSplashVisible }),
  setLogoutConfirmOpen: (isLogoutConfirmOpen) => set({ isLogoutConfirmOpen }),
  setAccountSwitcherOpen: (isAccountSwitcherOpen) => set({ isAccountSwitcherOpen }),
  setReportProblemOpen: (isReportProblemOpen) => set({ isReportProblemOpen }),

  addRecentSearch: (query) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    set((state) => {
      const next = [trimmed, ...state.recentSearches.filter((q) => q !== trimmed)].slice(0, 6);
      writeJsonStorage(RECENT_SEARCHES_KEY, next);
      return { recentSearches: next };
    });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void searchService.saveRecentSearch(uid, trimmed);
    }
  },

  clearRecentSearches: () => {
    writeJsonStorage(RECENT_SEARCHES_KEY, []);
    set({ recentSearches: [] });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void searchService.clearRecentSearches(uid);
    }
  },

  updateSetting: (key, value) => {
    const prev = get().settings[key];
    set((state) => {
      const next = { ...state.settings, [key]: value };
      writeJsonStorage(SETTINGS_STORAGE_KEY, next);
      return { settings: next };
    });
    const uid = get().currentUserId;
    if (uid && isSupabaseConfigured()) {
      void profileService.updateSettings(uid, mapSettingsKeyToDb(key, value)).then((res) => {
        if (!res.ok) {
          set((state) => {
            const reverted = { ...state.settings, [key]: prev };
            writeJsonStorage(SETTINGS_STORAGE_KEY, reverted);
            return { settings: reverted };
          });
          get().pushToast(res.message || 'Не удалось сохранить настройку');
        }
      });
    }
  },

  addHiddenWord: (word) => {
    const cleaned = word.trim().toLowerCase();
    if (!cleaned) return;
    if (get().settings.customHiddenWords.includes(cleaned)) return;
    const nextWords = [...get().settings.customHiddenWords, cleaned];
    get().updateSetting('customHiddenWords', nextWords);
  },

  removeHiddenWord: (word) => {
    const nextWords = get().settings.customHiddenWords.filter((w) => w !== word);
    get().updateSetting('customHiddenWords', nextWords);
  },

  resetPreferences: () => {
    writeJsonStorage(SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS);
    set({ settings: DEFAULT_SETTINGS });
  },

  saveDraft: (draft) =>
    set((state) => {
      const next: DraftPost[] = [
        {
          ...draft,
          id: `draft_${Date.now()}`,
          updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
        ...state.drafts,
      ];
      writeJsonStorage(DRAFTS_STORAGE_KEY, next);
      return { drafts: next };
    }),

  deleteDraft: (id) =>
    set((state) => {
      const next = state.drafts.filter((d) => d.id !== id);
      writeJsonStorage(DRAFTS_STORAGE_KEY, next);
      return { drafts: next };
    }),

  toggleLike: (postId) => {
    const { isBackendConnected, currentUserId, posts } = get();
    if (!isBackendConnected || !currentUserId) return false;
    const target = posts.find((p) => p.id === postId);
    if (!target) return false;

    const nextLiked = !target.isLiked;
    const nextCount = Math.max(0, target.likesCount + (nextLiked ? 1 : -1));

    // Optimistic UI update for immediate tactile feedback
    set((state) => ({
      posts: state.posts.map((post) =>
        post.id === postId
          ? { ...post, isLiked: nextLiked, likesCount: nextCount }
          : post
      ),
    }));

    const existing = likeSyncRegistry.get(postId);
    if (existing) {
      // Request already in flight: record final desired state without firing a duplicate request
      existing.desiredLiked = nextLiked;
      return true;
    }

    const tracker: LikeSyncTracker = {
      confirmedLiked: target.isLiked,
      confirmedCount: target.likesCount,
      desiredLiked: nextLiked,
      inFlight: true,
    };
    likeSyncRegistry.set(postId, tracker);

    const flush = async () => {
      try {
        while (true) {
          const sentLiked = tracker.desiredLiked;
          const res = await feedAdapter.toggleLikeRemote(currentUserId, postId, sentLiked);

          if (!res.ok) {
            likeSyncRegistry.delete(postId);
            set((state) => ({
              posts: state.posts.map((post) =>
                post.id === postId
                  ? {
                      ...post,
                      isLiked: tracker.confirmedLiked,
                      likesCount: tracker.confirmedCount,
                    }
                  : post
              ),
            }));
            get().pushToast(res.message || 'Не удалось обновить лайк');
            return;
          }

          tracker.confirmedLiked = sentLiked;
          if (typeof res.data?.likesCount === 'number') {
            tracker.confirmedCount = res.data.likesCount;
          } else {
            tracker.confirmedCount = Math.max(
              0,
              tracker.confirmedCount + (sentLiked ? 1 : -1)
            );
          }

          // If the user clicked again while the previous request was in flight,
          // send ONE follow-up request to converge to the latest desired state.
          if (tracker.desiredLiked !== sentLiked) {
            continue;
          }

          // Converged: synchronize authoritative backend count
          likeSyncRegistry.delete(postId);
          if (typeof res.data?.likesCount === 'number') {
            const authoritativeCount = res.data.likesCount;
            set((state) => ({
              posts: state.posts.map((post) =>
                post.id === postId
                  ? { ...post, isLiked: sentLiked, likesCount: authoritativeCount }
                  : post
              ),
            }));
          }
          return;
        }
      } catch (err) {
        console.warn('[store] toggleLike sync failed:', err);
        likeSyncRegistry.delete(postId);
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? {
                  ...post,
                  isLiked: tracker.confirmedLiked,
                  likesCount: tracker.confirmedCount,
                }
              : post
          ),
        }));
        get().pushToast('Не удалось обновить лайк');
      }
    };

    void flush();
    return true;
  },

  toggleRepost: (postId) => {
    const { isBackendConnected, currentUserId, posts } = get();
    if (!isBackendConnected || !currentUserId) return false;
    const target = posts.find((p) => p.id === postId);
    if (!target) return false;
    const nextReposted = !target.isReposted;

    set((state) => ({
      posts: state.posts.map((post) =>
        post.id === postId
          ? {
              ...post,
              isReposted: nextReposted,
              repostsCount: Math.max(0, post.repostsCount + (nextReposted ? 1 : -1)),
            }
          : post
      ),
    }));

    void feedAdapter.toggleRepostRemote(currentUserId, postId, nextReposted).then((res) => {
      if (!res.ok) {
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId
              ? { ...post, isReposted: target.isReposted, repostsCount: target.repostsCount }
              : post
          ),
        }));
        get().pushToast(res.message || 'Не удалось выполнить репост');
      }
    });
    return true;
  },

  toggleSave: (postId) => {
    const { isBackendConnected, currentUserId, posts } = get();
    if (!isBackendConnected || !currentUserId) return false;
    const target = posts.find((p) => p.id === postId);
    if (!target) return false;
    const nextSaved = !target.isSaved;

    set((state) => ({
      posts: state.posts.map((post) => (post.id === postId ? { ...post, isSaved: nextSaved } : post)),
    }));

    void feedAdapter.toggleBookmarkRemote(currentUserId, postId, nextSaved).then((res) => {
      if (!res.ok) {
        set((state) => ({
          posts: state.posts.map((post) =>
            post.id === postId ? { ...post, isSaved: target.isSaved } : post
          ),
        }));
        get().pushToast(res.message || 'Не удалось сохранить публикацию');
      }
    });
    return true;
  },

  votePoll: (postId, optionId) => {
    const { isBackendConnected, currentUserId, posts } = get();
    if (!isBackendConnected || !currentUserId) return false;
    const target = posts.find((p) => p.id === postId);
    if (!target?.poll?.id || target.poll.votedOptionId === optionId) return false;
    const prevPoll = target.poll;

    set((state) => ({
      posts: state.posts.map((post) => {
        if (post.id !== postId || !post.poll) return post;
        const prevVote = post.poll.votedOptionId;
        return {
          ...post,
          poll: {
            ...post.poll,
            votedOptionId: optionId,
            options: post.poll.options.map((opt) => {
              if (opt.id === optionId) return { ...opt, votes: opt.votes + 1 };
              if (opt.id === prevVote) return { ...opt, votes: Math.max(0, opt.votes - 1) };
              return opt;
            }),
          },
        };
      }),
    }));

    void feedAdapter.votePollRemote(currentUserId, prevPoll.id!, optionId).then((res) => {
      if (!res.ok) {
        set((state) => ({
          posts: state.posts.map((post) => (post.id === postId ? { ...post, poll: prevPoll } : post)),
        }));
        get().pushToast(res.message || 'Не удалось проголосовать');
      }
    });
    return true;
  },

  toggleFollow: (userId) => {
    const { isBackendConnected, currentUserId, users } = get();
    if (!isBackendConnected || !currentUserId || currentUserId === userId) return false;
    const target = users.find((u) => u.id === userId);
    if (!target) return false;
    const nextFollow = !target.isFollowing;

    set((state) => ({
      users: state.users.map((user) =>
        user.id === userId
          ? {
              ...user,
              isFollowing: nextFollow,
              followersCount: Math.max(0, user.followersCount + (nextFollow ? 1 : -1)),
            }
          : user
      ),
    }));

    void profileService.toggleFollowRemote(currentUserId, userId, nextFollow).then((res) => {
      if (!res.ok) {
        set((state) => ({
          users: state.users.map((user) =>
            user.id === userId
              ? { ...user, isFollowing: target.isFollowing, followersCount: target.followersCount }
              : user
          ),
        }));
        get().pushToast(res.message || 'Не удалось обновить подписку');
      }
    });
    return true;
  },

  updatePost: async (postId, content, topic) => {
    if (!get().isBackendConnected || !get().currentUserId) return false;
    const res = await feedAdapter.updatePostContent(postId, content, topic);
    if (!res.ok || !res.data) {
      get().pushToast(res.message || 'Не удалось изменить публикацию');
      return false;
    }
    set((state) => ({
      posts: state.posts.map((p) =>
        p.id === postId
          ? { ...p, content: res.data!.content, topic: res.data!.topic, editedAt: res.data!.editedAt }
          : p
      ),
    }));
    return true;
  },

  deletePost: async (postId) => {
    if (!get().isBackendConnected || !get().currentUserId) return false;
    const target = get().posts.find((p) => p.id === postId);
    const res = await feedAdapter.deletePost(postId);
    if (!res.ok) {
      get().pushToast(res.message || 'Не удалось удалить публикацию');
      return false;
    }
    set((state) => ({
      posts: state.posts
        .filter((p) => p.id !== postId)
        .map((p) =>
          target?.parentPostId && p.id === target.parentPostId
            ? { ...p, repliesCount: Math.max(0, p.repliesCount - 1) }
            : p
        ),
    }));
    return true;
  },

  markActivityRead: (id) => {
    set((state) => ({
      activities: state.activities.map((a) => (a.id === id ? { ...a, isRead: true } : a)),
    }));
    if (get().currentUserId && isSupabaseConfigured()) {
      void notificationsService.markRead(id);
    }
  },

  markAllActivitiesRead: () => {
    const uid = get().currentUserId;
    set((state) => ({
      activities: state.activities.map((a) => ({ ...a, isRead: true })),
    }));
    if (uid && isSupabaseConfigured()) {
      void notificationsService.markAllRead(uid);
    }
  },

  openComposer: (options) =>
    set({
      isComposerOpen: true,
      composerReplyToPostId: options?.replyToPostId ?? null,
      composerReplyRootPostId: options?.replyRootPostId ?? null,
      composerInitialTopic: options?.topic ?? '',
      composerOpenDrafts: Boolean(options?.openDrafts),
    }),

  closeComposer: () =>
    set({
      isComposerOpen: false,
      composerReplyToPostId: null,
      composerReplyRootPostId: null,
      composerInitialTopic: '',
      composerOpenDrafts: false,
    }),

  setCreateFeedOpen: (isCreateFeedOpen) => set({ isCreateFeedOpen }),
  setFeedEditorOpen: (isFeedEditorOpen) => set({ isFeedEditorOpen }),
  setEditProfileOpen: (isEditProfileOpen) => set({ isEditProfileOpen }),
  setMobileFeedsDrawerOpen: (isMobileFeedsDrawerOpen) => set({ isMobileFeedsDrawerOpen }),
  openLightbox: (lightbox) => set({ lightbox }),
  setLightboxIndex: (index) =>
    set((state) => (state.lightbox ? { lightbox: { ...state.lightbox, index } } : state)),
  closeLightbox: () => set({ lightbox: null }),

  pushToast: (text) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-2), { id, text }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 2800);
  },

  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));
