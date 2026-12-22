import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlignLeft,
  Camera,
  ChevronRight,
  CircleEllipsis,
  Copy,
  FileText,
  Heart,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MoreHorizontal,
  Music,
  Quote,
  Search,
  SlidersHorizontal,
  Smile,
  Star,
  Trash2,
  Type,
  Users,
  X,
} from 'lucide-react';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { Modal } from '../ui/Modal';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
import { Button } from '../buttons/Button';
import { MusicPicker } from './MusicPicker';
import { LocationPicker } from './LocationPicker';
import { TextAttachmentEditor } from './TextAttachmentEditor';
import { PollEditor } from './PollEditor';
import { GifPicker } from './GifPicker';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { feedAdapter, getLocalizedPostErrorMessage } from '../../services/feedAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { validatePostMediaFile } from '../../services/storageService';
import { formatPostDate } from '../../utils/dateFormat';
import {
  ComposerPollDraft,
  ComposerSubView,
  GifItem,
  LocationItem,
  MusicTrack,
  PostMediaItem,
  TextAttachment,
} from '../../types';

const EMOJI_CATALOG = [
  { emoji: '🔥', keywords: 'fire огонь hot' },
  { emoji: '✨', keywords: 'sparkles искры star' },
  { emoji: '😂', keywords: 'laugh смех joy' },
  { emoji: '❤️', keywords: 'heart любовь like' },
  { emoji: '👏', keywords: 'clap аплодисменты' },
  { emoji: '🙌', keywords: 'hands ура' },
  { emoji: '👀', keywords: 'eyes глаза' },
  { emoji: '🚀', keywords: 'rocket ракета launch' },
  { emoji: '💡', keywords: 'idea идея' },
  { emoji: '⚡️', keywords: 'bolt молния fast' },
  { emoji: '🎯', keywords: 'target цель' },
  { emoji: '💻', keywords: 'laptop код tech' },
  { emoji: '🎵', keywords: 'music музыка' },
  { emoji: '📍', keywords: 'pin место' },
  { emoji: '🎉', keywords: 'party праздник' },
  { emoji: '🤔', keywords: 'think думаю' },
  { emoji: '😎', keywords: 'cool круто' },
  { emoji: '🙏', keywords: 'please спасибо' },
];

const RECENT_EMOJIS_KEY = 'threads_clone_recent_emojis';

function readRecentEmojis(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(RECENT_EMOJIS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.slice(0, 8) : [];
  } catch {
    return [];
  }
}

