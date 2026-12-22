import type { UserProfile } from '../types';
import type { ProfileRow, PublicProfileRow, UserSettingsRow } from '../types/database';
import { formatSupabaseError, getSupabase, type SupabaseRequestErrorCode } from './supabaseClient';
import { storageService } from './storageService';

export interface ServiceResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export function mapProfileRowToUser(
  row: ProfileRow | PublicProfileRow,
  isFollowing = false
): UserProfile {
  const joinedRaw = row.joined_at || '';
  const joinedDate = joinedRaw ? joinedRaw.slice(0, 10) : '';
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    bio: row.bio || '',
    link: row.website_url || undefined,
    verified: Boolean(row.is_verified),
    isPrivate: Boolean(row.is_private),
    avatarBg: row.avatar_bg || undefined,
    avatarAccent: row.avatar_accent || undefined,
    avatarInitials: row.avatar_initials || undefined,
    avatarImage: row.avatar_url || undefined,
    avatarPath: 'avatar_path' in row ? (row.avatar_path || undefined) : undefined,
    followersCount: Number(row.followers_count ?? 0) || 0,
    followingCount: Number(row.following_count ?? 0) || 0,
    postsCount: Number(row.posts_count ?? 0) || 0,
    isFollowing,
    topics: Array.isArray(row.topics) ? row.topics : [],
    joinedDate,
    onboardingCompleted:
      'onboarding_completed' in row ? Boolean(row.onboarding_completed) : undefined,
    onboardingCompletedAt:
      'onboarding_completed_at' in row
        ? (row.onboarding_completed_at || undefined)
        : undefined,
  };
}

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, 30)
    .replace(/^[._]+|[._]+$/g, '');
}

/**
 * Validates user-supplied URLs and allows ONLY http: or https: schemes,
 * blocking javascript:, data:, vbscript:, and malformed links.
 */
