import type { CustomList, PostItem, PostMediaItem, PostPoll, UserProfile } from '../types';
import type {
  CustomListRow,
  PollOptionRow,
  PollRow,
  PostMediaRow,
  PostRow,
} from '../types/database';
import {
  formatSupabaseError,
  getSupabase,
  getSupabaseConfig,
  supabaseRestRequest,
  type SupabaseRequestErrorCode,
} from './supabaseClient';
import { mapProfileRowToUser } from './profileService';
import { storageService } from './storageService';

export interface FeedFetchResult {
  ok: boolean;
  posts?: PostItem[];
  users?: UserProfile[];
  hasMore?: boolean;
  code?: 'backend_not_configured' | 'network_error' | 'request_failed';
  message?: string;
}

export interface ThreadFetchResult {
  ok: boolean;
  post?: PostItem | null;
  replies?: PostItem[];
  users?: UserProfile[];
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export interface RemoteMutationResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export interface CreatePostPayload {
  authorId: string;
  content: string;
  topic?: string;
  community?: string;
  feedCategories?: string[];
  parentPostId?: string;
  replyToUsername?: string;
  audience?: 'anyone' | 'friends';
  replyPolicy?: 'anyone' | 'following' | 'mentioned';
  visibility?: 'public' | 'followers' | 'private';
  isGhost?: boolean;
  expiresAt?: string;
}

export interface ThreadSegmentInput {
  content: string;
  files?: File[];
  gifUrl?: string;
  poll?: {
    options: string[];
    durationHours: 1 | 12 | 24 | 72 | 168;
  } | null;
}

export function isFeedBackendConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

/**
 * Deduplicates posts strictly by id while preserving server-returned ordering.
 */
export function dedupePostsPreservingOrder(posts: PostItem[]): PostItem[] {
  const seen = new Set<string>();
  const result: PostItem[] = [];
  for (const post of posts) {
    if (!post?.id || seen.has(post.id)) continue;
    seen.add(post.id);
    result.push(post);
  }
  return result;
}

/**
 * Maps publication/feed error codes to clear localized messages without
 * exposing raw SQL or PostgreSQL internals (raw details stay in console logs).
 */
export function getLocalizedPostErrorMessage(
  code: string | undefined,
  locale: 'ru' | 'en',
  context: 'publish' | 'reply' | 'load' = 'publish'
): string {
  const isRu = locale === 'ru';
  switch (code) {
    case 'unauthorized':
    case 'backend_not_configured':
      return isRu
        ? 'Необходимо войти в аккаунт для выполнения этого действия.'
        : 'Please sign in to perform this action.';
    case 'forbidden':
      return isRu
        ? 'Нет доступа к публикации. Проверьте права доступа в базе данных или войдите заново.'
        : 'You do not have permission to publish. Check database permissions or sign in again.';
    case 'network_error':
      return isRu
        ? 'Временная ошибка подключения. Проверьте интернет и попробуйте снова.'
        : 'Temporary connection error. Check your internet connection and try again.';
    case 'payload_too_large':
      return isRu
        ? 'Размер файла превышает допустимый лимит.'
        : 'The selected file exceeds the size limit.';
    case 'validation_error':
      return isRu
        ? 'Проверьте текст и вложения публикации.'
        : 'Please check your post content and attachments.';
    case 'rate_limited':
      return isRu
        ? 'Слишком много запросов. Попробуйте чуть позже.'
        : 'Too many requests. Please try again shortly.';
    default:
      if (context === 'reply') {
        return isRu ? 'Не удалось отправить ответ.' : 'Failed to post reply.';
      }
      if (context === 'load') {
        return isRu ? 'Не удалось загрузить публикацию.' : 'Failed to load post.';
      }
      return isRu ? 'Не удалось опубликовать запись.' : 'Failed to publish post.';
  }
}

function formatPollEndsIn(endsAtIso: string): string {
  const ms = Date.parse(endsAtIso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 60) return `${Math.max(1, totalMinutes)}m`;
  const hours = Math.floor(totalMinutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

function mapMediaRow(row: PostMediaRow): PostMediaItem {
  return {
    id: row.id,
    type: row.type,
    url: row.url,
    alt: row.alt || '',
    aspectRatio: row.aspect_ratio || 'square',
    storagePath: row.storage_path || undefined,
    mimeType: row.mime_type || undefined,
    sizeBytes: row.size_bytes ?? undefined,
    width: row.width ?? undefined,
    height: row.height ?? undefined,
    durationSec: row.duration_sec ?? undefined,
  };
}

export function normalizePostRecord(raw: unknown): PostItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = typeof r.id === 'string' && r.id.trim() ? r.id : null;
  const authorId =
    typeof r.authorId === 'string'
      ? r.authorId
      : typeof r.author_id === 'string'
        ? r.author_id
        : null;
  if (!id || !authorId) return null;

  const content = typeof r.content === 'string' ? r.content : '';
  const createdAt =
    typeof r.createdAt === 'string'
      ? r.createdAt
      : typeof r.created_at === 'string'
        ? r.created_at
        : '';

  const rawTs = r.timestampMs ?? r.timestamp_ms;
  const parsedCreatedMs = createdAt ? Date.parse(createdAt) : NaN;
  const timestampMs =
    typeof rawTs === 'number' && Number.isFinite(rawTs)
      ? rawTs
      : Number.isFinite(parsedCreatedMs)
        ? parsedCreatedMs
        : Date.now();

  return {
    id,
    authorId,
    content,
    createdAt,
    timestampMs,
    editedAt:
      typeof r.edited_at === 'string'
        ? r.edited_at
        : typeof r.editedAt === 'string'
          ? r.editedAt
          : undefined,
    topic: typeof r.topic === 'string' && r.topic ? r.topic : undefined,
    feedCategories: Array.isArray(r.feedCategories)
      ? (r.feedCategories as string[])
      : Array.isArray(r.feed_categories)
        ? (r.feed_categories as string[])
        : ['for_you'],
    likesCount: Number(r.likesCount ?? r.likes_count ?? 0) || 0,
    repliesCount: Number(r.repliesCount ?? r.replies_count ?? 0) || 0,
    repostsCount: Number(r.repostsCount ?? r.reposts_count ?? 0) || 0,
    sharesCount: Number(r.sharesCount ?? r.shares_count ?? 0) || 0,
    isLiked: Boolean(r.isLiked ?? r.is_liked),
    isReposted: Boolean(r.isReposted ?? r.is_reposted),
    isSaved: Boolean(r.isSaved ?? r.is_saved),
    parentPostId:
      typeof r.parentPostId === 'string'
        ? r.parentPostId
        : typeof r.parent_post_id === 'string'
          ? r.parent_post_id
          : undefined,
    rootPostId:
      typeof r.rootPostId === 'string'
        ? r.rootPostId
        : typeof r.root_post_id === 'string'
          ? r.root_post_id
          : undefined,
    replyToUsername:
      typeof r.replyToUsername === 'string'
        ? r.replyToUsername
        : typeof r.reply_to_username === 'string'
          ? r.reply_to_username
          : undefined,
    replyPolicy:
      r.reply_policy === 'following' || r.reply_policy === 'mentioned'
        ? r.reply_policy
        : 'anyone',
    audience: r.audience === 'friends' ? 'friends' : 'anyone',
    media: Array.isArray(r.media) ? (r.media as PostItem['media']) : undefined,
  };
}

/**
 * Hydrates raw PostRow[] with authors (public_profiles), post_media, polls + options,
 * and current user's like/repost/bookmark/follow/poll_vote states.
 */
export async function hydratePostRows(
  rows: PostRow[],
  currentUserId?: string | null
): Promise<{ posts: PostItem[]; users: UserProfile[] }> {
  const supabase = getSupabase();
  if (!supabase || rows.length === 0) {
    return { posts: [], users: [] };
  }

  const postIds = Array.from(new Set(rows.map((r) => r.id)));
  const authorIds = Array.from(new Set(rows.map((r) => r.author_id)));

  const [profilesRes, mediaRes, pollsRes, likesRes, repostsRes, bookmarksRes, followsRes] =
    await Promise.all([
      supabase.from('public_profiles').select('*').in('id', authorIds),
      supabase
        .from('post_media')
        .select('*')
        .in('post_id', postIds)
        .order('sort_order', { ascending: true }),
      supabase.from('polls').select('*').in('post_id', postIds),
      currentUserId
        ? supabase
            .from('post_likes')
            .select('post_id')
            .eq('user_id', currentUserId)
            .in('post_id', postIds)
        : Promise.resolve({ data: [] as { post_id: string }[] }),
      currentUserId
        ? supabase
            .from('post_reposts')
            .select('post_id')
            .eq('user_id', currentUserId)
            .in('post_id', postIds)
        : Promise.resolve({ data: [] as { post_id: string }[] }),
      currentUserId
        ? supabase
            .from('post_bookmarks')
            .select('post_id')
            .eq('user_id', currentUserId)
            .in('post_id', postIds)
        : Promise.resolve({ data: [] as { post_id: string }[] }),
      currentUserId
        ? supabase
            .from('follows')
            .select('following_id')
            .eq('follower_id', currentUserId)
            .in('following_id', authorIds)
        : Promise.resolve({ data: [] as { following_id: string }[], error: null }),
    ]);

  const subQueryErrors: Array<[string, unknown]> = [
    ['public_profiles', profilesRes.error],
    ['post_media', mediaRes.error],
    ['polls', pollsRes.error],
    ['post_likes', 'error' in likesRes ? likesRes.error : null],
    ['post_reposts', 'error' in repostsRes ? repostsRes.error : null],
    ['post_bookmarks', 'error' in bookmarksRes ? bookmarksRes.error : null],
    ['follows', 'error' in followsRes ? followsRes.error : null],
  ];
  for (const [table, err] of subQueryErrors) {
    if (err) {
      console.warn(`[feed] Failed to hydrate ${table}:`, err);
    }
  }

  const followingSet = new Set((followsRes.data ?? []).map((f) => f.following_id));
  const users = (profilesRes.data ?? []).map((p) => mapProfileRowToUser(p, followingSet.has(p.id)));

  const mediaByPost = new Map<string, PostMediaItem[]>();
  for (const m of (mediaRes.data ?? []) as PostMediaRow[]) {
    const list = mediaByPost.get(m.post_id) ?? [];
    list.push(mapMediaRow(m));
    mediaByPost.set(m.post_id, list);
  }

  const polls = (pollsRes.data ?? []) as PollRow[];
  const pollByPost = new Map<string, PollRow>();
  for (const p of polls) pollByPost.set(p.post_id, p);

  const pollOptionsByPoll = new Map<string, PollOptionRow[]>();
  const votedOptionByPoll = new Map<string, string>();
  if (polls.length > 0) {
    const pollIds = polls.map((p) => p.id);
    const [optRes, voteRes] = await Promise.all([
      supabase
        .from('poll_options')
        .select('*')
        .in('poll_id', pollIds)
        .order('sort_order', { ascending: true }),
      currentUserId
        ? supabase
            .from('poll_votes')
            .select('poll_id,option_id')
            .eq('user_id', currentUserId)
            .in('poll_id', pollIds)
        : Promise.resolve({ data: [] as { poll_id: string; option_id: string }[] }),
    ]);

    for (const opt of (optRes.data ?? []) as PollOptionRow[]) {
      const list = pollOptionsByPoll.get(opt.poll_id) ?? [];
      list.push(opt);
      pollOptionsByPoll.set(opt.poll_id, list);
    }
    for (const v of voteRes.data ?? []) {
      votedOptionByPoll.set(v.poll_id, v.option_id);
    }
  }

  const likedSet = new Set((likesRes.data ?? []).map((r) => r.post_id));
  const repostedSet = new Set((repostsRes.data ?? []).map((r) => r.post_id));
  const savedSet = new Set((bookmarksRes.data ?? []).map((r) => r.post_id));

  const hydratedPosts: PostItem[] = rows.map((row) => {
    const pollRow = pollByPost.get(row.id);
    let poll: PostPoll | undefined;
    if (pollRow) {
      const opts = pollOptionsByPoll.get(pollRow.id) ?? [];
      poll = {
        id: pollRow.id,
        endsIn: formatPollEndsIn(pollRow.ends_at),
        votedOptionId: votedOptionByPoll.get(pollRow.id),
        options: opts.map((o) => ({
          id: o.id,
          text: o.label,
          votes: Number(o.votes_count ?? 0) || 0,
        })),
      };
    }

    const media = mediaByPost.get(row.id);
    const base = normalizePostRecord(row)!;
    return {
      ...base,
      isLiked: likedSet.has(row.id),
      isReposted: repostedSet.has(row.id),
      isSaved: savedSet.has(row.id),
      media: media && media.length > 0 ? media : undefined,
      poll,
    };
  });

  return { posts: dedupePostsPreservingOrder(hydratedPosts), users };
}

export const feedAdapter = {
  isConfigured: isFeedBackendConfigured,

  async fetchFeedPage(params: {
    tab?: string;
    limit?: number;
    offset?: number;
    currentUserId?: string | null;
    authorId?: string;
    onlyMedia?: boolean;
    onlyReplies?: boolean;
    onlySaved?: boolean;
    onlyRepostedBy?: string;
  }): Promise<FeedFetchResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const limit = params.limit ?? 20;
    const offset = params.offset ?? 0;

    try {
      // Saved posts tab
      if (params.onlySaved) {
        if (!params.currentUserId) return { ok: true, posts: [], users: [], hasMore: false };
        const { data: savedRows, error: savedErr } = await supabase
          .from('post_bookmarks')
          .select('post_id,created_at')
          .eq('user_id', params.currentUserId)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit);

        if (savedErr) {
          return { ok: false, code: 'request_failed', message: savedErr.message };
        }
        const ids = (savedRows ?? []).map((r) => r.post_id);
        if (ids.length === 0) return { ok: true, posts: [], users: [], hasMore: false };
        const { data: postsData, error: postsErr } = await supabase
          .from('posts')
          .select('*')
          .in('id', ids)
          .is('deleted_at', null);

        if (postsErr) {
          return { ok: false, code: 'request_failed', message: postsErr.message };
        }
        const mapById = new Map((postsData ?? []).map((p) => [p.id, p]));
        const ordered = ids
          .slice(0, limit)
          .map((id) => mapById.get(id))
          .filter((p): p is PostRow => Boolean(p));
        const hydrated = await hydratePostRows(ordered, params.currentUserId);
        return { ok: true, ...hydrated, hasMore: ids.length > limit };
      }

      // Liked tab
      if (params.tab === 'liked') {
        if (!params.currentUserId) return { ok: true, posts: [], users: [], hasMore: false };
        const { data: likedRows, error: likedErr } = await supabase
          .from('post_likes')
          .select('post_id,created_at')
          .eq('user_id', params.currentUserId)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit);

        if (likedErr) return { ok: false, code: 'request_failed', message: likedErr.message };
        const ids = (likedRows ?? []).map((r) => r.post_id);
        if (ids.length === 0) return { ok: true, posts: [], users: [], hasMore: false };
        const { data: postsData, error: postsErr } = await supabase
          .from('posts')
          .select('*')
          .in('id', ids)
          .is('deleted_at', null);
        if (postsErr) return { ok: false, code: 'request_failed', message: postsErr.message };
        const mapById = new Map((postsData ?? []).map((p) => [p.id, p]));
        const ordered = ids
          .slice(0, limit)
          .map((id) => mapById.get(id))
          .filter((p): p is PostRow => Boolean(p));
        const hydrated = await hydratePostRows(ordered, params.currentUserId);
        return { ok: true, ...hydrated, hasMore: ids.length > limit };
      }

      // Reposts tab
      if (params.onlyRepostedBy) {
        const { data: repostRows, error: repErr } = await supabase
          .from('post_reposts')
          .select('post_id,created_at')
          .eq('user_id', params.onlyRepostedBy)
          .order('created_at', { ascending: false })
          .range(offset, offset + limit);
        if (repErr) return { ok: false, code: 'request_failed', message: repErr.message };
        const ids = (repostRows ?? []).map((r) => r.post_id);
        if (ids.length === 0) return { ok: true, posts: [], users: [], hasMore: false };
        const { data: postsData, error: postsErr } = await supabase
          .from('posts')
          .select('*')
          .in('id', ids)
          .is('deleted_at', null);
        if (postsErr) return { ok: false, code: 'request_failed', message: postsErr.message };
        const mapById = new Map((postsData ?? []).map((p) => [p.id, p]));
        const ordered = ids
          .slice(0, limit)
          .map((id) => mapById.get(id))
          .filter((p): p is PostRow => Boolean(p));
        const hydrated = await hydratePostRows(ordered, params.currentUserId);
        return { ok: true, ...hydrated, hasMore: ids.length > limit };
      }

      let query = supabase
        .from('posts')
        .select('*')
        .is('deleted_at', null)
        .order('created_at', { ascending: false });

      if (params.authorId) {
        query = query.eq('author_id', params.authorId);
        if (params.onlyReplies) {
          query = query.not('parent_post_id', 'is', null);
        } else {
          query = query.is('parent_post_id', null);
        }
      } else {
        query = query.is('parent_post_id', null);
      }

      if (params.tab === 'following' && params.currentUserId) {
        const { data: follows } = await supabase
          .from('follows')
          .select('following_id')
          .eq('follower_id', params.currentUserId)
          .eq('status', 'accepted');
        const ids = (follows ?? []).map((f) => f.following_id);
        if (ids.length === 0) {
          return { ok: true, posts: [], users: [], hasMore: false };
        }
        query = query.in('author_id', ids);
      }

      if (params.tab === 'ghost_posts') {
        query = query.eq('is_ghost', true);
      }

      const { data, error } = await query.range(offset, offset + limit);
      if (error) {
        const mapped = formatSupabaseError(error, 'Failed to load feed');
        return {
          ok: false,
          code: mapped.code === 'network_error' ? 'network_error' : 'request_failed',
          message: mapped.message,
        };
      }

      const rawRows = (data ?? []) as PostRow[];
      const hasMore = rawRows.length > limit;
      let pageRows = hasMore ? rawRows.slice(0, limit) : rawRows;

      const hydrated = await hydratePostRows(pageRows, params.currentUserId);
      let posts = hydrated.posts;
      if (params.onlyMedia) {
        posts = posts.filter((p) => Array.isArray(p.media) && p.media.length > 0);
      }

      return { ok: true, posts, users: hydrated.users, hasMore };
    } catch (err) {
      const mapped = formatSupabaseError(err, 'Failed to load feed');
      return {
        ok: false,
        code: mapped.code === 'network_error' ? 'network_error' : 'request_failed',
        message: mapped.message,
      };
    }
  },

  /**
   * Backwards-compatible wrapper used by existing callers / logic checks.
   */
  async fetchPosts(accessToken?: string | null, timeoutMs = 12000): Promise<FeedFetchResult> {
    if (getSupabase()) {
      return this.fetchFeedPage({ tab: 'for_you', limit: 30, offset: 0 });
    }
    const res = await supabaseRestRequest<unknown[]>(
      '/rest/v1/posts?select=*&deleted_at=is.null&order=created_at.desc',
      { method: 'GET', accessToken, timeoutMs }
    );
    if (!res.ok) {
      return {
        ok: false,
        code: res.code === 'unauthorized' ? 'request_failed' : (res.code as FeedFetchResult['code']),
        message: res.message,
      };
    }
    if (!Array.isArray(res.data)) {
      return { ok: false, code: 'request_failed', message: 'Invalid response payload' };
    }
    const normalized = res.data
      .map(normalizePostRecord)
      .filter((item): item is PostItem => item !== null);
    return { ok: true, posts: dedupePostsPreservingOrder(normalized), hasMore: false };
  },

  async fetchThread(postId: string, currentUserId?: string | null): Promise<ThreadFetchResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data: focusedRow, error: rootError } = await supabase
      .from('posts')
      .select('*')
      .eq('id', postId)
      .is('deleted_at', null)
      .maybeSingle();

    if (rootError) {
      return { ok: false, ...formatSupabaseError(rootError, 'Failed to load post') };
    }
    if (!focusedRow) {
      return { ok: true, post: null, replies: [], users: [] };
    }

    const focused = focusedRow as PostRow;
    const threadRootId = focused.root_post_id || focused.id;

    // Load the entire thread branch (ancestors + nested replies at all depths)
    // plus a direct parent_post_id fallback for any legacy rows with NULL root_post_id.
    const [branchRes, directFallbackRes] = await Promise.all([
      supabase
        .from('posts')
        .select('*')
        .eq('root_post_id', threadRootId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true }),
      supabase
        .from('posts')
        .select('*')
        .eq('parent_post_id', postId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true }),
    ]);

    if (branchRes.error) {
      return { ok: false, ...formatSupabaseError(branchRes.error, 'Failed to load replies') };
    }
    if (directFallbackRes.error) {
      console.warn('[feedAdapter.fetchThread] direct replies fallback failed:', directFallbackRes.error);
    }

    const rowMap = new Map<string, PostRow>();
    rowMap.set(focused.id, focused);
    for (const r of (branchRes.data ?? []) as PostRow[]) {
      rowMap.set(r.id, r);
    }
    for (const r of (directFallbackRes.data ?? []) as PostRow[]) {
      rowMap.set(r.id, r);
    }

    // Safety pass: if focused post is a reply and its parent isn't yet in rowMap,
    // walk up a bounded number of hops to recover ancestor context.
    let missingParentId = focused.parent_post_id;
    let hops = 0;
    while (missingParentId && !rowMap.has(missingParentId) && hops < 6) {
      hops += 1;
      const { data: parentRow } = await supabase
        .from('posts')
        .select('*')
        .eq('id', missingParentId)
        .is('deleted_at', null)
        .maybeSingle();
      if (!parentRow) break;
      const pr = parentRow as PostRow;
      rowMap.set(pr.id, pr);
      missingParentId = pr.parent_post_id;
    }

    const allRows = Array.from(rowMap.values());
    const hydrated = await hydratePostRows(allRows, currentUserId);
    const rootPost = hydrated.posts.find((p) => p.id === postId) ?? null;
    const replies = hydrated.posts.filter((p) => p.id !== postId);

    return { ok: true, post: rootPost, replies, users: hydrated.users };
  },

  /**
   * Publishes a single post, reply, or multi-part thread with real photo/video uploads and polls.
   * Performs best-effort cleanup of uploaded Storage files if a DB insert fails.
   */
  async createThreadPost(params: {
    authorId: string;
    segments: ThreadSegmentInput[];
    topic?: string;
    community?: string;
    parentPostId?: string;
    rootPostId?: string;
    replyToUsername?: string;
    replyPolicy?: 'anyone' | 'following' | 'mentioned';
    audience?: 'anyone' | 'friends';
    isGhost?: boolean;
    textAttachment?: { title: string; body: string } | null;
    musicAttachment?: { id: string; title: string; artist: string; duration: string } | null;
    locationAttachment?: { id: string; name: string; subtitle?: string } | null;
  }): Promise<RemoteMutationResult<{ posts: PostItem[]; users: UserProfile[] }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
    if (sessionErr || !sessionData.session?.user?.id) {
      if (sessionErr) {
        console.error('[feedAdapter.createThreadPost] getSession failed:', sessionErr);
      }
      return { ok: false, code: 'unauthorized', message: 'Authentication required' };
    }

    const verifiedAuthorId = sessionData.session.user.id;
    if (params.authorId && params.authorId !== verifiedAuthorId) {
      console.error('[feedAdapter.createThreadPost] authorId mismatch with auth.uid()');
      return { ok: false, code: 'forbidden', message: 'Author does not match active session' };
    }

    const validSegments = params.segments.filter(
      (s) =>
        s.content.trim().length > 0 ||
        (s.files && s.files.length > 0) ||
        Boolean(s.gifUrl) ||
        Boolean(s.poll && s.poll.options.filter((o) => o.trim()).length >= 2)
    );
    if (validSegments.length === 0) {
      return { ok: false, code: 'validation_error', message: 'Post cannot be empty' };
    }

    const createdRows: PostRow[] = [];
    const uploadedPaths: string[] = [];
    let prevPostId: string | null = params.parentPostId ?? null;
    let rootPostId: string | null = params.rootPostId ?? params.parentPostId ?? null;

    try {
      for (let idx = 0; idx < validSegments.length; idx++) {
        const seg = validSegments[idx];
        const { data: postRow, error: postErr } = await supabase
          .from('posts')
          .insert({
            author_id: verifiedAuthorId,
            parent_post_id: prevPostId,
            root_post_id: rootPostId,
            reply_to_username: idx === 0 ? (params.replyToUsername ?? null) : null,
            content: seg.content.trim(),
            topic: params.topic?.trim() || null,
            community: params.community?.trim() || null,
            feed_categories: ['for_you'],
            audience: params.audience ?? 'anyone',
            reply_policy: params.replyPolicy ?? 'anyone',
            visibility: 'public',
            is_ghost: Boolean(params.isGhost),
            text_attachment: idx === 0 && params.textAttachment ? (params.textAttachment as never) : null,
            music_attachment: idx === 0 && params.musicAttachment ? (params.musicAttachment as never) : null,
            location_attachment: idx === 0 && params.locationAttachment ? (params.locationAttachment as never) : null,
          })
          .select('*')
          .single();

        if (postErr || !postRow) {
          throw postErr ?? new Error('Failed to create post');
        }

        createdRows.push(postRow as PostRow);
        if (!rootPostId) rootPostId = postRow.id;
        prevPostId = postRow.id;

        // Upload real photos/videos to post-media bucket
        const files = seg.files ?? [];
        for (let mIdx = 0; mIdx < files.length; mIdx++) {
          const upload = await storageService.uploadPostMedia(
            verifiedAuthorId,
            postRow.id,
            files[mIdx],
            mIdx
          );
          if (!upload.ok || !upload.data) {
            throw { message: upload.message || 'Media upload failed', code: upload.code };
          }
          uploadedPaths.push(upload.data.path);

          const { error: mediaErr } = await supabase.from('post_media').insert({
            post_id: postRow.id,
            type: upload.data.mediaType === 'video' ? 'video' : 'image',
            storage_bucket: upload.data.bucket,
            storage_path: upload.data.path,
            url: upload.data.publicUrl,
            alt: '',
            aspect_ratio: upload.data.aspectRatio ?? 'square',
            mime_type: upload.data.mimeType,
            size_bytes: upload.data.sizeBytes,
            width: upload.data.width ?? null,
            height: upload.data.height ?? null,
            duration_sec: upload.data.durationSec ?? null,
            sort_order: mIdx,
          });
          if (mediaErr) throw mediaErr;
        }

        // External GIF URL (if attached)
        if (seg.gifUrl && /^https?:\/\//i.test(seg.gifUrl)) {
          const { error: gifErr } = await supabase.from('post_media').insert({
            post_id: postRow.id,
            type: 'image',
            storage_bucket: 'post-media',
            storage_path: null,
            url: seg.gifUrl,
            alt: 'GIF',
            aspect_ratio: 'landscape',
            mime_type: 'image/gif',
            sort_order: files.length,
          });
          if (gifErr) throw gifErr;
        }

        // Optional poll
        const cleanPollOptions = seg.poll?.options.map((o) => o.trim()).filter(Boolean) ?? [];
        if (seg.poll && cleanPollOptions.length >= 2) {
          const endsAt = new Date(Date.now() + seg.poll.durationHours * 3600 * 1000).toISOString();
          const { data: pollRow, error: pollErr } = await supabase
            .from('polls')
            .insert({
              post_id: postRow.id,
              duration_hours: seg.poll.durationHours,
              ends_at: endsAt,
            })
            .select('*')
            .single();
          if (pollErr || !pollRow) throw pollErr ?? new Error('Failed to create poll');

          const { error: optsErr } = await supabase.from('poll_options').insert(
            cleanPollOptions.slice(0, 4).map((label, sortOrder) => ({
              poll_id: pollRow.id,
              label,
              sort_order: sortOrder,
            }))
          );
          if (optsErr) throw optsErr;
        }
      }

      const hydrated = await hydratePostRows(createdRows, verifiedAuthorId);
      return { ok: true, data: hydrated };
    } catch (err) {
      console.error('[feedAdapter.createThreadPost] failed:', err);
      // Best-effort rollback of uploaded media & created post rows
      if (uploadedPaths.length > 0) {
        try {
          await storageService.removePostMediaFiles(uploadedPaths);
        } catch (cleanupErr) {
          console.warn('[feedAdapter.createThreadPost] media rollback failed:', cleanupErr);
        }
      }
      if (createdRows.length > 0) {
        try {
          await supabase
            .from('posts')
            .update({ deleted_at: new Date().toISOString() })
            .in(
              'id',
              createdRows.map((r) => r.id)
            );
        } catch (cleanupErr) {
          console.warn('[feedAdapter.createThreadPost] post rollback failed:', cleanupErr);
        }
      }
      return { ok: false, ...formatSupabaseError(err, 'Failed to publish post') };
    }
  },

  async createPost(
    payload: CreatePostPayload,
    accessToken?: string | null
  ): Promise<RemoteMutationResult<PostItem>> {
    if (!accessToken) {
      return { ok: false, code: 'unauthorized', message: 'Authentication required' };
    }
    const row = {
      author_id: payload.authorId,
      content: payload.content,
      topic: payload.topic ?? null,
      community: payload.community ?? null,
      feed_categories: payload.feedCategories?.length ? payload.feedCategories : ['for_you'],
      parent_post_id: payload.parentPostId ?? null,
      reply_to_username: payload.replyToUsername ?? null,
      audience: payload.audience ?? 'anyone',
      reply_policy: payload.replyPolicy ?? 'anyone',
      visibility: payload.visibility ?? 'public',
      is_ghost: Boolean(payload.isGhost),
      expires_at: payload.expiresAt ?? null,
    };
    const res = await supabaseRestRequest<PostRow[]>('/rest/v1/posts?select=*', {
      method: 'POST',
      accessToken,
      body: row,
      headers: { Prefer: 'return=representation' },
    });
    if (!res.ok) return { ok: false, code: res.code, message: res.message };
    const created = Array.isArray(res.data) ? normalizePostRecord(res.data[0]) : null;
    if (!created) return { ok: false, code: 'request_failed', message: 'Invalid created post response' };
    return { ok: true, data: created };
  },

  async updatePostContent(
    postId: string,
    content: string,
    topic?: string | null
  ): Promise<RemoteMutationResult<PostItem>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('posts')
      .update({
        content: content.trim(),
        ...(topic !== undefined ? { topic: topic?.trim() || null } : {}),
        edited_at: new Date().toISOString(),
      })
      .eq('id', postId)
      .select('*')
      .single();

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to update post') };
    const normalized = normalizePostRecord(data);
    return normalized
      ? { ok: true, data: normalized }
      : { ok: false, code: 'request_failed', message: 'Invalid response' };
  },

  async deletePost(postId: string): Promise<RemoteMutationResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    // Collect storage paths for cleanup before soft delete
    const { data: mediaRows } = await supabase
      .from('post_media')
      .select('storage_path')
      .eq('post_id', postId);

    const { error } = await supabase
      .from('posts')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', postId);

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to delete post') };

    const paths = (mediaRows ?? [])
      .map((m) => m.storage_path)
      .filter((p): p is string => typeof p === 'string' && p.length > 0);
    if (paths.length > 0) {
      await storageService.removePostMediaFiles(paths);
    }

    return { ok: true };
  },

  async toggleLikeRemote(
    userId: string,
    postId: string,
    shouldLike: boolean
  ): Promise<RemoteMutationResult<{ likesCount?: number }>> {
    const res = await togglePostReaction('post_likes', userId, postId, shouldLike);
    if (!res.ok) {
      return { ok: false, code: res.code, message: res.message };
    }

    const supabase = getSupabase();
    if (!supabase) return { ok: true };

    const { data, error } = await supabase
      .from('posts')
      .select('likes_count')
      .eq('id', postId)
      .maybeSingle();

    if (error) {
      console.warn('[feed] Failed to fetch authoritative likes_count:', error);
      return { ok: true };
    }

    const count =
      data && typeof data.likes_count === 'number' && Number.isFinite(data.likes_count)
        ? Math.max(0, data.likes_count)
        : undefined;

    return { ok: true, data: { likesCount: count } };
  },

  async toggleRepostRemote(
    userId: string,
    postId: string,
    shouldRepost: boolean
  ): Promise<RemoteMutationResult> {
    return togglePostReaction('post_reposts', userId, postId, shouldRepost);
  },

  async toggleBookmarkRemote(
    userId: string,
    postId: string,
    shouldSave: boolean
  ): Promise<RemoteMutationResult> {
    return togglePostReaction('post_bookmarks', userId, postId, shouldSave);
  },

  async votePollRemote(
    userId: string,
    pollId: string,
    optionId: string
  ): Promise<RemoteMutationResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase
      .from('poll_votes')
      .insert({ poll_id: pollId, option_id: optionId, user_id: userId });

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to vote') };
    return { ok: true };
  },

  async recordShareRemote(
    postId: string,
    channel: 'copy_link' | 'direct' | 'external',
    userId?: string | null
  ): Promise<RemoteMutationResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.from('post_shares').insert({
      post_id: postId,
      user_id: userId ?? null,
      channel,
    });
    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to record share') };
    return { ok: true };
  },

  async fetchLists(ownerId: string): Promise<RemoteMutationResult<CustomList[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('custom_lists')
      .select('*')
      .eq('owner_id', ownerId)
      .order('updated_at', { ascending: false });

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to load lists') };

    const rows = (data ?? []) as CustomListRow[];
    if (rows.length === 0) return { ok: true, data: [] };

    const { data: members } = await supabase
      .from('custom_list_members')
      .select('list_id,member_id')
      .in(
        'list_id',
        rows.map((r) => r.id)
      );

    const membersByList = new Map<string, string[]>();
    for (const m of members ?? []) {
      const arr = membersByList.get(m.list_id) ?? [];
      arr.push(m.member_id);
      membersByList.set(m.list_id, arr);
    }

    return {
      ok: true,
      data: rows.map((r) => ({
        id: r.id,
        name: r.name,
        description: r.description || '',
        isPublic: Boolean(r.is_public),
        memberIds: membersByList.get(r.id) ?? [],
        pinned: Boolean(r.pinned),
        updatedAt: r.updated_at,
      })),
    };
  },

  async createCustomList(params: {
    ownerId: string;
    name: string;
    description?: string;
    isPublic?: boolean;
  }): Promise<RemoteMutationResult<CustomList>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('custom_lists')
      .insert({
        owner_id: params.ownerId,
        name: params.name.trim(),
        description: params.description?.trim() || '',
        is_public: Boolean(params.isPublic),
      })
      .select('*')
      .single();

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to create list') };
    return {
      ok: true,
      data: {
        id: data.id,
        name: data.name,
        description: data.description || '',
        isPublic: Boolean(data.is_public),
        memberIds: [],
        pinned: Boolean(data.pinned),
        updatedAt: data.updated_at,
      },
    };
  },

  async deleteCustomList(listId: string): Promise<RemoteMutationResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };
    const { error } = await supabase.from('custom_lists').delete().eq('id', listId);
    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to delete list') };
    return { ok: true };
  },
};

async function togglePostReaction(
  table: 'post_likes' | 'post_reposts' | 'post_bookmarks',
  userId: string,
  postId: string,
  active: boolean
): Promise<RemoteMutationResult> {
  const supabase = getSupabase();
  if (!supabase) return { ok: false, code: 'backend_not_configured' };

  if (active) {
    const { error } = await supabase
      .from(table)
      .upsert({ user_id: userId, post_id: postId }, { onConflict: 'user_id,post_id', ignoreDuplicates: true });
    if (error) return { ok: false, ...formatSupabaseError(error, `Failed to update ${table}`) };
    return { ok: true };
  }

  const { error } = await supabase.from(table).delete().eq('user_id', userId).eq('post_id', postId);
  if (error) return { ok: false, ...formatSupabaseError(error, `Failed to remove ${table}`) };
  return { ok: true };
}