export const ComposerModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isComposerOpen);
  const replyToPostId = useAppStore((s) => s.composerReplyToPostId);
  const replyRootPostId = useAppStore((s) => s.composerReplyRootPostId);
  const initialTopic = useAppStore((s) => s.composerInitialTopic);
  const composerOpenDrafts = useAppStore((s) => s.composerOpenDrafts);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const closeComposer = useAppStore((s) => s.closeComposer);
  const saveDraft = useAppStore((s) => s.saveDraft);
  const deleteDraft = useAppStore((s) => s.deleteDraft);
  const drafts = useAppStore((s) => s.drafts);
  const posts = useAppStore((s) => s.posts);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const pushToast = useAppStore((s) => s.pushToast);

  const { t, locale } = useTranslation();
  const vv = useVisualViewport();

  // Unified persistent draft state across all composer tools and nested sub-views
  const [activeView, setActiveView] = useState<ComposerSubView>('main');
  const [threadItems, setThreadItems] = useState<string[]>(['']);
  const [topic, setTopic] = useState('');
  const [attachedMedia, setAttachedMedia] = useState<PostMediaItem[]>([]);
  const [attachedFiles, setAttachedFiles] = useState<Record<string, File>>({});
  const [attachedGif, setAttachedGif] = useState<GifItem | null>(null);
  const [textAttachment, setTextAttachment] = useState<TextAttachment | null>(null);
  const [poll, setPoll] = useState<ComposerPollDraft | null>(null);
  const [musicTrack, setMusicTrack] = useState<MusicTrack | null>(null);
  const [locationItem, setLocationItem] = useState<LocationItem | null>(null);
  const [replyPolicy, setReplyPolicy] = useState<'anyone' | 'following' | 'mentioned'>('anyone');
  const [audience, setAudience] = useState<'friends' | 'everyone'>('friends');
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  // Inline popovers & dialogs
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [emojiSearch, setEmojiSearch] = useState('');
  const [recentEmojis, setRecentEmojis] = useState<string[]>(() => readRecentEmojis());
  const [showFormatBar, setShowFormatBar] = useState(false);
  const [showDraftConfirm, setShowDraftConfirm] = useState(false);
  const [showDraftsPanel, setShowDraftsPanel] = useState(false);
  const [showReplyMenu, setShowReplyMenu] = useState(false);
  const [showMoreAttachments, setShowMoreAttachments] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const textareaRefs = useRef<(HTMLTextAreaElement | null)[]>([]);

  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;
  const isReplyMode = Boolean(replyToPostId);
  const replyParent = replyToPostId ? posts.find((p) => p.id === replyToPostId) : undefined;
  const replyAuthor = replyParent
    ? users.find((u) => u.id === replyParent.authorId)
    : undefined;

  useEffect(() => {
    if (isOpen) {
      setActiveView('main');
      setThreadItems(['']);
      setTopic(replyToPostId ? '' : initialTopic);
      setPublishError(null);
      setShowDraftConfirm(false);
      setShowEmojiPicker(false);
      setShowFormatBar(false);
      setShowDraftsPanel(composerOpenDrafts && !replyToPostId);
      setShowReplyMenu(false);
      setShowMoreAttachments(false);
    }
  }, [isOpen, initialTopic, replyToPostId, composerOpenDrafts]);

  useEffect(() => {
    if (!isOpen || !replyToPostId || replyParent || !isSupabaseConfigured()) return;
    let active = true;
    void feedAdapter.fetchThread(replyToPostId, currentUserId).then((res) => {
      if (!active || !res.ok) return;
      const store = useAppStore.getState();
      if (res.users?.length) store.upsertUsers(res.users);
      const batch = [res.post, ...(res.replies ?? [])].filter(
        (p): p is NonNullable<typeof p> => Boolean(p)
      );
      if (batch.length) store.upsertPosts(batch);
    });
    return () => {
      active = false;
    };
  }, [isOpen, replyToPostId, replyParent, currentUserId]);

  const hasContent =
    threadItems.some((item) => item.trim().length > 0) ||
    attachedMedia.length > 0 ||
    Boolean(attachedGif) ||
    Boolean(textAttachment) ||
    Boolean(musicTrack) ||
    Boolean(locationItem) ||
    Boolean(poll && poll.options.some((o) => o.trim().length > 0));

  const resetForm = () => {
    attachedMedia.forEach((m) => URL.revokeObjectURL(m.url));
    setActiveView('main');
    setThreadItems(['']);
    setTopic('');
    setAttachedMedia([]);
    setAttachedFiles({});
    setAttachedGif(null);
    setTextAttachment(null);
    setPoll(null);
    setMusicTrack(null);
    setLocationItem(null);
    setPublishError(null);
    setIsPublishing(false);
    setShowEmojiPicker(false);
    setEmojiSearch('');
    setShowFormatBar(false);
    setShowDraftConfirm(false);
    setShowDraftsPanel(false);
    setShowReplyMenu(false);
    setShowMoreAttachments(false);
  };

  // Nested Escape & backdrop handler: returns from sub-view -> main composer -> draft confirm -> close
  const handleRequestClose = () => {
    if (isPublishing) return;
    if (activeView !== 'main') {
      setActiveView('main');
      return;
    }
    if (showDraftConfirm) {
      setShowDraftConfirm(false);
      return;
    }
    if (hasContent) {
      setShowDraftConfirm(true);
      return;
    }
    resetForm();
    closeComposer();
  };

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const nextItems: PostMediaItem[] = [];
    const nextFileMap: Record<string, File> = {};
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      const check = validatePostMediaFile(file);
      if (!check.valid || !check.mediaType) {
        pushToast(
          check.reason === 'size'
            ? locale === 'ru'
              ? 'Лимит: фото до 10 МБ, видео до 25 МБ'
              : 'Limit: images 10 MB, videos 25 MB'
            : locale === 'ru'
              ? 'Поддерживаются: JPG, PNG, WebP, GIF, MP4, WebM, MOV'
              : 'Supported: JPG, PNG, WebP, GIF, MP4, WebM, MOV'
        );
        continue;
      }
      const id = `media_${Date.now()}_${i}`;
      nextItems.push({
        id,
        type: check.mediaType,
        url: URL.createObjectURL(file),
        alt: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
      });
      nextFileMap[id] = file;
    }
    if (nextItems.length > 0) {
      setAttachedMedia((prev) => [...prev, ...nextItems]);
      setAttachedFiles((prev) => ({ ...prev, ...nextFileMap }));
      setPublishError(null);
    }
    e.target.value = '';
  };

  const handleInsertEmoji = (emoji: string) => {
    setThreadItems((prev) => prev.map((val, i) => (i === 0 ? `${val}${emoji}` : val)));
    setRecentEmojis((prev) => {
      const next = [emoji, ...prev.filter((e) => e !== emoji)].slice(0, 8);
      try {
        window.localStorage.setItem(RECENT_EMOJIS_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const applyFormatSnippet = (prefix: string, suffix: string) => {
    setThreadItems((prev) =>
      prev.map((val, idx) => {
        if (idx !== 0) return val;
        const trimmed = val.trimEnd();
        return `${trimmed}${trimmed ? ' ' : ''}${prefix}${suffix}`;
      })
    );
  };

  const handlePublish = async () => {
    if (!hasContent || isPublishing) return;
    if (!isBackendConnected || !currentUserId) {
      const msg = t.backend.unavailableAction;
      setPublishError(msg);
      pushToast(msg);
      return;
    }

    setPublishError(null);
    setIsPublishing(true);

    const orderedFiles = attachedMedia
      .map((m) => attachedFiles[m.id])
      .filter((f): f is File => Boolean(f));

    const segments = threadItems.map((text, idx) => ({
      content: text,
      files: idx === 0 ? orderedFiles : undefined,
      gifUrl: idx === 0 ? attachedGif?.url : undefined,
      poll: idx === 0 ? poll : undefined,
    }));

    const resolvedRootId = replyToPostId
      ? replyRootPostId || replyParent?.rootPostId || replyParent?.id || replyToPostId
      : undefined;

    const res = await feedAdapter.createThreadPost({
      authorId: currentUserId,
      segments: isReplyMode ? segments.slice(0, 1) : segments,
      topic: isReplyMode ? undefined : topic.trim() || undefined,
      parentPostId: replyToPostId ?? undefined,
      rootPostId: resolvedRootId,
      replyToUsername: isReplyMode ? replyAuthor?.username : undefined,
      replyPolicy,
      audience: audience === 'friends' ? 'friends' : 'anyone',
      textAttachment,
      musicAttachment: musicTrack,
      locationAttachment: locationItem,
    });

    setIsPublishing(false);

    if (!res.ok || !res.data) {
      const errMsg = getLocalizedPostErrorMessage(
        res.code,
        locale,
        isReplyMode ? 'reply' : 'publish'
      );
      setPublishError(errMsg);
      pushToast(errMsg);
      return;
    }

    const store = useAppStore.getState();
    store.upsertUsers(res.data.users);
    if (!replyToPostId) {
      const rootOnly = res.data.posts.filter((p) => !p.parentPostId);
      store.upsertPosts(rootOnly, { prepend: true });
      pushToast(locale === 'ru' ? 'Опубликовано' : 'Posted');
    } else {
      store.upsertPosts(res.data.posts);
      store.adjustPostRepliesCount(replyToPostId, 1);
      pushToast(t.post.replyPostedToast);
    }

    resetForm();
    closeComposer();
  };

  const replyPolicyLabel =
    replyPolicy === 'anyone'
      ? t.composer.replyAnyone
      : replyPolicy === 'following'
      ? t.composer.replyFollowing
      : t.composer.replyMentioned;

  const filteredEmojis = EMOJI_CATALOG.filter((e) =>
    !emojiSearch.trim()
      ? true
      : e.keywords.toLowerCase().includes(emojiSearch.toLowerCase()) ||
        e.emoji.includes(emojiSearch)
  );

  const modalWidthClass =
    activeView === 'music'
      ? 'max-w-[480px]'
      : activeView === 'location' || activeView === 'gif'
      ? 'max-w-[540px]'
      : 'max-w-[620px]';

  return (
    <Modal
      open={isOpen}
      onClose={handleRequestClose}
      maxWidthClass={modalWidthClass}
      ariaLabel={isReplyMode ? t.composer.replyTitle : t.composer.title}
      mobileFullScreen
      keyboardAware
    >
      <AnimatePresence mode="wait" initial={false}>
        {activeView === 'music' ? (
          <motion.div
            key="music"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <MusicPicker
              selectedTrack={musicTrack}
              onSelectTrack={setMusicTrack}
              onBack={() => setActiveView('main')}
              onNotify={pushToast}
            />
          </motion.div>
        ) : activeView === 'location' ? (
          <motion.div
            key="location"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <LocationPicker
              selectedLocation={locationItem}
              onSelectLocation={setLocationItem}
              onBack={() => setActiveView('main')}
            />
          </motion.div>
        ) : activeView === 'text_attachment' ? (
          <motion.div
            key="text_attachment"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <TextAttachmentEditor
              initialValue={textAttachment}
              onSave={(next) => {
                setTextAttachment(next);
                setActiveView('main');
              }}
              onCancel={() => setActiveView('main')}
            />
          </motion.div>
        ) : activeView === 'gif' ? (
          <motion.div
            key="gif"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -18 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            <GifPicker
              onSelectGif={setAttachedGif}
              onBack={() => setActiveView('main')}
            />
          </motion.div>
        ) : (
          <motion.div
            key="main"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="flex flex-col h-full sm:h-auto min-h-0"
          >
            {/* Header matching References A & B on mobile (pt-safe + centered Новая ветка + glass pill) */}
            <div className="h-[58px] pt-safe px-4 sm:px-5 border-b border-[var(--border)] grid grid-cols-[1fr_auto_1fr] items-center shrink-0 bg-[var(--surface-elevated)]">
              <div className="flex items-center justify-start">
                <button
                  type="button"
                  onClick={handleRequestClose}
                  className="text-[16px] sm:text-[15px] font-normal text-[var(--foreground)] hover:opacity-75 transition-opacity cursor-pointer"
                >
                  {t.composer.cancel}
                </button>
              </div>

              <h2 className="text-[16.5px] sm:text-[15.5px] font-bold text-[var(--foreground)] tracking-[-0.01em] text-center whitespace-nowrap">
                {isReplyMode ? (
                  <span>{t.composer.replyTitle}</span>
                ) : (
                  <>
                    <span className="sm:hidden">{t.composer.newThreadTitle}</span>
                    <span className="hidden sm:inline">{t.composer.title}</span>
                  </>
                )}
              </h2>

              <div className="flex items-center justify-end gap-1.5">
                {!isReplyMode && (
                  <>
                {/* Mobile unified glass pill: drafts doc + more menu (matching References A & B) */}
                <div className="sm:hidden inline-flex items-center h-[38px] p-[3px] rounded-full border border-black/10 dark:border-white/14 bg-black/[0.04] dark:bg-white/[0.06] backdrop-blur-md">
                  <button
                    type="button"
                    onClick={() => setShowDraftsPanel((v) => !v)}
                    aria-label={t.composer.draftsCount}
                    className={`relative w-[34px] h-[30px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                      showDraftsPanel
                        ? 'bg-black/12 dark:bg-white/18 text-[var(--foreground)]'
                        : 'bg-black/[0.06] dark:bg-white/[0.09] text-[var(--foreground)]'
                    }`}
                  >
                    <FileText className="w-[17px] h-[17px]" strokeWidth={1.85} />
                    {drafts.length > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-1 rounded-full bg-[var(--accent)] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                        {drafts.length}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (hasContent) {
                        saveDraft({
                          topic,
                          posts: threadItems,
                          replyPolicy,
                          textAttachment,
                          poll,
                          music: musicTrack,
                          location: locationItem,
                        });
                        pushToast(t.composer.draftSavedToast);
                      } else {
                        setShowDraftsPanel((v) => !v);
                      }
                    }}
                    aria-label={t.composer.moreOptions}
                    className="w-[34px] h-[30px] rounded-full flex items-center justify-center text-[var(--foreground)] active:bg-black/10 dark:active:bg-white/10 transition-colors cursor-pointer"
                  >
                    <MoreHorizontal className="w-[18px] h-[18px]" strokeWidth={2} />
                  </button>
                </div>

                {/* Desktop untouched actions */}
                <button
                  type="button"
                  onClick={() => setShowDraftsPanel((v) => !v)}
                  className={`hidden sm:flex w-8 h-8 rounded-full items-center justify-center transition-colors cursor-pointer relative ${
                    showDraftsPanel
                      ? 'bg-[var(--surface-active)] text-[var(--foreground)]'
                      : 'text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                  }`}
                  title={t.composer.draftsCount}
                  aria-label={t.composer.draftsCount}
                >
                  <Copy className="w-[17px] h-[17px]" />
                  {drafts.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--accent)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                      {drafts.length}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (hasContent) {
                      saveDraft({
                        topic,
                        posts: threadItems,
                        replyPolicy,
                        textAttachment,
                        poll,
                        music: musicTrack,
                        location: locationItem,
                      });
                      pushToast(t.composer.draftSavedToast);
                    } else {
                      setShowDraftsPanel((v) => !v);
                    }
                  }}
                  title={t.composer.moreOptions}
                  aria-label={t.composer.moreOptions}
                  className="hidden sm:flex w-7 h-7 rounded-full border border-[var(--border-strong)] items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <MoreHorizontal className="w-4 h-4" />
                </button>
                  </>
                )}
              </div>
            </div>

            {/* Local Drafts Drawer */}
            {showDraftsPanel && (
              <div className="px-5 py-3 border-b border-[var(--border)] bg-[var(--background)]/75">
                <p className="text-[12px] font-semibold text-[var(--muted)] mb-2">
                  {t.composer.draftsCount} ({drafts.length})
                </p>
                {drafts.length === 0 ? (
                  <p className="text-[13px] text-[var(--muted)]">{t.composer.noDrafts}</p>
                ) : (
                  <div className="space-y-1.5 max-h-[140px] overflow-y-auto">
                    {drafts.map((d) => (
                      <div
                        key={d.id}
                        className="px-3 py-2 rounded-[10px] bg-[var(--surface)] border border-[var(--border)] flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setThreadItems(d.posts.length > 0 ? d.posts : ['']);
                            setTopic(d.topic);
                            setReplyPolicy(d.replyPolicy);
                            setTextAttachment(d.textAttachment ?? null);
                            setPoll(d.poll ?? null);
                            setMusicTrack(d.music ?? null);
                            setLocationItem(d.location ?? null);
                            setShowDraftsPanel(false);
                          }}
                          className="flex-1 text-left text-[13px] text-[var(--foreground)] truncate hover:underline cursor-pointer"
                        >
                          {d.posts[0] || d.textAttachment?.title || t.composer.placeholder}
                        </button>
                        <span className="text-[11px] text-[var(--muted)] shrink-0 tabular-nums">
                          {d.updatedAt}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteDraft(d.id)}
                          aria-label={t.lists.delete}
                          className="text-[var(--muted)] hover:text-[var(--danger)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Main Scrollable Composer Body (min-h-0 ensures keyboard shrinks viewport cleanly) */}
            <div className="flex-1 min-h-0 sm:flex-initial px-4 sm:px-5 pt-4 pb-3 sm:max-h-[68vh] overflow-y-auto overscroll-contain">
              {isReplyMode && replyParent && replyAuthor && (
                <div className="flex gap-3 pb-4 mb-1">
                  <div className="flex flex-col items-center shrink-0 w-[40px]">
                    <Avatar user={replyAuthor} size="md" />
                    <div className="w-[2px] flex-1 bg-[var(--border-strong)] rounded-full mt-2 min-h-[24px]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="text-[14.5px] font-semibold text-[var(--foreground)] inline-flex items-center gap-1">
                        <span>{replyAuthor.username}</span>
                        {replyAuthor.verified && <VerifiedBadge size={14} />}
                      </p>
                      {formatPostDate(replyParent.createdAt || replyParent.timestampMs, locale) && (
                        <span className="text-[12.5px] text-[var(--muted)] tabular-nums">
                          {formatPostDate(replyParent.createdAt || replyParent.timestampMs, locale)}
                        </span>
                      )}
                    </div>
                    {replyParent.content && (
                      <p className="text-[14.5px] text-[var(--foreground-secondary)] mt-0.5 line-clamp-4 whitespace-pre-line break-words">
                        {replyParent.content}
                      </p>
                    )}
                    {replyParent.media && replyParent.media.length > 0 && (
                      <p className="mt-1 text-[12px] text-[var(--muted)]">
                        {locale === 'ru'
                          ? `Вложений: ${replyParent.media.length}`
                          : `Attachments: ${replyParent.media.length}`}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {threadItems.map((value, idx) => (
                <div key={idx} className="flex gap-3">
                  <div className="w-[40px] flex flex-col items-center shrink-0">
                    <Avatar user={me} size="md" className="sm:scale-100 scale-[1.08]" />
                    {!isReplyMode && (
                      <div className="w-[1.5px] flex-1 bg-black/15 dark:bg-white/20 rounded-full mt-2.5 mb-1.5 min-h-[38px]" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 pb-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 min-w-0 flex-1 flex-wrap">
                        <span className="text-[15.5px] sm:text-[14px] font-semibold text-[var(--foreground)] inline-flex items-center gap-1 shrink-0">
                          <span>{me?.username ?? t.nav.profile}</span>
                          {me?.verified && <VerifiedBadge size={14} />}
                        </span>
                        {idx === 0 && !isReplyMode && (
                          <div className="inline-flex items-center gap-0.5 text-[var(--muted)] min-w-0 flex-1">
                            <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-75" />
                            <input
                              type="text"
                              value={topic}
                              onChange={(e) => setTopic(e.target.value)}
                              placeholder={t.composer.tagCommunity}
                              className="bg-transparent text-[15px] sm:text-[13.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none w-full min-w-0"
                            />
                          </div>
                        )}
                        {idx === 0 && isReplyMode && replyAuthor?.username && (
                          <span className="text-[13px] text-[var(--muted)] truncate">
                            {t.post.replyingToInline}{' '}
                            <span className="text-[var(--accent)]">@{replyAuthor.username}</span>
                          </span>
                        )}
                      </div>

                      {idx > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setThreadItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={t.common.close}
                          className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <textarea
                      ref={(el) => {
                        textareaRefs.current[idx] = el;
                      }}
                      rows={idx === 0 ? 1 : 2}
                      autoFocus={idx === 0}
                      value={value}
                      onChange={(e) => {
                        const target = e.target;
                        target.style.height = 'auto';
                        target.style.height = `${Math.max(26, target.scrollHeight)}px`;
                        setThreadItems((prev) =>
                          prev.map((item, i) => (i === idx ? target.value : item))
                        );
                      }}
                      placeholder={
                        isReplyMode
                          ? replyAuthor?.username
                            ? `${t.post.replyingToInline} @${replyAuthor.username}...`
                            : t.composer.replyPlaceholder
                          : t.composer.placeholder
                      }
                      className="w-full mt-0.5 bg-transparent text-[16px] sm:text-[15px] leading-[1.42] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none resize-none overflow-hidden min-h-[26px]"
                    />

                    {/* Attached Local Media Preview */}
                    {idx === 0 && attachedMedia.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {attachedMedia.map((item, mIdx) => (
                          <div
                            key={item.id}
                            onClick={() => openLightbox({ items: attachedMedia, index: mIdx })}
                            className="relative rounded-[12px] overflow-hidden border border-[var(--border)] bg-[var(--background)] cursor-pointer"
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                URL.revokeObjectURL(item.url);
                                setAttachedMedia((prev) => prev.filter((m) => m.id !== item.id));
                                setAttachedFiles((prev) => {
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                              }}
                              aria-label={t.common.close}
                              className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                            {item.type === 'video' ? (
                              <video src={item.url} controls className="w-full max-h-[210px] object-cover" />
                            ) : (
                              <img
                                src={item.url}
                                alt={item.alt}
                                className="w-full max-h-[210px] object-cover"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Attached GIF Preview */}
                    {idx === 0 && attachedGif && (
                      <div className="mt-2.5 relative inline-block rounded-[12px] overflow-hidden border border-[var(--border)]">
                        <img
                          src={attachedGif.url}
                          alt={attachedGif.title}
                          className="max-h-[200px] object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setAttachedGif(null)}
                          aria-label={t.composer.gif.removeGif}
                          className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    )}

                    {/* Text Attachment Preview Card */}
                    {idx === 0 && textAttachment && (
                      <div
                        onClick={() => setActiveView('text_attachment')}
                        className="mt-2.5 p-3.5 rounded-[12px] border border-[var(--border)] bg-[var(--background)] hover:border-[var(--border-strong)] transition-colors cursor-pointer relative group"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setTextAttachment(null);
                          }}
                          aria-label={t.composer.textAttachment.remove}
                          className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-[var(--surface-hover)] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <div className="flex items-center gap-1.5 text-[12px] text-[var(--muted)] mb-1">
                          <FileText className="w-3.5 h-3.5" />
                          <span>{t.composer.textAttachment.title}</span>
                        </div>
                        {textAttachment.title && (
                          <p className="text-[14px] font-bold text-[var(--foreground)] pr-7 truncate">
                            {textAttachment.title}
                          </p>
                        )}
                        {textAttachment.body && (
                          <p className="text-[13px] text-[var(--foreground-secondary)] mt-0.5 line-clamp-2 leading-relaxed">
                            {textAttachment.body}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Attached Music / Location Chips */}
                    {idx === 0 && (musicTrack || locationItem) && (
                      <div className="mt-2.5 flex flex-wrap gap-2">
                        {musicTrack && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[12.5px] text-[var(--foreground)]">
                            <Music className="w-3.5 h-3.5 text-[var(--muted)]" />
                            <span>
                              {musicTrack.title} — {musicTrack.artist}
                            </span>
                            <button
                              type="button"
                              onClick={() => setMusicTrack(null)}
                              aria-label={t.composer.music.removeTrack}
                              className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        )}
                        {locationItem && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--border)] bg-[var(--background)] text-[12.5px] text-[var(--foreground)]">
                            <MapPin className="w-3.5 h-3.5 text-[var(--muted)]" />
                            <span>{locationItem.name}</span>
                            <button
                              type="button"
                              onClick={() => setLocationItem(null)}
                              aria-label={t.composer.location.removeLocation}
                              className="text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        )}
                      </div>
                    )}

                    {/* Inline Poll Editor (matching Video 4, 00:20–00:22) */}
                    {idx === 0 && poll && (
                      <PollEditor
                        poll={poll}
                        onChange={setPoll}
                        onRemove={() => setPoll(null)}
                      />
                    )}

                    {/* Inline Formatting Quick Bar */}
                    {idx === 0 && showFormatBar && (
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 p-1.5 rounded-[10px] border border-[var(--border)] bg-[var(--background)]">
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('**', '**')}
                          className="px-2.5 py-1 rounded-[7px] text-[12px] font-bold text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {t.composer.format.bold}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('*', '*')}
                          className="px-2.5 py-1 rounded-[7px] text-[12px] italic text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {t.composer.format.italic}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('> ', '')}
                          className="px-2.5 py-1 rounded-[7px] text-[12px] text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {t.composer.format.quote}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('`', '`')}
                          className="px-2.5 py-1 rounded-[7px] text-[12px] font-mono text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {t.composer.format.code}
                        </button>
                        <button
                          type="button"
                          onClick={() => applyFormatSnippet('||', '||')}
                          className="px-2.5 py-1 rounded-[7px] text-[12px] text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
                        >
                          {t.composer.format.spoiler}
                        </button>
                      </div>
                    )}

                    {/* 8-Tool Composer Action Bar matching Desktop & Mobile Video (00:56–01:06) */}
                    {idx === 0 && (
                      <div className="relative mt-2 flex items-center flex-wrap gap-0.5 text-[var(--muted)]">
                        <input
                          ref={mediaInputRef}
                          type="file"
                          accept="image/*,video/*"
                          multiple
                          className="hidden"
                          onChange={handleAttachFile}
                        />
                        <input
                          ref={cameraInputRef}
                          type="file"
                          accept="image/*,video/*"
                          capture="environment"
                          className="hidden"
                          onChange={handleAttachFile}
                        />

                        {/* Mobile exact 6-icon row matching References A & B */}
                        <div className="flex sm:hidden items-center gap-3 text-[var(--muted)] -ml-1.5">
                          <button
                            type="button"
                            onClick={() => mediaInputRef.current?.click()}
                            title={t.composer.addImage}
                            aria-label={t.composer.addImage}
                            className="w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] text-[#9b9ba1] cursor-pointer"
                          >
                            <ImageIcon className="w-[21px] h-[21px]" strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreAttachments(false);
                              setShowEmojiPicker((v) => !v);
                            }}
                            title={t.composer.addEmoji}
                            aria-label={t.composer.addEmoji}
                            className={`w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] cursor-pointer ${
                              showEmojiPicker ? 'text-[var(--foreground)]' : 'text-[#9b9ba1]'
                            }`}
                          >
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                              <path
                                d="M8.5 4H15.5C18 4 20 6 20 8.5V13.5L13.5 20H8.5C6 20 4 18 4 15.5V8.5C4 6 6 4 8.5 4Z"
                                stroke="currentColor"
                                strokeWidth="1.65"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M13.5 20V16.5C13.5 14.8 14.8 13.5 16.5 13.5H20"
                                stroke="currentColor"
                                strokeWidth="1.65"
                                strokeLinejoin="round"
                              />
                              <circle cx="9.2" cy="10" r="1.15" fill="currentColor" />
                              <path
                                d="M10.5 13.2C11.4 14.2 13 14.2 13.8 13.1"
                                stroke="currentColor"
                                strokeWidth="1.55"
                                strokeLinecap="round"
                              />
                            </svg>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setShowMoreAttachments(false);
                              setActiveView('gif');
                            }}
                            title={t.composer.addGif}
                            aria-label={t.composer.addGif}
                            className={`w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] cursor-pointer ${
                              attachedGif ? 'text-[var(--foreground)]' : 'text-[#9b9ba1]'
                            }`}
                          >
                            <span className="w-[21px] h-[20px] rounded-[5px] border-[1.6px] border-current flex items-center justify-center text-[8.5px] font-extrabold leading-none tracking-[-0.02em]">
                              GIF
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setShowMoreAttachments(false);
                              setActiveView('music');
                            }}
                            title={t.composer.addMusic}
                            aria-label={t.composer.addMusic}
                            className={`w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] cursor-pointer ${
                              musicTrack ? 'text-[var(--foreground)]' : 'text-[#9b9ba1]'
                            }`}
                          >
                            <Music className="w-[20px] h-[20px]" strokeWidth={1.65} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowMoreAttachments(false);
                              setShowEmojiPicker((v) => !v);
                            }}
                            title={t.post.like}
                            aria-label={t.post.like}
                            className="w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] text-[#9b9ba1] cursor-pointer"
                          >
                            <Heart className="w-[21px] h-[21px]" strokeWidth={1.6} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setShowMoreAttachments((v) => !v);
                            }}
                            title={locale === 'ru' ? 'Ещё вложения' : 'More attachments'}
                            aria-label={locale === 'ru' ? 'Ещё вложения' : 'More attachments'}
                            aria-expanded={showMoreAttachments}
                            className={`w-9 h-9 rounded-full flex items-center justify-center active:bg-[var(--surface-hover)] cursor-pointer ${
                              showMoreAttachments ? 'text-[var(--foreground)]' : 'text-[#9b9ba1]'
                            }`}
                          >
                            <CircleEllipsis className="w-[21px] h-[21px]" strokeWidth={1.6} />
                          </button>
                        </div>

                        {/* Desktop untouched 8-icon toolbar */}
                        <div className="hidden sm:flex items-center flex-wrap gap-0.5">
                          <button
                            type="button"
                            onClick={() => mediaInputRef.current?.click()}
                            title={t.composer.addImage}
                            aria-label={t.composer.addImage}
                            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                          >
                            <ImageIcon className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setActiveView('gif');
                            }}
                            title={t.composer.addGif}
                            aria-label={t.composer.addGif}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              attachedGif ? 'text-[var(--foreground)]' : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <span className="px-1 py-[1px] rounded-[4px] border border-current text-[9px] font-extrabold leading-none tracking-tight">
                              GIF
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowEmojiPicker((v) => !v)}
                            title={t.composer.addEmoji}
                            aria-label={t.composer.addEmoji}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              showEmojiPicker
                                ? 'text-[var(--foreground)] bg-[var(--surface-hover)]'
                                : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Smile className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setPoll((prev) =>
                                prev ? null : { options: ['', ''], durationHours: 24 }
                              );
                            }}
                            title={t.composer.addPoll}
                            aria-label={t.composer.addPoll}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              poll ? 'text-[var(--foreground)] bg-[var(--surface-hover)]' : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <AlignLeft className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setActiveView('text_attachment');
                            }}
                            title={t.composer.addTextAttachment}
                            aria-label={t.composer.addTextAttachment}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              textAttachment ? 'text-[var(--foreground)]' : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <FileText className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => setShowFormatBar((v) => !v)}
                            title={t.composer.addFormat}
                            aria-label={t.composer.addFormat}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              showFormatBar
                                ? 'text-[var(--foreground)] bg-[var(--surface-hover)]'
                                : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Type className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setActiveView('music');
                            }}
                            title={t.composer.addMusic}
                            aria-label={t.composer.addMusic}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              musicTrack ? 'text-[var(--foreground)]' : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <Music className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setShowEmojiPicker(false);
                              setShowMoreAttachments(false);
                              setActiveView('location');
                            }}
                            title={t.composer.addLocation}
                            aria-label={t.composer.addLocation}
                            className={`w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] transition-colors cursor-pointer ${
                              locationItem ? 'text-[var(--foreground)]' : 'hover:text-[var(--foreground)]'
                            }`}
                          >
                            <MapPin className="w-[17px] h-[17px]" strokeWidth={1.75} />
                          </button>
                        </div>

                        {/* Compact iOS Attachment Popover (video 01:05: Фрагмент, Процитировать, Камера, Опрос, Местоположение) */}
                        <AnimatePresence>
                          {showMoreAttachments && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.94, y: 6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.94, y: 6 }}
                              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute top-full left-0 mt-2 z-30 w-[228px] max-w-[calc(100vw-48px)] rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] p-1.5"
                              style={{ boxShadow: 'var(--shadow-popover)' }}
                              role="menu"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setShowMoreAttachments(false);
                                  setActiveView('text_attachment');
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] cursor-pointer"
                              >
                                <span>{locale === 'ru' ? 'Фрагмент' : 'Text snippet'}</span>
                                <FileText className="w-[17px] h-[17px] text-[var(--muted)]" />
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setShowMoreAttachments(false);
                                  applyFormatSnippet('> ', '');
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] cursor-pointer"
                              >
                                <span>{locale === 'ru' ? 'Процитировать' : 'Quote'}</span>
                                <Quote className="w-[17px] h-[17px] text-[var(--muted)]" />
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setShowMoreAttachments(false);
                                  cameraInputRef.current?.click();
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] cursor-pointer"
                              >
                                <span>{locale === 'ru' ? 'Камера' : 'Camera'}</span>
                                <Camera className="w-[17px] h-[17px] text-[var(--muted)]" />
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setShowMoreAttachments(false);
                                  setPoll((prev) =>
                                    prev ? null : { options: ['', ''], durationHours: 24 }
                                  );
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] cursor-pointer"
                              >
                                <span>{locale === 'ru' ? 'Опрос' : 'Poll'}</span>
                                <AlignLeft className="w-[17px] h-[17px] text-[var(--muted)]" />
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setShowMoreAttachments(false);
                                  setActiveView('location');
                                }}
                                className="w-full min-h-[44px] px-3 rounded-[10px] flex items-center justify-between text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] cursor-pointer"
                              >
                                <span>{locale === 'ru' ? 'Местоположение' : 'Location'}</span>
                                <MapPin className="w-[17px] h-[17px] text-[var(--muted)]" />
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {/* Emoji & Stickers Popover matching Video 4 (00:18–00:19) */}
                        <AnimatePresence>
                          {showEmojiPicker && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.96, y: 6 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.96, y: 6 }}
                              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                              className="absolute top-full left-0 mt-2 z-30 w-[290px] max-w-[calc(100vw-64px)] rounded-[14px] bg-[var(--surface-elevated)] border border-[var(--border)] p-3 space-y-2.5"
                              style={{ boxShadow: 'var(--shadow-popover)' }}
                            >
                              <div className="relative flex items-center">
                                <Search className="w-3.5 h-3.5 text-[var(--muted)] absolute left-2.5 pointer-events-none" />
                                <input
                                  type="text"
                                  value={emojiSearch}
                                  onChange={(e) => setEmojiSearch(e.target.value)}
                                  placeholder={t.composer.emojiSearch}
                                  className="w-full h-[36px] md:h-[32px] pl-8 pr-2.5 rounded-[9px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[13px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
                                />
                              </div>

                              <div>
                                <p className="text-[11.5px] font-semibold text-[var(--muted)] mb-1.5">
                                  {t.composer.emojiRecent}
                                </p>
                                {recentEmojis.length === 0 ? (
                                  <p className="text-[12px] text-[var(--muted)]/80">
                                    {t.composer.emojiEmptyRecent}
                                  </p>
                                ) : (
                                  <div className="flex flex-wrap gap-1">
                                    {recentEmojis.map((em) => (
                                      <button
                                        key={em}
                                        type="button"
                                        onClick={() => handleInsertEmoji(em)}
                                        className="w-8 h-8 rounded-[8px] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[17px] cursor-pointer"
                                      >
                                        {em}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>

                              <div className="pt-1 border-t border-[var(--border)]">
                                <p className="text-[11.5px] font-semibold text-[var(--muted)] mb-1.5">
                                  {t.composer.emojiFromLikes}
                                </p>
                                <div className="grid grid-cols-6 gap-1">
                                  {filteredEmojis.map((item) => (
                                    <button
                                      key={item.emoji}
                                      type="button"
                                      onClick={() => handleInsertEmoji(item.emoji)}
                                      className="w-9 h-9 rounded-[8px] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[18px] cursor-pointer"
                                    >
                                      {item.emoji}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Add To Thread Trigger (New Post mode only) */}
              {!isReplyMode && (
                <div className="flex items-center gap-3 mt-1">
                  <div className="w-[40px] flex justify-center shrink-0">
                    <Avatar user={me} size="xs" className="opacity-65 w-[18px] h-[18px]" />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = threadItems.length;
                      setThreadItems((prev) => [...prev, '']);
                      window.requestAnimationFrame(() => {
                        textareaRefs.current[nextIdx]?.focus();
                      });
                    }}
                    className="text-[15.5px] sm:text-[14px] text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                  >
                    <span className="sm:hidden">{t.composer.continueThread}</span>
                    <span className="hidden sm:inline">{t.composer.addThread}</span>
                  </button>
                </div>
              )}

              {publishError && (
                <div
                  role="alert"
                  className="mt-4 px-3.5 py-2.5 rounded-[12px] border border-[var(--danger)]/40 bg-[var(--danger)]/10 text-[12.5px] text-[var(--danger)] leading-relaxed"
                >
                  {publishError}
                </div>
              )}

              {/* Subtle Honest Backend Notice (desktop keeps framed banner; mobile keeps unobtrusive caption) */}
              {!isBackendConnected && !publishError && (
                <>
                  <p className="sm:hidden mt-5 px-1 text-[11.5px] text-[var(--muted)]/70 leading-relaxed">
                    {t.composer.backendNotice}
                  </p>
                  <div className="hidden sm:block mt-4 px-3.5 py-2.5 rounded-[12px] border border-[var(--border)] bg-[var(--background)]/65 text-[12px] text-[var(--muted)] leading-relaxed">
                    {t.composer.backendNotice}
                  </div>
                </>
              )}
            </div>

            {/* Mobile Keyboard-Aware Footer matching References A & B */}
            <div
              className="sm:hidden relative px-4 pt-2.5 flex items-center justify-between gap-2.5 shrink-0 bg-[var(--surface-elevated)]"
              style={{
                paddingBottom: vv.isKeyboardOpen
                  ? '12px'
                  : 'calc(env(safe-area-inset-bottom, 0px) + 14px)',
              }}
            >
              <div className="relative flex items-center gap-3 min-w-0 flex-1">
                {/* Reply controls rounded-square sliders icon */}
                <button
                  type="button"
                  onClick={() => setShowReplyMenu((v) => !v)}
                  aria-label={t.composer.postOptions}
                  className="w-8 h-8 -ml-1 rounded-full flex items-center justify-center text-[#9b9ba1] active:text-[var(--foreground)] cursor-pointer shrink-0"
                >
                  <span className="w-[21px] h-[21px] rounded-[6px] border-[1.6px] border-current flex items-center justify-center">
                    <SlidersHorizontal className="w-[12px] h-[12px] rotate-90" strokeWidth={2.2} />
                  </span>
                </button>

                {/* Audience quick toggle dashed-smile icon */}
                <button
                  type="button"
                  onClick={() => setShowFormatBar((v) => !v)}
                  aria-label={t.composer.addFormat}
                  className="w-8 h-8 -ml-1 rounded-full flex items-center justify-center text-[#9b9ba1] active:text-[var(--foreground)] cursor-pointer shrink-0"
                >
                  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <circle
                      cx="12"
                      cy="12"
                      r="8.5"
                      stroke="currentColor"
                      strokeWidth="1.65"
                      strokeDasharray="4.2 3.2"
                    />
                    <path
                      d="M9 13.8C9.8 15 11 15.5 12.1 15.5C13.2 15.5 14.3 15 15 13.8"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <circle cx="9.6" cy="10.2" r="1" fill="currentColor" />
                    <circle cx="14.4" cy="10.2" r="1" fill="currentColor" />
                  </svg>
                </button>

                {/* Star + truncated audience label (New Post mode only) */}
                {!isReplyMode && (
                  <button
                    type="button"
                    onClick={() =>
                      setAudience((prev) => (prev === 'friends' ? 'everyone' : 'friends'))
                    }
                    className="inline-flex items-center gap-1.5 min-w-0 text-[13.5px] font-medium text-[#8e8e93] active:text-[var(--foreground)] cursor-pointer"
                  >
                    <Star className="w-[19px] h-[19px] shrink-0" strokeWidth={1.65} />
                    <span className="truncate max-w-[118px]">
                      {audience === 'friends'
                        ? t.composer.audienceFriends
                        : t.composer.audienceEveryone}
                    </span>
                  </button>
                )}

                {showReplyMenu && (
                  <div
                    className="absolute bottom-full left-0 mb-2.5 z-30 w-[236px] rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] p-1.5"
                    style={{ boxShadow: 'var(--shadow-popover)' }}
                  >
                    {(
                      [
                        { id: 'anyone', label: t.composer.replyAnyone },
                        { id: 'following', label: t.composer.replyFollowing },
                        { id: 'mentioned', label: t.composer.replyMentioned },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setReplyPolicy(opt.id);
                          setShowReplyMenu(false);
                        }}
                        className={`w-full min-h-[42px] px-3 rounded-[10px] text-left text-[14px] font-medium transition-colors cursor-pointer ${
                          replyPolicy === opt.id
                            ? 'bg-[var(--surface-active)] text-[var(--foreground)] font-semibold'
                            : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <div className="px-3 pt-1.5 pb-1 text-[11px] text-[var(--muted)] border-t border-[var(--border)] mt-1">
                      {replyPolicyLabel}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!hasContent || isPublishing}
                onClick={() => void handlePublish()}
                className={`h-[46px] px-6 rounded-full text-[15.5px] font-semibold shrink-0 transition-colors inline-flex items-center justify-center gap-2 ${
                  hasContent && !isPublishing
                    ? 'bg-[#101010] text-white dark:bg-white dark:text-[#101010] active:scale-[0.97] cursor-pointer'
                    : 'bg-[#d4d4d8] text-[#52525b] dark:bg-[#78787c] dark:text-[#181818] cursor-not-allowed'
                }`}
              >
                {isPublishing && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isReplyMode ? t.composer.replyButton : t.composer.postButton}</span>
              </button>
            </div>

            {/* Desktop Footer Controls (untouched) */}
            <div className="hidden sm:flex px-5 py-3.5 border-t border-[var(--border)] flex-wrap items-center justify-between gap-2.5 shrink-0 bg-[var(--surface-elevated)]">
              <div className="relative flex items-center flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => setShowReplyMenu((v) => !v)}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{t.composer.postOptions}</span>
                </button>

                {!isReplyMode && (
                  <button
                    type="button"
                    onClick={() =>
                      setAudience((prev) => (prev === 'friends' ? 'everyone' : 'friends'))
                    }
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {audience === 'friends'
                        ? t.composer.audienceFriends
                        : t.composer.audienceEveryone}
                    </span>
                  </button>
                )}

                {showReplyMenu && (
                  <div
                    className="absolute bottom-full left-0 mb-2 z-30 w-[230px] rounded-[14px] bg-[var(--surface-elevated)] border border-[var(--border)] p-1.5"
                    style={{ boxShadow: 'var(--shadow-popover)' }}
                  >
                    {(
                      [
                        { id: 'anyone', label: t.composer.replyAnyone },
                        { id: 'following', label: t.composer.replyFollowing },
                        { id: 'mentioned', label: t.composer.replyMentioned },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setReplyPolicy(opt.id);
                          setShowReplyMenu(false);
                        }}
                        className={`w-full px-3 py-2 rounded-[9px] text-left text-[13px] font-medium transition-colors cursor-pointer ${
                          replyPolicy === opt.id
                            ? 'bg-[var(--surface-active)] text-[var(--foreground)] font-semibold'
                            : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                    <div className="px-3 pt-1.5 pb-1 text-[11px] text-[var(--muted)] border-t border-[var(--border)] mt-1">
                      {replyPolicyLabel}
                    </div>
                  </div>
                )}
              </div>

              <Button
                variant={hasContent && isBackendConnected ? 'primary' : 'outline'}
                size="md"
                disabled={!hasContent || !isBackendConnected || isPublishing}
                title={!isBackendConnected ? t.backend.unavailableAction : undefined}
                onClick={() => void handlePublish()}
              >
                {isPublishing ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{isReplyMode ? t.composer.replyButton : t.composer.postButton}</span>
                  </span>
                ) : isReplyMode ? (
                  t.composer.replyButton
                ) : (
                  t.composer.postButton
                )}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Discard / Save Draft iOS Confirmation Dialog matching Video (00:59) */}
      <AnimatePresence>
        {showDraftConfirm && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="absolute inset-0 z-40 bg-[var(--backdrop)] flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.94 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-[304px] rounded-[20px] bg-[var(--surface-elevated)] border border-[var(--border)] overflow-hidden text-center"
              style={{ boxShadow: 'var(--shadow-modal)' }}
            >
              <div className="px-5 pt-5 pb-4">
                <h3 className="text-[16px] font-bold text-[var(--foreground)]">
                  {isReplyMode
                    ? t.composer.discardReplyTitle
                    : locale === 'ru'
                      ? 'Отменить публикацию?'
                      : 'Discard post?'}
                </h3>
                <p className="mt-1.5 text-[13px] text-[var(--muted)] leading-relaxed">
                  {isReplyMode ? t.composer.discardReplyBody : t.composer.saveDraftBody}
                </p>
              </div>
              <div className="border-t border-[var(--border)] flex flex-col divide-y divide-[var(--border)]">
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    closeComposer();
                  }}
                  className="h-[48px] text-[15px] font-bold text-[var(--danger)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  {locale === 'ru' ? 'Сбросить' : t.composer.discardDraft}
                </button>
                {!isReplyMode && (
                  <button
                    type="button"
                    onClick={() => {
                      saveDraft({
                        topic,
                        posts: threadItems,
                        replyPolicy,
                        textAttachment,
                        poll,
                        music: musicTrack,
                        location: locationItem,
                      });
                      pushToast(t.composer.draftSavedToast);
                      resetForm();
                      closeComposer();
                    }}
                    className="h-[48px] text-[15px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                  >
                    {t.composer.saveDraftConfirm}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowDraftConfirm(false)}
                  className="h-[48px] text-[15px] font-medium text-[var(--muted)] hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  {locale === 'ru' ? 'Продолжить редактирование' : 'Continue editing'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
};
