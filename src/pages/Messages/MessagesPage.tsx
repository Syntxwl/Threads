import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Info,
  Loader2,
  Plus,
  Search,
  Send,
  Smile,
  SquarePen,
  X,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { VerifiedBadge } from '../../components/icons/VerifiedBadge';
import { Button } from '../../components/buttons/Button';
import { Modal } from '../../components/ui/Modal';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { messagingService } from '../../services/messagingService';
import { profileService } from '../../services/profileService';
import { validateMessageMediaFile } from '../../services/storageService';
import { formatFullDateTime, formatMessageTime, formatPostDate } from '../../utils/dateFormat';

type MobileFilterTab = 'inbox' | 'live' | 'requests';

export const MessagesPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [folder, setFolder] = useState<'inbox' | 'requests'>('inbox');
  const [mobileFilter, setMobileFilter] = useState<MobileFilterTab>('inbox');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [bannerVisible, setBannerVisible] = useState(true);
  const [draft, setDraft] = useState('');
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messagesError, setMessagesError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [startingChatId, setStartingChatId] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );

  const navigate = useNavigate();
  const vv = useVisualViewport();
  const conversations = useAppStore((s) => s.conversations);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const setConversations = useAppStore((s) => s.setConversations);
  const setConversationMessages = useAppStore((s) => s.setConversationMessages);
  const appendMessage = useAppStore((s) => s.appendMessage);
  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale, formatFollowers } = useTranslation();
  const isRu = locale === 'ru';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleChange = () => setIsMobile(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const selectedChatId = searchParams.get('chat');

  const filteredConversations = useMemo(
    () => conversations.filter((c) => c.folder === folder),
    [conversations, folder]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedChatId) ?? null,
    [conversations, selectedChatId]
  );

  const activeParticipant = activeConversation
    ? users.find((u) => u.id === activeConversation.participantId)
    : undefined;

  useEffect(() => {
    if (activeConversation && activeConversation.folder !== folder) {
      setFolder(activeConversation.folder);
    }
    if (activeConversation && mobileFilter !== activeConversation.folder) {
      setMobileFilter(activeConversation.folder);
    }
  }, [activeConversation, folder, mobileFilter]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const mobileFilteredConversations = useMemo(() => {
    if (mobileFilter === 'live') return [];
    return conversations.filter((c) => {
      if (c.folder !== mobileFilter) return false;
      if (unreadOnly && c.unreadCount <= 0) return false;
      if (!normalizedQuery) return true;
      const participant = users.find((u) => u.id === c.participantId);
      const lastMsg = c.messages[c.messages.length - 1];
      return Boolean(
        participant?.username.toLowerCase().includes(normalizedQuery) ||
          participant?.displayName.toLowerCase().includes(normalizedQuery) ||
          lastMsg?.text.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [conversations, mobileFilter, unreadOnly, normalizedQuery, users]);

  const otherUsers = useMemo(
    () => users.filter((u) => u.id !== currentUserId),
    [users, currentUserId]
  );

  const recommendedUsers = useMemo(() => {
    return otherUsers.filter((u) => {
      if (dismissedIds.includes(u.id)) return false;
      if (!normalizedQuery) return true;
      return (
        u.username.toLowerCase().includes(normalizedQuery) ||
        u.displayName.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [otherUsers, dismissedIds, normalizedQuery]);

  // Load real conversations & suggested profiles when connected
  useEffect(() => {
    if (!isBackendConnected || !currentUserId) return;
    let active = true;
    setLoadingConversations(true);
    Promise.all([
      messagingService.fetchConversations(currentUserId),
      profileService.fetchSuggestedProfiles(currentUserId, 25),
    ])
      .then(([convRes, suggestedRes]) => {
        if (!active) return;
        const usersToMerge = [
          ...(convRes.ok && convRes.data ? convRes.data.users : []),
          ...(suggestedRes.ok && suggestedRes.data ? suggestedRes.data : []),
        ];
        if (usersToMerge.length > 0) upsertUsers(usersToMerge);
        if (convRes.ok && convRes.data) {
          setConversations(convRes.data.conversations);
        }
      })
      .finally(() => {
        if (active) setLoadingConversations(false);
      });
    return () => {
      active = false;
    };
  }, [isBackendConnected, currentUserId, upsertUsers, setConversations]);

  // Load messages, mark read, and subscribe to Realtime for the active conversation
  useEffect(() => {
    if (!selectedChatId || !isBackendConnected || !currentUserId) return;
    let active = true;
    setLoadingMessages(true);
    setMessagesError(null);

    messagingService
      .fetchMessages(selectedChatId)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setConversationMessages(selectedChatId, res.data);
          void messagingService.markConversationRead(selectedChatId);
        } else {
          setMessagesError(res.message || (isRu ? 'Не удалось загрузить сообщения' : 'Failed to load messages'));
        }
      })
      .finally(() => {
        if (active) setLoadingMessages(false);
      });

    const unsubscribe = messagingService.subscribeToConversation(selectedChatId, (msg) => {
      appendMessage(selectedChatId, msg);
      if (msg.senderId !== currentUserId) {
        void messagingService.markConversationRead(selectedChatId);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [selectedChatId, isBackendConnected, currentUserId, setConversationMessages, appendMessage, isRu]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (activeConversation?.messages.length) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeConversation?.messages.length, selectedChatId]);

  // Clean up object URL for selected attachment preview
  useEffect(() => {
    return () => {
      if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    };
  }, [filePreviewUrl]);

  const handleSelectChat = (id: string) => {
    setSearchParams({ chat: id }, { replace: true });
  };

  const handleStartDirectWithUser = async (userId: string) => {
    const existing = conversations.find((c) => c.participantId === userId);
    if (existing) {
      handleSelectChat(existing.id);
      return;
    }
    if (!isBackendConnected || !currentUserId) {
      pushToast(t.backend.unavailableAction);
      return;
    }
    if (startingChatId) return;
    setStartingChatId(userId);
    try {
      const res = await messagingService.getOrCreateDirect(userId);
      if (!res.ok || !res.data) {
        pushToast(res.message || t.backend.unavailableAction);
        return;
      }
      const listRes = await messagingService.fetchConversations(currentUserId);
      if (listRes.ok && listRes.data) {
        if (listRes.data.users.length > 0) upsertUsers(listRes.data.users);
        setConversations(listRes.data.conversations);
      }
      handleSelectChat(res.data);
    } finally {
      setStartingChatId(null);
    }
  };

  const handleDismissRecommendation = (userId: string) => {
    setDismissedIds((prev) => (prev.includes(userId) ? prev : [...prev, userId]));
  };

  const clearSelectedFile = () => {
    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    setSelectedFile(null);
    setFilePreviewUrl(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = validateMessageMediaFile(file);
    if (!check.valid) {
      pushToast(
        check.reason === 'size'
          ? isRu
            ? 'Максимальный размер вложения — 20 МБ'
            : 'Attachment limit is 20 MB'
          : isRu
          ? 'Поддерживаются фото, видео и аудио (JPG, PNG, WebP, GIF, MP4, WebM, MOV, MP3, M4A, OGG)'
          : 'Supported formats: JPG, PNG, WebP, GIF, MP4, WebM, MOV, MP3, M4A, OGG'
      );
      e.target.value = '';
      return;
    }
    if (filePreviewUrl) URL.revokeObjectURL(filePreviewUrl);
    setSelectedFile(file);
    setFilePreviewUrl(check.mediaType === 'image' || check.mediaType === 'video' ? URL.createObjectURL(file) : null);
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isBackendConnected || !currentUserId || !activeConversation) {
      pushToast(t.backend.unavailableAction);
      return;
    }
    if ((!draft.trim() && !selectedFile) || sending) return;

    setSending(true);
    try {
      const res = await messagingService.sendMessage({
        conversationId: activeConversation.id,
        senderId: currentUserId,
        text: draft,
        attachment: selectedFile,
      });
      if (!res.ok || !res.data) {
        pushToast(res.message || (isRu ? 'Не удалось отправить сообщение' : 'Failed to send message'));
        return;
      }
      appendMessage(activeConversation.id, res.data);
      setDraft('');
      clearSelectedFile();
    } finally {
      setSending(false);
    }
  };

  const isMobileKeyboardChat = Boolean(isMobile && activeConversation && vv.isKeyboardOpen && vv.height > 0);
  const rootStyle: React.CSSProperties | undefined = isMobileKeyboardChat
    ? { top: `${vv.offsetTop}px`, height: `${vv.height}px` }
    : undefined;

  return (
    <div
      style={rootStyle}
      className={
        activeConversation
          ? 'fixed inset-0 z-30 flex flex-col md:static md:z-auto md:h-screen md:flex-row bg-[var(--background)]'
          : 'flex-1 w-full md:flex-none md:h-screen flex bg-[var(--background)]'
      }
    >
      {/* Mobile Direct List View (reconstructed from Reference C) */}
      <section
        className={`w-full flex-col min-w-0 bg-[var(--background)] ${
          activeConversation ? 'hidden' : 'flex md:hidden'
        }`}
      >
        {/* Top Header: large bold title + compose icon */}
        <header className="pt-safe px-4">
          <div className="pt-2.5 pb-3 flex items-center justify-between gap-3">
            <h1 className="text-[31px] font-bold tracking-[-0.025em] leading-[1.1] text-[#101010] dark:text-[#f5f5f7]">
              {t.messages.title}
            </h1>
            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              aria-label={t.messages.newMessage}
              title={t.messages.newMessage}
              className="w-10 h-10 -mr-1.5 rounded-full flex items-center justify-center text-[#101010] dark:text-[#f5f5f7] active:bg-black/5 dark:active:bg-white/10 transition-colors cursor-pointer shrink-0"
            >
              <SquarePen className="w-[24px] h-[24px]" strokeWidth={1.9} />
            </button>
          </div>
        </header>

        {/* Rounded Search Bar */}
        <div className="px-4 pb-3.5">
          <div className="h-[42px] px-3.5 rounded-[14px] bg-[#efefef] dark:bg-[#1c1c1e] flex items-center gap-2.5 focus-within:ring-1 focus-within:ring-black/15 dark:focus-within:ring-white/20">
            <Search
              className="w-[18px] h-[18px] text-[#777777] dark:text-[#78787c] shrink-0"
              strokeWidth={2}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t.messages.searchPlaceholder}
              aria-label={t.messages.searchPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[16px] leading-none text-[#101010] dark:text-[#f5f5f7] placeholder:text-[#777777] dark:placeholder:text-[#78787c] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={t.common.close}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[#777777] dark:text-[#8e8e93] active:bg-black/10 dark:active:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" strokeWidth={2.2} />
              </button>
            )}
          </div>
        </div>

        {/* Horizontal Filter Pills */}
        <div className="px-4 pb-5 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setUnreadOnly((prev) => !prev)}
            aria-label={t.messages.filterUnread}
            aria-pressed={unreadOnly}
            className={`h-[38px] min-w-[50px] px-3.5 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
              unreadOnly
                ? 'bg-[#101010] text-white dark:bg-[#f5f5f7] dark:text-[#101010]'
                : 'bg-[#efefef] text-[#101010] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
            }`}
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              aria-hidden="true"
            >
              <rect x="2.25" y="4.25" width="13.5" height="1.9" rx="0.95" fill="currentColor" />
              <rect x="4.5" y="8.25" width="9" height="1.9" rx="0.95" fill="currentColor" />
              <rect x="6.75" y="12.25" width="4.5" height="1.9" rx="0.95" fill="currentColor" />
            </svg>
          </button>

          {(
            [
              { id: 'inbox', label: t.messages.inbox },
              { id: 'live', label: t.messages.liveChats },
              { id: 'requests', label: t.messages.requests },
            ] as const
          ).map((pill) => {
            const active = mobileFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => {
                  setMobileFilter(pill.id);
                  if (pill.id === 'inbox' || pill.id === 'requests') {
                    setFolder(pill.id);
                  }
                }}
                className={`h-[38px] px-[18px] rounded-full text-[15px] font-semibold leading-none whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#101010] text-white dark:bg-[#f5f5f7] dark:text-[#101010]'
                    : 'bg-[#efefef] text-[#101010] dark:bg-[#1c1c1e] dark:text-[#f5f5f7]'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>

        {/* Conversations List OR Reference C Empty State */}
        {mobileFilteredConversations.length > 0 ? (
          <div className="px-2 pb-5 space-y-0.5">
            {mobileFilteredConversations.map((conv) => {
              const user = users.find((u) => u.id === conv.participantId);
              if (!user) return null;
              const lastMsg = conv.messages[conv.messages.length - 1];
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelectChat(conv.id)}
                  className="w-full px-2.5 py-2.5 rounded-[14px] flex items-center gap-3 text-left active:bg-black/5 dark:active:bg-white/10 transition-colors cursor-pointer"
                >
                  <Avatar
                    user={user}
                    size="lg"
                    className="[&>div]:w-[46px] [&>div]:h-[46px]"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[15.5px] font-semibold text-[#101010] dark:text-[#f5f5f7] truncate inline-flex items-center gap-1">
                        <span className="truncate">{user.username}</span>
                        {user.verified && <VerifiedBadge size={13} />}
                      </span>
                      <span
                        title={formatFullDateTime(conv.updatedAt, isRu ? 'ru' : 'en') || undefined}
                        className="text-[12.5px] text-[#777777] dark:text-[#8e8e93] shrink-0 tabular-nums"
                      >
                        {formatPostDate(conv.updatedAt, isRu ? 'ru' : 'en')}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[14.5px] text-[#777777] dark:text-[#8e8e93] truncate">
                        {lastMsg ? lastMsg.text : conv.lastMessagePreview || user.displayName}
                      </p>
                      {conv.unreadCount > 0 && (
                        <span className="w-2.5 h-2.5 rounded-full bg-[var(--accent)] shrink-0" />
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="px-4 pt-3 pb-7 flex flex-col items-center text-center">
            <div className="w-[64px] h-[64px] rounded-full bg-[#ebebed] dark:bg-[#1e1e20] flex items-center justify-center mb-6">
              <svg
                width="28"
                height="28"
                viewBox="0 0 28 28"
                fill="none"
                aria-hidden="true"
                className="text-[#5e5e62] dark:text-[#8e8e93]"
              >
                <rect x="3.5" y="6.25" width="21" height="15.5" rx="4.2" fill="currentColor" />
                <path
                  d="M6.25 9.25L13.1 14.35C13.63 14.75 14.37 14.75 14.9 14.35L21.75 9.25"
                  stroke="currentColor"
                  strokeWidth="0"
                />
                <path
                  d="M6.8 9.4L13.25 14.15C13.69 14.48 14.31 14.48 14.75 14.15L21.2 9.4"
                  className="stroke-[#ebebed] dark:stroke-[#1e1e20]"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            <h2 className="text-[22px] font-bold tracking-[-0.02em] leading-[1.22] text-[#101010] dark:text-[#f5f5f7] max-w-[330px]">
              {mobileFilter === 'live' ? t.messages.emptyLiveChats : t.messages.emptyDirectTitle}
            </h2>

            <p className="mt-2.5 text-[15.5px] leading-[1.36] text-[#777777] dark:text-[#8e8e93] max-w-[320px]">
              {t.messages.emptyDirectSub}
            </p>

            <button
              type="button"
              onClick={() => setNewChatOpen(true)}
              className="mt-6 w-full h-[50px] rounded-[14px] bg-[#101010] text-white dark:bg-[#f5f5f7] dark:text-[#101010] text-[16px] font-semibold flex items-center justify-center active:opacity-85 transition-opacity cursor-pointer"
            >
              {t.messages.sendMessageBtn}
            </button>
          </div>
        )}

        {/* Divider & Recommendations Section (real users from store only) */}
        <div className="border-t border-[var(--border)] px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+82px)]">
          <h3 className="text-[17px] font-semibold text-[#777777] dark:text-[#8e8e93] mb-3.5">
            {t.messages.recommendations}
          </h3>

          {recommendedUsers.length === 0 ? (
            <p className="py-4 text-[14.5px] leading-relaxed text-[#777777] dark:text-[#8e8e93]">
              {normalizedQuery ? t.search.noResults : t.messages.noRecipients}
            </p>
          ) : (
            <div className="space-y-3">
              {recommendedUsers.map((user) => (
                <div key={user.id} className="flex items-center justify-between gap-3 py-1">
                  <button
                    type="button"
                    onClick={() => navigate(`/u/${user.username}`)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <Avatar
                      user={user}
                      size="lg"
                      className="[&>div]:w-[46px] [&>div]:h-[46px]"
                    />
                    <div className="min-w-0">
                      <p className="text-[15.5px] font-semibold text-[#101010] dark:text-[#f5f5f7] truncate inline-flex items-center gap-1 max-w-full">
                        <span className="truncate">{user.username}</span>
                        {user.verified && <VerifiedBadge size={13} />}
                      </p>
                      <p className="text-[14.5px] text-[#777777] dark:text-[#8e8e93] truncate">
                        {user.displayName}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartDirectWithUser(user.id)}
                      className="h-[38px] px-[18px] rounded-[12px] bg-[#101010] text-white dark:bg-[#f5f5f7] dark:text-[#101010] text-[15px] font-semibold active:opacity-85 transition-opacity cursor-pointer"
                    >
                      {t.messages.messageAction}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissRecommendation(user.id)}
                      aria-label={t.common.close}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#8e8e93] active:bg-black/5 dark:active:bg-white/10 transition-colors cursor-pointer"
                    >
                      <X className="w-[18px] h-[18px]" strokeWidth={1.8} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Desktop Left Panel (unchanged) */}
      <section className="hidden md:flex md:w-[340px] lg:w-[360px] shrink-0 border-r border-[var(--border)] flex-col bg-[var(--background)]">
        {/* Header: Сообщения + Compose Icon */}
        <div className="h-[60px] px-5 flex items-center justify-between shrink-0">
          <h1 className="text-[19px] font-bold text-[var(--foreground)]">
            {t.messages.title}
          </h1>
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            aria-label={t.messages.newMessage}
            title={t.messages.newMessage}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <SquarePen className="w-[18px] h-[18px]" strokeWidth={1.8} />
          </button>
        </div>

        {/* Dismissible Info Banner matching Video 4 (00:33) */}
        {bannerVisible && (
          <div className="px-4 pb-3 shrink-0">
            <div className="px-3.5 py-2.5 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2.5">
              <p className="text-[13px] font-medium text-[var(--foreground)] leading-snug">
                {t.messages.groupChatsBanner}
              </p>
              <button
                type="button"
                onClick={() => setBannerVisible(false)}
                aria-label={t.common.close}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Folder Tabs: Входящие | Запросы */}
        <div className="px-4 pb-3 flex items-center gap-2 border-b border-[var(--border)] shrink-0">
          {(['inbox', 'requests'] as const).map((tab) => {
            const active = folder === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFolder(tab)}
                className={`h-[34px] px-4 rounded-full text-[13.5px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--surface-active)] text-[var(--foreground)]'
                    : 'text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                {tab === 'inbox' ? t.messages.inbox : t.messages.requests}
              </button>
            );
          })}
        </div>

        {/* Conversations List / Empty State */}
        <div className="flex-1 overflow-y-auto">
          {loadingConversations ? (
            <div className="h-full flex items-center justify-center p-6">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="h-full flex items-center justify-center p-6 text-center text-[14px] text-[var(--muted)]">
              {t.messages.emptyList}
            </div>
          ) : (
            <div className="p-2 space-y-0.5">
              {filteredConversations.map((conv) => {
                const user = users.find((u) => u.id === conv.participantId);
                if (!user) return null;
                const lastMsg = conv.messages[conv.messages.length - 1];
                const isSelected = conv.id === activeConversation?.id;

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectChat(conv.id)}
                    className={`w-full p-3 rounded-[14px] flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--surface-hover)]'
                        : 'hover:bg-[var(--surface-hover)]/60'
                    }`}
                  >
                    <Avatar user={user} size="lg" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[14px] font-semibold text-[var(--foreground)] truncate inline-flex items-center gap-1">
                          {user.username}
                          {user.verified && <VerifiedBadge size={12} />}
                        </span>
                        <span
                          title={formatFullDateTime(conv.updatedAt, isRu ? 'ru' : 'en') || undefined}
                          className="text-[12px] text-[var(--muted)] shrink-0 tabular-nums"
                        >
                          {formatPostDate(conv.updatedAt, isRu ? 'ru' : 'en')}
                        </span>
                      </div>
                      <p className="text-[13px] text-[var(--muted)] truncate mt-0.5">
                        {lastMsg ? lastMsg.text : conv.lastMessagePreview || user.displayName}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right Active Conversation or Desktop Empty State Pane */}
      <section
        className={`flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--background)] ${
          activeConversation ? 'flex' : 'hidden md:flex'
        }`}
      >
        {!activeConversation || !activeParticipant ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <div className="w-16 h-16 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[var(--foreground)] mb-5">
              <Send className="w-7 h-7" strokeWidth={1.6} />
            </div>
            <h2 className="text-[18px] font-bold text-[var(--foreground)] max-w-[340px]">
              {t.messages.emptyChatTitle}
            </h2>
            <p className="mt-2 text-[14px] text-[var(--muted)] max-w-[360px] leading-relaxed">
              {t.messages.emptyChatSub}
            </p>
            <Button
              variant="primary"
              size="md"
              className="mt-5"
              onClick={() => setNewChatOpen(true)}
            >
              {t.messages.newMessage}
            </Button>
          </div>
        ) : (
          <>
            {/* Conversation Top Bar */}
            <header className="pt-safe md:pt-0 shrink-0 border-b border-[var(--border)] bg-[var(--background)]">
              <div className="h-[60px] px-4 sm:px-6 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSearchParams({}, { replace: true })}
                    aria-label={t.common.back}
                    className="md:hidden w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <Avatar user={activeParticipant} size="md" />
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-bold text-[var(--foreground)] truncate inline-flex items-center gap-1">
                      {activeParticipant.username}
                      {activeParticipant.verified && <VerifiedBadge size={13} />}
                    </p>
                    <p className="text-[12px] text-[var(--muted)] truncate">
                      {activeParticipant.displayName}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate(`/u/${activeParticipant.username}`)}
                  aria-label={t.messages.viewProfile}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <Info className="w-[18px] h-[18px]" />
                </button>
              </div>
            </header>

            {/* Messages Area + Centered Profile Intro Header */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6 py-6 flex flex-col">
              <div className="flex flex-col items-center text-center py-6">
                <Avatar user={activeParticipant} size="xl" />
                <p className="mt-3 text-[16px] font-bold text-[var(--foreground)] inline-flex items-center gap-1">
                  <span>{activeParticipant.username}</span>
                  {activeParticipant.verified && <VerifiedBadge size={14} />}
                </p>
                <p className="text-[13px] text-[var(--muted)] mt-0.5">
                  {activeParticipant.displayName}
                </p>
                <p className="text-[12.5px] text-[var(--muted)] mt-0.5 tabular-nums">
                  {formatFollowers(activeParticipant.followersCount)}
                </p>
                {!activeParticipant.isFollowing && (
                  <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                    {t.messages.notFollowingEachOther}
                  </p>
                )}

                <div className="mt-4 flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/u/${activeParticipant.username}`)}
                  >
                    {t.messages.viewProfile}
                  </Button>
                  <Button
                    variant={activeParticipant.isFollowing ? 'outline' : 'primary'}
                    size="sm"
                    onClick={() => {
                      if (!toggleFollow(activeParticipant.id)) {
                        pushToast(t.backend.unavailableAction);
                      }
                    }}
                  >
                    {activeParticipant.isFollowing ? t.sidebar.following : t.sidebar.follow}
                  </Button>
                </div>
              </div>

              {loadingMessages && (
                <div className="py-6 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
                </div>
              )}

              {messagesError && !loadingMessages && (
                <p className="py-4 text-center text-[13px] text-[var(--danger)]">{messagesError}</p>
              )}

              {activeConversation.messages.length > 0 && (
                <div className="mt-4 space-y-3">
                  {activeConversation.messages.map((msg) => {
                    const isMine = Boolean(currentUserId && msg.senderId === currentUserId);
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className="mb-1.5 space-y-1.5 max-w-[78%] sm:max-w-[65%]">
                            {msg.attachments.map((att) =>
                              att.mediaType === 'image' && att.url ? (
                                <img
                                  key={att.id}
                                  src={att.url}
                                  alt=""
                                  className="rounded-[16px] max-h-[280px] object-cover border border-[var(--border)]"
                                />
                              ) : att.mediaType === 'video' && att.url ? (
                                <video
                                  key={att.id}
                                  src={att.url}
                                  controls
                                  className="rounded-[16px] max-h-[280px] border border-[var(--border)]"
                                />
                              ) : att.mediaType === 'audio' && att.url ? (
                                <audio key={att.id} src={att.url} controls className="max-w-full" />
                              ) : null
                            )}
                          </div>
                        )}
                        {msg.text && (
                          <div
                            className={`max-w-[78%] sm:max-w-[65%] px-4 py-2.5 rounded-[18px] text-[14px] leading-relaxed break-words ${
                              isMine
                                ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] rounded-br-[6px]'
                                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)] rounded-bl-[6px]'
                            }`}
                          >
                            {msg.text}
                          </div>
                        )}
                        <span
                          title={formatFullDateTime(msg.createdAt, isRu ? 'ru' : 'en') || undefined}
                          className="text-[11px] text-[var(--muted)] mt-1 px-1 tabular-nums"
                        >
                          {formatMessageTime(msg.createdAt, isRu ? 'ru' : 'en')}
                        </span>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>
              )}
            </div>

            {/* Bottom Request Notice */}
            {activeConversation.folder === 'requests' && (
              <div className="px-6 py-3 border-t border-[var(--border)] text-center shrink-0">
                <p className="text-[13.5px] font-semibold text-[var(--foreground)]">
                  {t.messages.sendRequestTitle} {activeParticipant.username}
                </p>
                <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                  {t.messages.sendRequestSub}
                </p>
              </div>
            )}

            {/* Attachment preview strip */}
            {selectedFile && (
              <div className="px-4 pt-2 border-t border-[var(--border)] flex items-center gap-3 bg-[var(--background)] shrink-0">
                {filePreviewUrl && selectedFile.type.startsWith('image/') ? (
                  <img
                    src={filePreviewUrl}
                    alt={selectedFile.name}
                    className="w-12 h-12 rounded-[10px] object-cover border border-[var(--border)]"
                  />
                ) : (
                  <div className="h-10 px-3 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] flex items-center text-[12.5px] text-[var(--foreground)] truncate max-w-[220px]">
                    {selectedFile.name}
                  </div>
                )}
                <button
                  type="button"
                  onClick={clearSelectedFile}
                  aria-label={t.common.close}
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Keyboard-aware Message Input Bar */}
            <form
              onSubmit={handleSend}
              style={{
                paddingBottom:
                  isMobile && !vv.isKeyboardOpen
                    ? 'max(env(safe-area-inset-bottom, 0px), 12px)'
                    : '12px',
              }}
              className="px-4 pt-3 border-t border-[var(--border)] flex items-center gap-2 shrink-0 bg-[var(--background)]"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime,audio/mpeg,audio/mp4,audio/ogg"
                className="hidden"
                onChange={handleFileChange}
              />
              <button
                type="button"
                disabled={!isBackendConnected || sending}
                onClick={() => fileInputRef.current?.click()}
                aria-label={t.composer.addImage}
                className="w-9 h-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>

              <div className="flex-1 h-[42px] px-3.5 rounded-full bg-[var(--surface)] border border-[var(--border)] flex items-center gap-2 focus-within:border-[var(--border-strong)]">
                <Smile className="w-4 h-4 text-[var(--muted)] shrink-0" />
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  disabled={!isBackendConnected || sending}
                  placeholder={
                    isBackendConnected ? t.messages.typeMessage : t.backend.notConnectedInline
                  }
                  className="flex-1 bg-transparent text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] disabled:opacity-60 focus:outline-none"
                />
              </div>

              <Button
                type="submit"
                variant={(draft.trim() || selectedFile) && isBackendConnected ? 'primary' : 'outline'}
                size="md"
                disabled={(!draft.trim() && !selectedFile) || !isBackendConnected || sending}
                className="rounded-full"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : t.messages.send}
              </Button>
            </form>
          </>
        )}
      </section>

      {/* New Message Recipient Modal */}
      <Modal
        open={newChatOpen}
        onClose={() => setNewChatOpen(false)}
        maxWidthClass="max-w-[440px]"
        ariaLabel={t.messages.newMessage}
      >
        <div className="h-[52px] px-5 border-b border-[var(--border)] flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-[var(--foreground)]">
            {t.messages.selectRecipient}
          </h3>
          <button
            type="button"
            onClick={() => setNewChatOpen(false)}
            aria-label={t.common.close}
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 max-h-[380px] overflow-y-auto">
          {otherUsers.length === 0 ? (
            <p className="py-8 text-center text-[14px] text-[var(--muted)] leading-relaxed">
              {t.messages.noRecipients}
            </p>
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {otherUsers.map((user) => (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => {
                    handleStartDirectWithUser(user.id);
                    setNewChatOpen(false);
                  }}
                  className="w-full p-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-hover)] rounded-[12px] transition-colors cursor-pointer text-left"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar user={user} size="md" />
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--foreground)] truncate inline-flex items-center gap-1">
                        <span className="truncate">{user.username}</span>
                        {user.verified && <VerifiedBadge size={13} />}
                      </p>
                      <p className="text-[12px] text-[var(--muted)] truncate">
                        {user.displayName}
                      </p>
                    </div>
                  </div>
                  <span className="text-[13px] font-semibold text-[var(--accent)] shrink-0">
                    {t.messages.startChat}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
};
