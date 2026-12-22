import type { RealtimeChannel } from '@supabase/supabase-js';
import type { ActivityItem, UserProfile } from '../types';
import type { NotificationRow } from '../types/database';
import {
  formatSupabaseError,
  getSupabase,
  syncRealtimeAuth,
  type SupabaseRequestErrorCode,
} from './supabaseClient';
import { profileService } from './profileService';

export interface NotificationsResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export type RealtimeChannelStatus =
  | 'SUBSCRIBED'
  | 'TIMED_OUT'
  | 'CLOSED'
  | 'CHANNEL_ERROR';

export interface NotificationSubscribeOptions {
  accessToken?: string | null;
  force?: boolean;
}

// Single active subscription per session: prevents duplicate channels, mid-handshake
// churn (WS 1006), and attaching postgres_changes callbacks after subscribe().
let activeNotificationChannel: RealtimeChannel | null = null;
let activeNotificationUserId: string | null = null;
let activeNotificationUnsubscribe: (() => void) | null = null;
let notificationChannelSeq = 0;

function removeChannelSafely(channel: RealtimeChannel | null, label: string): void {
  const supabase = getSupabase();
  if (supabase && channel) {
    void supabase.removeChannel(channel).catch((err) => {
      console.warn(`[notificationsService] ${label} removeChannel failed:`, err);
    });
  }
}

function cleanupActiveNotificationChannel(): void {
  const prev = activeNotificationChannel;
  activeNotificationChannel = null;
  activeNotificationUserId = null;
  activeNotificationUnsubscribe = null;
  removeChannelSafely(prev, 'cleanup');
}

function mapNotificationRow(row: NotificationRow): ActivityItem {
  const validType =
    row.type === 'follows' ||
    row.type === 'replies' ||
    row.type === 'mentions' ||
    row.type === 'reposts' ||
    row.type === 'likes'
      ? row.type
      : 'mentions';
  return {
    id: row.id,
    type: validType,
    actorId: row.actor_id,
    targetPostId: row.target_post_id || undefined,
    snippet: row.snippet || undefined,
    createdAt: row.created_at,
    isRead: Boolean(row.is_read),
  };
}

export const notificationsService = {
  async fetchNotifications(
    recipientId: string,
    limit = 50
  ): Promise<NotificationsResult<{ items: ActivityItem[]; users: UserProfile[] }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .eq('recipient_id', recipientId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      console.error('[notificationsService.fetchNotifications]', error);
      return { ok: false, ...formatSupabaseError(error, 'Failed to load notifications') };
    }

    const rows = (data ?? []) as NotificationRow[];
    const actorIds = Array.from(new Set(rows.map((r) => r.actor_id)));
    const profilesRes = await profileService.fetchProfilesByIds(actorIds, recipientId);

    return {
      ok: true,
      data: {
        items: rows.map(mapNotificationRow),
        users: profilesRes.data ?? [],
      },
    };
  },

  async markRead(notificationId: string): Promise<NotificationsResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('id', notificationId);

    if (error) {
      console.error('[notificationsService.markRead]', error);
      return { ok: false, ...formatSupabaseError(error, 'Failed to mark read') };
    }
    return { ok: true };
  },

  async markAllRead(recipientId: string): Promise<NotificationsResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('recipient_id', recipientId)
      .eq('is_read', false);

    if (error) {
      console.error('[notificationsService.markAllRead]', error);
      return { ok: false, ...formatSupabaseError(error, 'Failed to mark all read') };
    }
    return { ok: true };
  },

  isSubscribedFor(recipientId: string): boolean {
    if (!recipientId || activeNotificationUserId !== recipientId || !activeNotificationChannel) {
      return false;
    }
    const state = activeNotificationChannel.state;
    return state === 'joined' || state === 'joining';
  },

  unsubscribeAll(): void {
    cleanupActiveNotificationChannel();
  },

  /**
   * Maintains exactly ONE controlled RealtimeChannel for notifications per active session.
   * - Reuses healthy joined/joining channel for the same user (unless force=true).
   * - Syncs current JWT to Realtime WebSocket before subscribing.
   * - Always uses a unique sequenced topic so a stale channel is never reused.
   * - Registers ALL postgres_changes handlers strictly BEFORE calling .subscribe().
   * - Ignores status callbacks emitted by superseded/cleaned-up channels.
   */
  subscribeToNotifications(
    recipientId: string,
    onNew: (item: ActivityItem, actor?: UserProfile) => void,
    onStatus?: (status: RealtimeChannelStatus, err?: Error) => void,
    options?: NotificationSubscribeOptions
  ): () => void {
    const supabase = getSupabase();
    if (!supabase || !recipientId) return () => {};

    // Deduplicate: keep healthy subscription alive instead of causing WS 1006 churn
    if (!options?.force && this.isSubscribedFor(recipientId) && activeNotificationUnsubscribe) {
      syncRealtimeAuth(options?.accessToken);
      return activeNotificationUnsubscribe;
    }

    // Ensure WebSocket authenticates with the active session JWT
    syncRealtimeAuth(options?.accessToken);

    // Tear down any prior channel before creating a fresh instance
    cleanupActiveNotificationChannel();

    const seq = ++notificationChannelSeq;
    const topic = `notifications:${recipientId}:${seq}`;
    const channel = supabase.channel(topic);

    activeNotificationChannel = channel;
    activeNotificationUserId = recipientId;

    // 1. Register ALL postgres_changes listeners strictly BEFORE .subscribe()
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'notifications',
        filter: `recipient_id=eq.${recipientId}`,
      },
      async (payload) => {
        try {
          if (activeNotificationChannel !== channel || activeNotificationUserId !== recipientId) {
            return;
          }
          const row = payload.new as NotificationRow;
          if (!row?.id || row.recipient_id !== recipientId) return;
          const actorRes = await profileService.fetchProfileById(row.actor_id, recipientId);
          if (activeNotificationChannel !== channel || activeNotificationUserId !== recipientId) {
            return;
          }
          onNew(mapNotificationRow(row), actorRes.data);
        } catch (err) {
          console.error('[notificationsService] realtime payload error:', err);
        }
      }
    );

    const unsubscribe = () => {
      if (activeNotificationChannel !== channel) return;
      activeNotificationChannel = null;
      activeNotificationUserId = null;
      activeNotificationUnsubscribe = null;
      removeChannelSafely(channel, 'unsubscribe');
    };
    activeNotificationUnsubscribe = unsubscribe;

    // 2. Call .subscribe() strictly AFTER all .on() handlers are attached
    try {
      channel.subscribe((status, err) => {
        // Ignore events from channels that have already been replaced or torn down
        if (activeNotificationChannel !== channel || activeNotificationUserId !== recipientId) {
          return;
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`[notificationsService] channel ${topic} status=${status}`, err);
        }
        onStatus?.(status as RealtimeChannelStatus, err);
      });
    } catch (err) {
      console.error('[notificationsService] subscribe failed:', err);
      if (activeNotificationChannel === channel) {
        activeNotificationChannel = null;
        activeNotificationUserId = null;
        activeNotificationUnsubscribe = null;
      }
      removeChannelSafely(channel, 'subscribe-catch');
      onStatus?.('CHANNEL_ERROR', err instanceof Error ? err : new Error(String(err)));
    }

    return unsubscribe;
  },
};