export function getSafeExternalUrl(raw?: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export interface ProfileCompletionStatus {
  hasDisplayName: boolean;
  hasAvatar: boolean;
  hasBio: boolean;
  hasLink: boolean;
  completedCount: number;
  totalCount: number;
  isComplete: boolean;
}

/**
 * Computes profile completion strictly from real UserProfile fields.
 */
export function getProfileCompletion(user: UserProfile): ProfileCompletionStatus {
  const displayName = (user.displayName || '').trim();
  const hasDisplayName = displayName.length > 0 && displayName.toLowerCase() !== user.username.toLowerCase();
  const hasAvatar = Boolean(user.avatarImage && user.avatarImage.trim().length > 0);
  const hasBio = Boolean(user.bio && user.bio.trim().length > 0);
  const hasLink = Boolean(getSafeExternalUrl(user.link));
  const completedCount = [hasDisplayName, hasAvatar, hasBio, hasLink].filter(Boolean).length;
  return {
    hasDisplayName,
    hasAvatar,
    hasBio,
    hasLink,
    completedCount,
    totalCount: 4,
    isComplete: completedCount === 4,
  };
}

export const profileService = {
  async fetchProfileById(
    userId: string,
    currentUserId?: string | null
  ): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const isSelf = Boolean(currentUserId && currentUserId === userId);
    const { data, error } = isSelf
      ? await supabase.from('profiles').select('*').eq('id', userId).maybeSingle()
      : await supabase.from('public_profiles').select('*').eq('id', userId).maybeSingle();

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load profile') };
    }
    if (!data) {
      return { ok: false, code: 'not_found', message: 'Profile not found' };
    }

    let isFollowing = false;
    if (currentUserId && !isSelf) {
      const { data: followRow } = await supabase
        .from('follows')
        .select('status')
        .eq('follower_id', currentUserId)
        .eq('following_id', userId)
        .maybeSingle();
      isFollowing = Boolean(followRow);
    }

    return { ok: true, data: mapProfileRowToUser(data, isFollowing) };
  },

  async ensureOwnProfile(): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('ensure_own_profile');
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to ensure profile') };
    }
    if (!data) {
      return { ok: false, code: 'not_found', message: 'Profile not found' };
    }
    return { ok: true, data: mapProfileRowToUser(data, false) };
  },

  async fetchProfileByUsername(
    username: string,
    currentUserId?: string | null
  ): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const clean = normalizeUsername(username);
    if (!clean) return { ok: false, code: 'validation_error', message: 'Invalid username' };

    const { data, error } = await supabase
      .from('public_profiles')
      .select('*')
      .ilike('username', clean)
      .maybeSingle();

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load profile') };
    }
    if (!data) {
      return { ok: false, code: 'not_found', message: 'Profile not found' };
    }

    const isSelf = Boolean(currentUserId && currentUserId === data.id);
    if (isSelf) {
      return this.fetchProfileById(data.id, currentUserId);
    }

    let isFollowing = false;
    if (currentUserId) {
      const { data: followRow } = await supabase
        .from('follows')
        .select('status')
        .eq('follower_id', currentUserId)
        .eq('following_id', data.id)
        .maybeSingle();
      isFollowing = Boolean(followRow);
    }

    return { ok: true, data: mapProfileRowToUser(data, isFollowing) };
  },

  async fetchProfilesByIds(
    ids: string[],
    currentUserId?: string | null
  ): Promise<ServiceResult<UserProfile[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
    if (uniqueIds.length === 0) return { ok: true, data: [] };

    const { data, error } = await supabase
      .from('public_profiles')
      .select('*')
      .in('id', uniqueIds);

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load profiles') };
    }

    const followingSet = new Set<string>();
    if (currentUserId) {
      const { data: follows } = await supabase
        .from('follows')
        .select('following_id')
        .eq('follower_id', currentUserId)
        .in('following_id', uniqueIds);
      for (const f of follows ?? []) {
        followingSet.add(f.following_id);
      }
    }

    return {
      ok: true,
      data: (data ?? []).map((row) => mapProfileRowToUser(row, followingSet.has(row.id))),
    };
  },

  async fetchSuggestedProfiles(
    currentUserId?: string | null,
    limit = 20
  ): Promise<ServiceResult<UserProfile[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    let rows: PublicProfileRow[] = [];

    // Primary path: server-side RPC enforcing privacy, blocks, hidden_profiles, and bans
    const rpcRes = await supabase.rpc('get_suggested_profiles', { lim: limit });
    if (!rpcRes.error && Array.isArray(rpcRes.data)) {
      rows = rpcRes.data as PublicProfileRow[];
    } else {
      // Safe fallback when search_suggestions_and_safety.sql has not yet been applied
      const errCode = (rpcRes.error as { code?: string } | null)?.code ?? '';
      const isMissingRpc =
        errCode === '42883' ||
        errCode === 'PGRST202' ||
        /get_suggested_profiles/i.test(rpcRes.error?.message || '');

      if (!isMissingRpc && rpcRes.error) {
        return { ok: false, ...formatSupabaseError(rpcRes.error, 'Failed to load profiles') };
      }

      const fetchLimit = Math.min(Math.max(limit * 2, 20), 60);
      let query = supabase
        .from('public_profiles')
        .select('*')
        .eq('is_private', false)
        .order('followers_count', { ascending: false })
        .limit(fetchLimit);

      if (currentUserId) {
        query = query.neq('id', currentUserId);
      }

      const [profRes, blockedRes, hiddenRes] = await Promise.all([
        query,
        currentUserId
          ? supabase.from('blocked_users').select('blocked_id').eq('blocker_id', currentUserId)
          : Promise.resolve({ data: [] as { blocked_id: string }[], error: null }),
        currentUserId
          ? supabase.from('hidden_profiles').select('hidden_id').eq('user_id', currentUserId)
          : Promise.resolve({ data: [] as { hidden_id: string }[], error: null }),
      ]);

      if (profRes.error) {
        return { ok: false, ...formatSupabaseError(profRes.error, 'Failed to load profiles') };
      }

      const excluded = new Set<string>();
      if (currentUserId) excluded.add(currentUserId);
      for (const b of blockedRes.data ?? []) excluded.add(b.blocked_id);
      for (const h of hiddenRes.data ?? []) excluded.add(h.hidden_id);

      rows = ((profRes.data ?? []) as PublicProfileRow[]).filter(
        (row) => !excluded.has(row.id) && !row.is_private
      );
    }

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
      for (const f of follows ?? []) {
        followingSet.add(f.following_id);
      }
    }

    // Prioritize accounts the current user does not follow yet
    const mapped = rows
      .filter((row) => !currentUserId || row.id !== currentUserId)
      .map((row) => mapProfileRowToUser(row, followingSet.has(row.id)))
      .sort((a, b) => {
        if (a.isFollowing !== b.isFollowing) return a.isFollowing ? 1 : -1;
        return b.followersCount - a.followersCount;
      })
      .slice(0, limit);

    return {
      ok: true,
      data: mapped,
    };
  },

  async checkUsernameAvailable(candidate: string): Promise<ServiceResult<boolean>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const clean = normalizeUsername(candidate);
    if (clean.length < 3 || clean.length > 30) {
      return { ok: true, data: false };
    }

    const { data, error } = await supabase.rpc('check_username_available', { candidate: clean });
    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Username check failed') };
    }
    return { ok: true, data: Boolean(data) };
  },

  async completeOnboarding(params: {
    username: string;
    displayName?: string;
    bio?: string;
    websiteUrl?: string;
  }): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const clean = normalizeUsername(params.username);
    if (!/^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/.test(clean)) {
      return {
        ok: false,
        code: 'validation_error',
        message: 'Username must be 3–30 characters (a-z, 0-9, ., _) and start/end with letter or digit',
      };
    }

    const rawUrl = params.websiteUrl?.trim() || '';
    const safeUrl = rawUrl ? getSafeExternalUrl(rawUrl) : null;
    if (rawUrl && !safeUrl) {
      return {
        ok: false,
        code: 'validation_error',
        message: 'Website URL must use http:// or https://',
      };
    }

    const { data, error } = await supabase.rpc('complete_profile_onboarding', {
      p_username: clean,
      p_display_name: params.displayName?.trim() || null,
      p_bio: params.bio ?? null,
      p_website_url: safeUrl,
    });

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to complete onboarding') };
    }
    if (!data) {
      return { ok: false, code: 'request_failed', message: 'Profile update returned empty response' };
    }
    return { ok: true, data: mapProfileRowToUser(data, false) };
  },

  async updateProfile(
    userId: string,
    patch: {
      displayName?: string;
      username?: string;
      bio?: string;
      link?: string | null;
      topics?: string[];
      isPrivate?: boolean;
    }
  ): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const updatePayload: Partial<ProfileRow> = {};
    if (patch.displayName !== undefined) {
      updatePayload.display_name = patch.displayName.trim().slice(0, 80);
    }
    if (patch.username !== undefined) {
      const clean = normalizeUsername(patch.username);
      if (clean.length < 3 || clean.length > 30) {
        return {
          ok: false,
          code: 'validation_error',
          message: 'Username must be 3–30 characters (a-z, 0-9, ., _)',
        };
      }
      updatePayload.username = clean;
    }
    if (patch.bio !== undefined) {
      updatePayload.bio = patch.bio.slice(0, 500);
    }
    if (patch.link !== undefined) {
      const trimmed = patch.link?.trim() || '';
      if (trimmed && !/^https?:\/\//i.test(trimmed)) {
        return {
          ok: false,
          code: 'validation_error',
          message: 'Website URL must start with http:// or https://',
        };
      }
      updatePayload.website_url = trimmed || null;
    }
    if (patch.topics !== undefined) {
      updatePayload.topics = patch.topics.slice(0, 12);
    }
    if (patch.isPrivate !== undefined) {
      updatePayload.is_private = patch.isPrivate;
    }

    const { data, error } = await supabase
      .from('profiles')
      .update(updatePayload)
      .eq('id', userId)
      .select('*')
      .single();

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to update profile') };
    }
    return { ok: true, data: mapProfileRowToUser(data, false) };
  },

  async uploadAndSetAvatar(
    userId: string,
    file: File,
    previousAvatarPath?: string | null
  ): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const uploaded = await storageService.uploadAvatar(userId, file);
    if (!uploaded.ok || !uploaded.data) {
      return { ok: false, code: uploaded.code, message: uploaded.message };
    }

    const { data, error } = await supabase
      .from('profiles')
      .update({
        avatar_bucket: uploaded.data.bucket,
        avatar_path: uploaded.data.path,
        avatar_url: uploaded.data.publicUrl,
      })
      .eq('id', userId)
      .select('*')
      .single();

    if (error) {
      // Roll back newly uploaded file so no orphan remains
      await storageService.removeAvatar(uploaded.data.path);
      return { ok: false, ...formatSupabaseError(error, 'Failed to save avatar') };
    }

    if (previousAvatarPath && previousAvatarPath !== uploaded.data.path) {
      await storageService.removeAvatar(previousAvatarPath);
    }

    return { ok: true, data: mapProfileRowToUser(data, false) };
  },

  async removeAvatar(
    userId: string,
    currentAvatarPath?: string | null
  ): Promise<ServiceResult<UserProfile>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('profiles')
      .update({
        avatar_path: null,
        avatar_url: null,
      })
      .eq('id', userId)
      .select('*')
      .single();

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to remove avatar') };
    }

    if (currentAvatarPath) {
      await storageService.removeAvatar(currentAvatarPath);
    }

    return { ok: true, data: mapProfileRowToUser(data, false) };
  },

  async toggleFollowRemote(
    followerId: string,
    followingId: string,
    shouldFollow: boolean
  ): Promise<ServiceResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };
    if (followerId === followingId) {
      return { ok: false, code: 'validation_error', message: 'Cannot follow yourself' };
    }

    if (shouldFollow) {
      // RLS follows_insert_own requires status='pending' for private profiles
      const { data: targetProfile } = await supabase
        .from('public_profiles')
        .select('is_private')
        .eq('id', followingId)
        .maybeSingle();
      const followStatus = targetProfile?.is_private ? 'pending' : 'accepted';

      const { error } = await supabase.from('follows').upsert(
        { follower_id: followerId, following_id: followingId, status: followStatus },
        { onConflict: 'follower_id,following_id', ignoreDuplicates: true }
      );
      if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to follow user') };
      return { ok: true };
    }

    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', followerId)
      .eq('following_id', followingId);

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to unfollow user') };
    return { ok: true };
  },

  async fetchFollowingIds(userId: string): Promise<ServiceResult<string[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('follows')
      .select('following_id')
      .eq('follower_id', userId);

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to load following list') };
    return { ok: true, data: (data ?? []).map((r) => r.following_id) };
  },

  async fetchFollowList(
    userId: string,
    kind: 'followers' | 'following',
    currentUserId?: string | null
  ): Promise<ServiceResult<UserProfile[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } =
      kind === 'followers'
        ? await supabase.from('follows').select('follower_id').eq('following_id', userId)
        : await supabase.from('follows').select('following_id').eq('follower_id', userId);

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to load list') };

    const ids = (data ?? []).map((row) =>
      'follower_id' in row ? row.follower_id : row.following_id
    );
    return this.fetchProfilesByIds(ids, currentUserId);
  },

  async fetchSettings(userId: string): Promise<ServiceResult<UserSettingsRow | null>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('user_settings')
      .select('*')
      .eq('user_id', userId)
      .maybeSingle();

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to load settings') };
    return { ok: true, data: data ?? null };
  },

  async updateSettings(
    userId: string,
    patch: Partial<Omit<UserSettingsRow, 'user_id' | 'created_at' | 'updated_at'>>
  ): Promise<ServiceResult<UserSettingsRow>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('user_settings')
      .upsert({ user_id: userId, ...patch }, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to save settings') };
    return { ok: true, data };
  },

  async fetchModerationList(
    userId: string,
    kind: 'blocked' | 'restricted' | 'hidden'
  ): Promise<ServiceResult<UserProfile[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    let ids: string[] = [];
    if (kind === 'blocked') {
      const { data, error } = await supabase
        .from('blocked_users')
        .select('blocked_id')
        .eq('blocker_id', userId);
      if (error) return { ok: false, ...formatSupabaseError(error) };
      ids = (data ?? []).map((r) => r.blocked_id);
    } else if (kind === 'restricted') {
      const { data, error } = await supabase
        .from('restricted_users')
        .select('restricted_id')
        .eq('user_id', userId);
      if (error) return { ok: false, ...formatSupabaseError(error) };
      ids = (data ?? []).map((r) => r.restricted_id);
    } else {
      const { data, error } = await supabase
        .from('hidden_profiles')
        .select('hidden_id')
        .eq('user_id', userId);
      if (error) return { ok: false, ...formatSupabaseError(error) };
      ids = (data ?? []).map((r) => r.hidden_id);
    }

    return this.fetchProfilesByIds(ids, userId);
  },

  async setModerationRelation(
    userId: string,
    targetUserId: string,
    kind: 'blocked' | 'restricted' | 'hidden',
    active: boolean
  ): Promise<ServiceResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    if (kind === 'blocked') {
      const { error } = active
        ? await supabase
            .from('blocked_users')
            .upsert({ blocker_id: userId, blocked_id: targetUserId }, { ignoreDuplicates: true })
        : await supabase
            .from('blocked_users')
            .delete()
            .eq('blocker_id', userId)
            .eq('blocked_id', targetUserId);
      if (error) return { ok: false, ...formatSupabaseError(error) };
      return { ok: true };
    }

    if (kind === 'restricted') {
      const { error } = active
        ? await supabase
            .from('restricted_users')
            .upsert({ user_id: userId, restricted_id: targetUserId }, { ignoreDuplicates: true })
        : await supabase
            .from('restricted_users')
            .delete()
            .eq('user_id', userId)
            .eq('restricted_id', targetUserId);
      if (error) return { ok: false, ...formatSupabaseError(error) };
      return { ok: true };
    }

    const { error } = active
      ? await supabase
          .from('hidden_profiles')
          .upsert({ user_id: userId, hidden_id: targetUserId }, { ignoreDuplicates: true })
      : await supabase
          .from('hidden_profiles')
          .delete()
          .eq('user_id', userId)
          .eq('hidden_id', targetUserId);
    if (error) return { ok: false, ...formatSupabaseError(error) };
    return { ok: true };
  },

  async deleteOwnAccount(params: {
    email?: string | null;
    password?: string;
    confirmUsername: string;
  }): Promise<ServiceResult<{ storageFilesRemoved: number }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const cleanPassword = params.password ?? '';
    if (params.email && cleanPassword) {
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: params.email.trim().toLowerCase(),
        password: cleanPassword,
      });
      if (reauthError) {
        return {
          ok: false,
          code: 'unauthorized',
          message: 'Неверный пароль. Подтверждение личности не пройдено.',
        };
      }
    }

    try {
      const { data, error } = await supabase.functions.invoke('delete-account', {
        body: {
          mode: 'self',
          confirmUsername: params.confirmUsername.trim().toLowerCase().replace(/^@+/, ''),
        },
      });
      if (error) {
        let message = 'Не удалось удалить аккаунт.';
        const errObj = error as { message?: string; context?: Response };
        if (errObj.context && typeof errObj.context.json === 'function') {
          try {
            const parsed = (await errObj.context.clone().json()) as {
              error?: string;
              message?: string;
            };
            if (typeof parsed?.error === 'string' && parsed.error.trim()) {
              message = parsed.error;
            } else if (typeof parsed?.message === 'string' && parsed.message.trim()) {
              message = parsed.message;
            }
          } catch {
            // Use fallback below
          }
        } else if (errObj.message) {
          message = /failed to send a request to the edge function/i.test(errObj.message)
            ? 'Серверная функция delete-account ещё не развёрнута в Supabase Edge Functions.'
            : errObj.message;
        }
        return { ok: false, code: 'request_failed', message };
      }

      const body = (data ?? {}) as {
        ok?: boolean;
        error?: string;
        storageFilesRemoved?: number;
      };
      if (!body.ok) {
        return {
          ok: false,
          code: 'request_failed',
          message: body.error || 'Не удалось удалить аккаунт.',
        };
      }

      return {
        ok: true,
        data: { storageFilesRemoved: Number(body.storageFilesRemoved ?? 0) },
      };
    } catch (err) {
      return { ok: false, ...formatSupabaseError(err, 'Ошибка сети при удалении аккаунта.') };
    }
  },
};
