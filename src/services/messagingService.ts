import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Conversation, MessageAttachmentItem, MessageItem, UserProfile } from '../types';
import type { MessageAttachmentRow, MessageRow } from '../types/database';
import {
  formatSupabaseError,
  getSupabase,
  syncRealtimeAuth,
  type SupabaseRequestErrorCode,
} from './supabaseClient';
import type { RealtimeChannelStatus } from './notificationsService';
import { profileService } from './profileService';
import { storageService } from './storageService';

let activeConvChannel: RealtimeChannel | null = null;
let activeConvId: string | null = null;
let activeConvUnsubscribe: (() => void) | null = null;

let activeConvListChannel: RealtimeChannel | null = null;
let activeConvListUserId: string | null = null;
let activeConvListUnsubscribe: (() => void) | null = null;

let messagingChannelSeq = 0;

function removeChannelSafely(channel: RealtimeChannel | null, label: string): void {
  const supabase = getSupabase();
  if (supabase && channel) {
    void supabase.removeChannel(channel).catch((err) => {
      console.warn(`[messagingService] ${label} removeChannel failed:`, err);
    });
  }
}

function cleanupConvChannel(): void {
  const prev = activeConvChannel;
  activeConvChannel = null;
  activeConvId = null;
  activeConvUnsubscribe = null;
  removeChannelSafely(prev, 'conversation');
}

function cleanupConvListChannel(): void {
  const prev = activeConvListChannel;
  activeConvListChannel = null;
  activeConvListUserId = null;
  activeConvListUnsubscribe = null;
  removeChannelSafely(prev, 'conv-members');
}

export interface MessagingResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export interface MessagingSubscribeOptions {
  accessToken?: string | null;
  force?: boolean;
  onStatus?: (status: RealtimeChannelStatus, err?: Error) => void;
}

async function hydrateAttachments(rows: MessageAttachmentRow[]): Promise<Map<string, MessageAttachmentItem[]>> {
  const result = new Map<string, MessageAttachmentItem[]>();
  if (rows.length === 0) return result;

  const signedPairs = await Promise.all(
    rows.map(async (row) => {
      const signedUrl = await storageService.getSignedMessageMediaUrl(row.storage_path);
      return {
        messageId: row.message_id,
        item: {
          id: row.id,
          storagePath: row.storage_path,
          mediaType: row.media_type,
          url: signedUrl ?? '',
          mimeType: row.mime_type ?? undefined,
          sizeBytes: row.size_bytes ?? undefined,
          width: row.width ?? undefined,
          height: row.height ?? undefined,
        } satisfies MessageAttachmentItem,
      };
    })
  );

  for (const pair of signedPairs) {
    const arr = result.get(pair.messageId) ?? [];
    arr.push(pair.item);
    result.set(pair.messageId, arr);
  }
  return result;
}

function mapMessageRow(row: MessageRow, attachments?: MessageAttachmentItem[]): MessageItem {
  return {
    id: row.id,
    senderId: row.sender_id,
    text: row.body,
    createdAt: row.created_at,
    attachments: attachments && attachments.length > 0 ? attachments : undefined,
  };
}

