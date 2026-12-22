import type { PostItem, TrendingTopic, UserProfile } from '../types';
import type { PostRow, PublicProfileRow, ReportTargetType, UserInsightsResult } from '../types/database';
import { formatSupabaseError, getSupabase, type SupabaseRequestErrorCode } from './supabaseClient';
import { mapProfileRowToUser } from './profileService';
import { hydratePostRows } from './feedAdapter';

export interface SearchServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export const searchService = {
  async searchProfiles(
    query: string,
    currentUserId?: string | null,
    limit = 20,
    offset = 0
  ): Promise<SearchServiceResult<UserProfile[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const clean = query.trim().replace(/^@+/, '');
    if (!clean) return { ok: true, data: [] };

    const { data, error } = await supabase.rpc('search_profiles', {
      q: clean,
      lim: limit,
      off_n: offset,
    });

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Profile search failed') };
    }

    const rows = (data ?? []) as PublicProfileRow[];
    const followingSet = new Set<string>();
    if (currentUserId && rows.length > 0) {
      const { data: follows } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', currentUserId)
        .in(
          'following_id',
          rows.map((r) => r.id)
        );
      for (const f of follows ?? []) followingSet.add(f.following_id);
    }

    return {
      ok: true,
      data: rows.map((row) => mapProfileRowToUser(row, followingSet.has(row.id))),
    };
  },

  async searchPosts(
    query: string,
    sortMode: 'top' | 'recent' = 'top',
    currentUserId?: string | null,
    limit = 20,
    offset = 0
  ): Promise<SearchServiceResult<{ posts: PostItem[]; users: UserProfile[] }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const clean = query.trim();
    if (!clean) return { ok: true, data: { posts: [], users: [] } };

    const { data, error } = await supabase.rpc('search_posts', {
      q: clean,
      sort_mode: sortMode,
      lim: limit,
      off_n: offset,
    });

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Post search failed') };
    }

    const hydrated = await hydratePostRows((data ?? []) as PostRow[], currentUserId);
    return { ok: true, data: hydrated };
  },

  async fetchTrendingTopics(limit = 15): Promise<SearchServiceResult<TrendingTopic[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('trending_topics')
      .select('id,tag,posts_count')
      .order('posts_count', { ascending: false })
      .limit(limit);

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load trending topics') };
    }

    return {
      ok: true,
      data: (data ?? []).map((t) => ({
        id: t.id,
        tag: t.tag,
        postsCount: Number(t.posts_count ?? 0) || 0,
      })),
    };
  },

  async fetchRecentSearches(userId: string, limit = 10): Promise<SearchServiceResult<string[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('recent_searches')
      .select('query')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) return { ok: false, ...formatSupabaseError(error) };
    return { ok: true, data: (data ?? []).map((r) => r.query) };
  },

  async saveRecentSearch(userId: string, query: string): Promise<void> {
    const supabase = getSupabase();
    const clean = query.trim();
    if (!supabase || !clean) return;
    await supabase.from('recent_searches').insert({ user_id: userId, query: clean });
  },

  async clearRecentSearches(userId: string): Promise<void> {
    const supabase = getSupabase();
    if (!supabase) return;
    await supabase.from('recent_searches').delete().eq('user_id', userId);
  },

  async submitReport(params: {
    reporterId: string;
    targetType: ReportTargetType;
    targetId?: string | null;
    reason: string;
    details?: string;
  }): Promise<SearchServiceResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.from('reports').insert({
      reporter_id: params.reporterId,
      target_type: params.targetType,
      target_id: params.targetId ?? null,
      reason: params.reason.trim() || 'other',
      details: params.details?.trim() || '',
    });

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to submit report') };
    return { ok: true };
  },

  async fetchUserInsights(period: '7d' | '30d' | '90d'): Promise<SearchServiceResult<UserInsightsResult>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('get_user_insights', { window_key: period });
    if (error || !data) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load insights') };
    }
    return { ok: true, data: data as UserInsightsResult };
  },
};
