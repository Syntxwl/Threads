import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowUp,
  Bell,
  BellOff,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Link2,
  Loader2,
  Maximize2,
  MessageCircle,
  MoreHorizontal,
  X,
} from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { PostCard } from '../../components/posts/PostCard';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/buttons/Button';
import { Dropdown } from '../../components/ui/Dropdown';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { useVisualViewport } from '../../hooks/useVisualViewport';
import { feedAdapter, getLocalizedPostErrorMessage } from '../../services/feedAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { PostItem } from '../../types';
import {
  buildReplyBranches,
  canNavigateBackInApp,
  collectAncestorChain,
  resolveRootPostId,
} from '../../utils/threadTree';

const MAX_INLINE_DESCENDANTS = 2;

/**
 * Dedicated Thread Discussion view ("Ветка").
 * Matches original Threads mobile & desktop UX:
 * - Ancestor context chain when opening a reply URL (/post/:replyId)
 * - Original post clearly separated from replies below
 * - Real nested replies tree (post -> reply -> reply-to-reply)
 * - Targeted reply flow (replying to the post or to a specific comment)
 * - Sticky bottom pill bar ("Добавьте ответ...") aware of mobile keyboard & safe-area
 */
export const ThreadPage: React.FC = () => {
  const { postId } = useParams<{ postId: string }>();
  const navigate = useNavigate();

  const [sortBy, setSortBy] = useState<'popular' | 'recent'>('popular');
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [notifyEnabled, setNotifyEnabled] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyTargetId, setReplyTargetId] = useState<string | null>(null);
  const [expandedBranches, setExpandedBranches] = useState<Record<string, boolean>>({});
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submittingReply, setSubmittingReply] = useState(false);
  const [replyError, setReplyError] = useState<string | null>(null);

  const mobileInputRef = useRef<HTMLInputElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);

  const posts = useAppStore((s) => s.posts);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const upsertPosts = useAppStore((s) => s.upsertPosts);
  const adjustPostRepliesCount = useAppStore((s) => s.adjustPostRepliesCount);
  const openComposer = useAppStore((s) => s.openComposer);
  const pushToast = useAppStore((s) => s.pushToast);
  const { keyboardHeight } = useVisualViewport();
  const { t, locale } = useTranslation();

  const fetchThreadData = useCallback(async () => {
    if (!postId || !isSupabaseConfigured()) return;
    setLoadingThread(true);
    setLoadError(null);
    const res = await feedAdapter.fetchThread(postId, currentUserId);
    setLoadingThread(false);
    if (!res.ok) {
      setLoadError(getLocalizedPostErrorMessage(res.code, locale, 'load'));
      return;
    }
    if (res.users?.length) upsertUsers(res.users);
    const batch = [res.post, ...(res.replies ?? [])].filter(
      (p): p is NonNullable<typeof p> => Boolean(p)
    );
    if (batch.length) upsertPosts(batch);
  }, [postId, currentUserId, locale, upsertUsers, upsertPosts]);

  useEffect(() => {
    setReplyTargetId(null);
    setReplyText('');
    setReplyError(null);
    setExpandedBranches({});
    void fetchThreadData();
  }, [postId, fetchThreadData]);

  const post = postId ? posts.find((p) => p.id === postId) : undefined;
  const postAuthor = post ? users.find((u) => u.id === post.authorId) : undefined;
  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;

  const ancestors = useMemo(
    () => (postId ? collectAncestorChain(posts, postId) : []),
    [posts, postId]
  );

  const replyBranches = useMemo(
    () => (postId ? buildReplyBranches(posts, postId, sortBy) : []),
    [posts, postId, sortBy]
  );

  const totalLoadedReplies = useMemo(
    () => replyBranches.reduce((sum, b) => sum + 1 + b.totalDescendants, 0),
    [replyBranches]
  );

  const activeReplyTarget = useMemo(() => {
    if (!post) return undefined;
    if (replyTargetId && replyTargetId !== post.id) {
      return posts.find((p) => p.id === replyTargetId) ?? post;
    }
    return post;
  }, [post, posts, replyTargetId]);

  const activeReplyAuthor = activeReplyTarget
    ? users.find((u) => u.id === activeReplyTarget.authorId)
    : postAuthor;

  const isTargetingSpecificReply = Boolean(
    post && activeReplyTarget && activeReplyTarget.id !== post.id
  );

  const focusReplyInput = useCallback((target?: PostItem) => {
    if (target) {
      setReplyTargetId(target.id);
    }
    setReplyError(null);
    window.requestAnimationFrame(() => {
      const isDesktop = window.innerWidth >= 768;
      const input = isDesktop ? desktopInputRef.current : mobileInputRef.current;
      input?.focus();
    });
  }, []);

  const handleOpenReplyComposer = () => {
    if (!post) return;
    const target = activeReplyTarget ?? post;
    openComposer({
      replyToPostId: target.id,
      replyRootPostId: resolveRootPostId(target),
    });
  };

  const handleBack = () => {
    if (canNavigateBackInApp()) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const handleSubmitReply = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    const target = activeReplyTarget ?? post;
    if (!trimmed || !target || submittingReply) return;
    if (!isBackendConnected || !currentUserId) {
      const msg = t.backend.unavailableAction;
      setReplyError(msg);
      pushToast(msg);
      return;
    }

    setSubmittingReply(true);
    setReplyError(null);
    const res = await feedAdapter.createThreadPost({
      authorId: currentUserId,
      segments: [{ content: trimmed }],
      parentPostId: target.id,
      rootPostId: resolveRootPostId(target),
      replyToUsername: activeReplyAuthor?.username,
    });
    setSubmittingReply(false);

    if (!res.ok || !res.data) {
      const errMsg = getLocalizedPostErrorMessage(res.code, locale, 'reply');
      setReplyError(errMsg);
      pushToast(errMsg);
      return;
    }

    upsertUsers(res.data.users);
    upsertPosts(res.data.posts);
    adjustPostRepliesCount(target.id, 1);
    // Keep nested branch visible immediately after replying inside it.
    if (target.id !== post?.id) {
      setExpandedBranches((prev) => ({
        ...prev,
        [target.id]: true,
        ...(target.parentPostId ? { [target.parentPostId]: true } : {}),
      }));
    }
    setReplyText('');
    setReplyTargetId(null);
    pushToast(t.post.replyPostedToast);
  };

  const displayedRepliesCount = post ? Math.max(post.repliesCount, replyBranches.length) : 0;
  const replyInputPlaceholder = isTargetingSpecificReply && activeReplyAuthor?.username
    ? `${t.post.replyingToInline} @${activeReplyAuthor.username}...`
    : t.post.replyPlaceholderMobile;

  return (
    <div className="w-full flex flex-col min-w-0">
      {/* Dedicated iOS Mobile Thread Header */}
      <header className="md:hidden sticky top-0 z-30 w-full pt-safe bg-[var(--background)]/92 backdrop-blur-xl border-b border-[var(--border)]">
        <div className="h-[48px] px-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleBack}
            aria-label={t.common.back}
            className="w-11 h-11 -ml-1.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
          >
            <ChevronLeft className="w-[26px] h-[26px]" strokeWidth={2} />
          </button>

          <div className="flex-1 min-w-0 text-center">
            <h1 className="text-[16px] font-bold text-[var(--foreground)] leading-tight truncate">
              {t.post.threadTitle}
            </h1>
            {post && displayedRepliesCount > 0 && (
              <p className="text-[11.5px] text-[var(--muted)] leading-tight tabular-nums">
                {displayedRepliesCount} {t.post.threadReplies.toLowerCase()}
              </p>
            )}
          </div>

          <div className="flex items-center gap-0.5 relative">
            <button
              type="button"
              onClick={() => {
                setNotifyEnabled((v) => !v);
                pushToast(
                  !notifyEnabled
                    ? locale === 'ru'
                      ? 'Уведомления о ветке включены'
                      : 'Thread notifications turned on'
                    : locale === 'ru'
                    ? 'Уведомления о ветке выключены'
                    : 'Thread notifications turned off'
                );
              }}
              aria-label={t.settings.sections.notifications}
              className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              {notifyEnabled ? (
                <BellOff className="w-[19px] h-[19px]" strokeWidth={1.8} />
              ) : (
                <Bell className="w-[19px] h-[19px]" strokeWidth={1.8} />
              )}
            </button>
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              aria-label="Thread options"
              className="w-10 h-10 -mr-1 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <MoreHorizontal className="w-[20px] h-[20px]" />
            </button>
            <Dropdown
              open={headerMenuOpen}
              onClose={() => setHeaderMenuOpen(false)}
              align="right"
              options={[
                {
                  id: 'copy',
                  label: t.post.copyLink,
                  icon: <Link2 className="w-4 h-4" />,
                  onClick: () => {
                    navigator.clipboard?.writeText(window.location.href).catch(() => {});
                    pushToast(t.post.linkCopied);
                  },
                },
              ]}
            />
          </div>
        </div>
      </header>

      <CenterColumn title={t.post.threadTitle} showBack hideMobileHeader>
        {loadingThread && !post ? (
          <LoadingState rows={3} />
        ) : loadError && !post ? (
          <EmptyState
            icon={<MessageCircle className="w-5 h-5" />}
            title={t.post.loadErrorTitle}
            description={loadError}
            action={
              <Button variant="outline" onClick={() => void fetchThreadData()}>
                {t.post.retry}
              </Button>
            }
          />
        ) : !post ? (
          <EmptyState
            icon={<MessageCircle className="w-5 h-5" />}
            title={t.post.postNotFound}
            description={t.post.postNotFoundSub}
            action={
              <Button variant="outline" onClick={() => navigate('/')}>
                {t.post.backToFeed}
              </Button>
            }
          />
        ) : (
          <div className="pb-28 md:pb-6">
            {/* Ancestor context when opening a nested reply URL (/post/:replyId) */}
            {ancestors.length > 0 && (
              <div>
                {ancestors.map((ancestor) => (
                  <PostCard
                    key={ancestor.id}
                    post={ancestor}
                    showThreadLine
                    hideBorder
                    compact
                  />
                ))}
              </div>
            )}

            {/* Focused Original Post */}
            <PostCard
              post={post}
              disableDetailClick
              showThreadLine={replyBranches.length > 0}
              hideReplyToBanner={ancestors.length > 0}
              onReplyClick={(target) => focusReplyInput(target)}
            />

            {/* Sort & View Activity row */}
            <div className="px-4 sm:px-6 py-3 border-b border-[var(--border)] flex items-center justify-between gap-3">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSortMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--foreground)] hover:opacity-80 cursor-pointer"
                >
                  <span>{sortBy === 'popular' ? t.post.popular : t.post.recent}</span>
                  <ChevronDown className="w-4 h-4 text-[var(--muted)]" />
                </button>
                <Dropdown
                  open={sortMenuOpen}
                  onClose={() => setSortMenuOpen(false)}
                  align="left"
                  options={[
                    { id: 'popular', label: t.post.popular, onClick: () => setSortBy('popular') },
                    { id: 'recent', label: t.post.recent, onClick: () => setSortBy('recent') },
                  ]}
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  pushToast(
                    locale === 'ru'
                      ? `Лайков: ${post.likesCount} · Ответов: ${Math.max(post.repliesCount, totalLoadedReplies)} · Репостов: ${post.repostsCount}`
                      : `Likes: ${post.likesCount} · Replies: ${Math.max(post.repliesCount, totalLoadedReplies)} · Reposts: ${post.repostsCount}`
                  )
                }
                className="inline-flex items-center gap-1 text-[13px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
              >
                <span>{t.post.viewActivity}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Desktop Inline Reply Form */}
            <form
              onSubmit={(e) => void handleSubmitReply(e)}
              className="hidden md:block px-6 py-3.5 border-b border-[var(--border)]"
            >
              {isTargetingSpecificReply && activeReplyAuthor?.username && (
                <div className="mb-2 flex items-center justify-between gap-2 text-[12.5px] text-[var(--muted)]">
                  <span>
                    {t.post.replyingToInline}{' '}
                    <span className="font-semibold text-[var(--accent)]">
                      @{activeReplyAuthor.username}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTargetId(null)}
                    className="inline-flex items-center gap-1 text-[12px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{t.common.cancel}</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-3">
                <Avatar user={me} size="sm" />
                <input
                  ref={desktopInputRef}
                  type="text"
                  value={replyText}
                  onChange={(e) => {
                    setReplyText(e.target.value);
                    if (replyError) setReplyError(null);
                  }}
                  placeholder={
                    isBackendConnected ? replyInputPlaceholder : t.backend.notConnectedInline
                  }
                  disabled={!isBackendConnected || submittingReply}
                  className="flex-1 h-[38px] px-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] disabled:opacity-60 focus:border-[var(--border-strong)] focus:outline-none"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={submittingReply}
                  onClick={handleOpenReplyComposer}
                  aria-label={t.composer.replyTitle}
                >
                  <Maximize2 className="w-4 h-4" />
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  variant="primary"
                  disabled={!isBackendConnected || !replyText.trim() || submittingReply}
                >
                  {submittingReply ? <Loader2 className="w-4 h-4 animate-spin" /> : t.post.reply}
                </Button>
              </div>

              {replyError && (
                <p role="alert" className="mt-2 text-[12.5px] text-[var(--danger)]">
                  {replyError}
                </p>
              )}
            </form>

            {/* Replies List with Nested Branch Continuity */}
            {loadingThread && replyBranches.length === 0 ? (
              <LoadingState rows={2} />
            ) : loadError && replyBranches.length === 0 ? (
              <EmptyState
                title={t.post.loadErrorTitle}
                description={loadError}
                action={
                  <Button variant="outline" size="sm" onClick={() => void fetchThreadData()}>
                    {t.post.retry}
                  </Button>
                }
              />
            ) : replyBranches.length === 0 ? (
              <EmptyState title={t.post.noRepliesYet} />
            ) : (
              <div>
                {replyBranches.map(({ reply, descendants }) => {
                  const isExpanded = Boolean(expandedBranches[reply.id]);
                  const visibleDescendants = isExpanded
                    ? descendants
                    : descendants.slice(0, MAX_INLINE_DESCENDANTS);
                  const hiddenCount = Math.max(0, descendants.length - visibleDescendants.length);

                  return (
                    <section key={reply.id} className="border-b border-[var(--border)]">
                      <PostCard
                        post={reply}
                        isOriginalAuthor={reply.authorId === post.authorId}
                        showThreadLine={visibleDescendants.length > 0}
                        hideBorder
                        hideReplyToBanner={reply.parentPostId === post.id}
                        onReplyClick={(target) => focusReplyInput(target)}
                      />

                      {visibleDescendants.length > 0 && (
                        <div className="relative">
                          {visibleDescendants.map(({ post: child, depth }, childIdx) => {
                            const hasMoreBelow =
                              childIdx < visibleDescendants.length - 1 || hiddenCount > 0;
                            const indentClass =
                              depth >= 3
                                ? 'pl-10 sm:pl-14'
                                : depth === 2
                                ? 'pl-7 sm:pl-10'
                                : 'pl-4 sm:pl-6';

                            return (
                              <div key={child.id} className={indentClass}>
                                <PostCard
                                  post={child}
                                  compact
                                  hideBorder
                                  isOriginalAuthor={child.authorId === post.authorId}
                                  showThreadLine={hasMoreBelow}
                                  onReplyClick={(target) => focusReplyInput(target)}
                                />
                              </div>
                            );
                          })}

                          {hiddenCount > 0 && (
                            <div className="pl-12 sm:pl-16 pb-3 flex items-center gap-4">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedBranches((prev) => ({
                                    ...prev,
                                    [reply.id]: true,
                                  }))
                                }
                                className="text-[13px] font-medium text-[var(--accent)] hover:underline cursor-pointer"
                              >
                                {t.post.showMoreReplies}: {hiddenCount}
                              </button>
                              <button
                                type="button"
                                onClick={() => navigate(`/post/${reply.id}`)}
                                className="text-[13px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                              >
                                {t.post.openThread}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </CenterColumn>

      {/* Mobile Keyboard-Aware Sticky Bottom Reply Bar (zero overlap with MobileBottomNav) */}
      {post && (
        <div
          className="md:hidden fixed left-0 right-0 z-40 bg-[var(--background)]/94 backdrop-blur-xl border-t border-[var(--border)] px-3 pt-2 transition-[bottom] duration-150"
          style={{
            bottom: keyboardHeight > 0 ? `${keyboardHeight}px` : '0px',
            paddingBottom:
              keyboardHeight > 0 ? '8px' : 'calc(env(safe-area-inset-bottom, 0px) + 10px)',
          }}
        >
          {isTargetingSpecificReply && activeReplyAuthor?.username && (
            <div className="mb-1.5 px-2 flex items-center justify-between gap-2 text-[12px] text-[var(--muted)]">
              <span className="truncate">
                {t.post.replyingToInline}{' '}
                <span className="font-semibold text-[var(--accent)]">
                  @{activeReplyAuthor.username}
                </span>
              </span>
              <button
                type="button"
                onClick={() => setReplyTargetId(null)}
                aria-label={t.common.cancel}
                className="w-6 h-6 rounded-full flex items-center justify-center text-[var(--muted)] active:bg-[var(--surface-hover)] cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {replyError && (
            <p role="alert" className="mb-1.5 px-2 text-[12px] text-[var(--danger)]">
              {replyError}
            </p>
          )}

          <form
            onSubmit={(e) => void handleSubmitReply(e)}
            className="flex items-center gap-2 rounded-full bg-[var(--surface-elevated)] border border-[var(--border)] pl-2 pr-2 h-[44px]"
          >
            <Avatar user={me} size="xs" />
            <input
              ref={mobileInputRef}
              type="text"
              value={replyText}
              onChange={(e) => {
                setReplyText(e.target.value);
                if (replyError) setReplyError(null);
              }}
              disabled={submittingReply}
              placeholder={replyInputPlaceholder}
              className="flex-1 min-w-0 bg-transparent text-[16px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
            />
            {replyText.trim() ? (
              <button
                type="submit"
                disabled={submittingReply}
                aria-label={t.post.reply}
                className="w-8 h-8 rounded-full bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] flex items-center justify-center active:scale-90 transition-transform cursor-pointer shrink-0 disabled:opacity-60"
              >
                {submittingReply ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" strokeWidth={2.4} />
                )}
              </button>
            ) : (
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenReplyComposer}
                  aria-label={t.composer.addImage}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <ImageIcon className="w-[17px] h-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={handleOpenReplyComposer}
                  aria-label={t.composer.addGif}
                  className="px-1.5 py-0.5 rounded-[5px] border border-[var(--muted)] text-[9.5px] font-extrabold text-[var(--muted)] hover:text-[var(--foreground)] leading-none cursor-pointer"
                >
                  GIF
                </button>
                <button
                  type="button"
                  onClick={handleOpenReplyComposer}
                  aria-label={t.composer.replyTitle}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