export const messagingService = {
  unsubscribeAll(): void {
    cleanupConvChannel();
    cleanupConvListChannel();
  },

  isSubscribedToConversationsListFor(userId: string): boolean {
    if (!userId || activeConvListUserId !== userId || !activeConvListChannel) {
      return false;
    }
    const state = activeConvListChannel.state;
    return state === 'joined' || state === 'joining';
  },

  async fetchConversations(
    currentUserId: string
  ): Promise<MessagingResult<{ conversations: Conversation[]; users: UserProfile[] }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data: myMemberships, error: memErr } = await supabase
      .from('conversation_members')
      .select('conversation_id,folder,unread_count')
      .eq('user_id', currentUserId);

    if (memErr) {
      return { ok: false, ...formatSupabaseError(memErr, 'Failed to load conversations') };
    }

    const convIds = (myMemberships ?? []).map((m) => m.conversation_id);
    if (convIds.length === 0) {
      return { ok: true, data: { conversations: [], users: [] } };
    }

    const [convsRes, allMembersRes] = await Promise.all([
      supabase
        .from('conversations')
        .select('*')
        .in('id', convIds)
        .order('last_message_at', { ascending: false, nullsFirst: false }),
      supabase
        .from('conversation_members')
        .select('conversation_id,user_id')
        .in('conversation_id', convIds),
    ]);

    if (convsRes.error) {
      return { ok: false, ...formatSupabaseError(convsRes.error, 'Failed to load conversations') };
    }

    const membersByConv = new Map<string, string[]>();
    const otherUserIds = new Set<string>();
    for (const m of allMembersRes.data ?? []) {
      const list = membersByConv.get(m.conversation_id) ?? [];
      list.push(m.user_id);
      membersByConv.set(m.conversation_id, list);
      if (m.user_id !== currentUserId) otherUserIds.add(m.user_id);
    }

    const profilesRes = await profileService.fetchProfilesByIds(
      Array.from(otherUserIds),
      currentUserId
    );
    const membershipByConv = new Map((myMemberships ?? []).map((m) => [m.conversation_id, m]));

    const conversations: Conversation[] = (convsRes.data ?? []).map((c) => {
      const myMem = membershipByConv.get(c.id);
      const participants = membersByConv.get(c.id) ?? [];
      const otherId = participants.find((id) => id !== currentUserId) ?? currentUserId;
      return {
        id: c.id,
        participantId: otherId,
        participantIds: participants,
        folder: myMem?.folder === 'requests' ? 'requests' : 'inbox',
        unreadCount: Number(myMem?.unread_count ?? 0) || 0,
        updatedAt: c.last_message_at || c.updated_at,
        lastMessagePreview: c.last_message_preview || undefined,
        isGroup: Boolean(c.is_group),
        title: c.title || undefined,
        messages: [],
      };
    });

    return {
      ok: true,
      data: {
        conversations,
        users: profilesRes.data ?? [],
      },
    };
  },

  async fetchMessages(
    conversationId: string,
    limit = 60
  ): Promise<MessagingResult<MessageItem[]>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .is('deleted_at', null)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to load messages') };
    }

    const rows = (data ?? []) as MessageRow[];
    if (rows.length === 0) return { ok: true, data: [] };

    const { data: attRows } = await supabase
      .from('message_attachments')
      .select('*')
      .in(
        'message_id',
        rows.map((r) => r.id)
      );

    const attMap = await hydrateAttachments((attRows ?? []) as MessageAttachmentRow[]);
    return {
      ok: true,
      data: rows.map((row) => mapMessageRow(row, attMap.get(row.id))),
    };
  },

  async getOrCreateDirect(targetUserId: string): Promise<MessagingResult<string>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { data, error } = await supabase.rpc('get_or_create_direct_conversation', {
      target_user_id: targetUserId,
    });
    if (error || !data) {
      return { ok: false, ...formatSupabaseError(error, 'Failed to open conversation') };
    }
    return { ok: true, data: String(data) };
  },

  async sendMessage(params: {
    conversationId: string;
    senderId: string;
    text: string;
    attachment?: File | null;
    sharedPostId?: string;
  }): Promise<MessagingResult<MessageItem>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const body = params.text.trim();
    if (!body && !params.attachment && !params.sharedPostId) {
      return { ok: false, code: 'validation_error', message: 'Message cannot be empty' };
    }

    const { data: msgRow, error: msgErr } = await supabase
      .from('messages')
      .insert({
        conversation_id: params.conversationId,
        sender_id: params.senderId,
        body,
        shared_post_id: params.sharedPostId ?? null,
      })
      .select('*')
      .single();

    if (msgErr || !msgRow) {
      return { ok: false, ...formatSupabaseError(msgErr, 'Failed to send message') };
    }

    const attachments: MessageAttachmentItem[] = [];
    if (params.attachment) {
      const upload = await storageService.uploadMessageMedia(
        params.conversationId,
        params.senderId,
        params.attachment
      );
      if (!upload.ok || !upload.data) {
        if (!body && !params.sharedPostId) {
          await supabase
            .from('messages')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', msgRow.id);
        }
        return {
          ok: false,
          code: upload.code,
          message: upload.message || 'Attachment upload failed',
        };
      }

      const { data: attRow, error: attErr } = await supabase
        .from('message_attachments')
        .insert({
          message_id: msgRow.id,
          storage_bucket: upload.data.bucket,
          storage_path: upload.data.path,
          media_type: upload.data.mediaType,
          mime_type: upload.data.mimeType,
          size_bytes: upload.data.sizeBytes,
          width: upload.data.width ?? null,
          height: upload.data.height ?? null,
        })
        .select('*')
        .single();

      if (attErr) {
        if (!body && !params.sharedPostId) {
          await supabase
            .from('messages')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', msgRow.id);
        }
        return { ok: false, ...formatSupabaseError(attErr, 'Failed to save attachment') };
      }

      attachments.push({
        id: attRow.id,
        storagePath: attRow.storage_path,
        mediaType: attRow.media_type,
        url: upload.data.publicUrl,
        mimeType: attRow.mime_type ?? undefined,
        sizeBytes: attRow.size_bytes ?? undefined,
        width: attRow.width ?? undefined,
        height: attRow.height ?? undefined,
      });
    }

    return { ok: true, data: mapMessageRow(msgRow as MessageRow, attachments) };
  },

  async markConversationRead(conversationId: string): Promise<MessagingResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const { error } = await supabase.rpc('mark_conversation_read', { conv_id: conversationId });
    if (error) return { ok: false, ...formatSupabaseError(error, 'Failed to mark read') };
    return { ok: true };
  },

  subscribeToConversation(
    conversationId: string,
    onNewMessage: (msg: MessageItem) => void,
    options?: MessagingSubscribeOptions
  ): () => void {
    const supabase = getSupabase();
    if (!supabase || !conversationId) return () => {};

    if (
      !options?.force &&
      activeConvId === conversationId &&
      activeConvChannel &&
      (activeConvChannel.state === 'joined' || activeConvChannel.state === 'joining') &&
      activeConvUnsubscribe
    ) {
      syncRealtimeAuth(options?.accessToken);
      return activeConvUnsubscribe;
    }

    syncRealtimeAuth(options?.accessToken);
    cleanupConvChannel();

    const seq = ++messagingChannelSeq;
    const topic = `messages:${conversationId}:${seq}`;
    const channel = supabase.channel(topic);
    activeConvChannel = channel;
    activeConvId = conversationId;

    // Register ALL postgres_changes handlers strictly BEFORE .subscribe()
    channel.on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      async (payload) => {
        try {
          if (activeConvChannel !== channel || activeConvId !== conversationId) return;
          const row = payload.new as MessageRow;
          if (!row?.id || row.conversation_id !== conversationId) return;
          const { data: attRows } = await supabase
            .from('message_attachments')
            .select('*')
            .eq('message_id', row.id);
          const attMap = await hydrateAttachments((attRows ?? []) as MessageAttachmentRow[]);
          if (activeConvChannel !== channel || activeConvId !== conversationId) return;
          onNewMessage(mapMessageRow(row, attMap.get(row.id)));
        } catch (err) {
          console.error('[messagingService] conversation realtime payload error:', err);
        }
      }
    );

    const unsubscribe = () => {
      if (activeConvChannel !== channel) return;
      activeConvChannel = null;
      activeConvId = null;
      activeConvUnsubscribe = null;
      removeChannelSafely(channel, 'conversation-cleanup');
    };
    activeConvUnsubscribe = unsubscribe;

    try {
      channel.subscribe((status, err) => {
        if (activeConvChannel !== channel || activeConvId !== conversationId) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`[messagingService] channel ${topic} status=${status}`, err);
        }
        options?.onStatus?.(status as RealtimeChannelStatus, err);
      });
    } catch (err) {
      console.error('[messagingService] conversation subscribe failed:', err);
      if (activeConvChannel === channel) {
        activeConvChannel = null;
        activeConvId = null;
        activeConvUnsubscribe = null;
      }
      removeChannelSafely(channel, 'conversation-init');
      options?.onStatus?.('CHANNEL_ERROR', err instanceof Error ? err : new Error(String(err)));
    }

    return unsubscribe;
  },

  subscribeToConversationsList(
    currentUserId: string,
    onUpdate: () => void,
    options?: MessagingSubscribeOptions
  ): () => void {
    const supabase = getSupabase();
    if (!supabase || !currentUserId) return () => {};

    if (
      !options?.force &&
      this.isSubscribedToConversationsListFor(currentUserId) &&
      activeConvListUnsubscribe
    ) {
      syncRealtimeAuth(options?.accessToken);
      return activeConvListUnsubscribe;
    }

    syncRealtimeAuth(options?.accessToken);
    cleanupConvListChannel();

    const seq = ++messagingChannelSeq;
    const topic = `conv-members:${currentUserId}:${seq}`;
    const channel = supabase.channel(topic);
    activeConvListChannel = channel;
    activeConvListUserId = currentUserId;

    // Register ALL postgres_changes handlers strictly BEFORE .subscribe()
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversation_members',
        filter: `user_id=eq.${currentUserId}`,
      },
      () => {
        try {
          if (activeConvListChannel !== channel || activeConvListUserId !== currentUserId) return;
          onUpdate();
        } catch (err) {
          console.error('[messagingService] conv-members callback error:', err);
        }
      }
    );

    const unsubscribe = () => {
      if (activeConvListChannel !== channel) return;
      activeConvListChannel = null;
      activeConvListUserId = null;
      activeConvListUnsubscribe = null;
      removeChannelSafely(channel, 'conv-members-cleanup');
    };
    activeConvListUnsubscribe = unsubscribe;

    try {
      channel.subscribe((status, err) => {
        if (activeConvListChannel !== channel || activeConvListUserId !== currentUserId) return;
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn(`[messagingService] channel ${topic} status=${status}`, err);
        }
        options?.onStatus?.(status as RealtimeChannelStatus, err);
      });
    } catch (err) {
      console.error('[messagingService] conv-members subscribe failed:', err);
      if (activeConvListChannel === channel) {
        activeConvListChannel = null;
        activeConvListUserId = null;
        activeConvListUnsubscribe = null;
      }
      removeChannelSafely(channel, 'conv-members-init');
      options?.onStatus?.('CHANNEL_ERROR', err instanceof Error ? err : new Error(String(err)));
    }

    return unsubscribe;
  },
};
