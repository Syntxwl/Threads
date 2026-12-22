import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Columns2, Loader2, RefreshCw } from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { InlineComposer } from '../../components/composer/InlineComposer';
import { PostCard } from '../../components/posts/PostCard';
import { Avatar } from '../../components/ui/Avatar';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { Dropdown } from '../../components/ui/Dropdown';
import {
  FeedColumnAddIcon,
  FeedMoreCircleIcon,
} from '../../components/navigation/SidebarIcons';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { usePullToRefresh } from '../../hooks/usePullToRefresh';

export const HomePage: React.FC = () => {
  const [feedMenuOpen, setFeedMenuOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const posts = useAppStore((s) => s.posts);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const hasMorePosts = useAppStore((s) => s.hasMorePosts);
  const isLoadingFeed = useAppStore((s) => s.isLoadingFeed);
  const feedHydratedTab = useAppStore((s) => s.feedHydratedTab);
  const feedError = useAppStore((s) => s.feedError);
  const loadFeed = useAppStore((s) => s.loadFeed);
  const loadMoreFeed = useAppStore((s) => s.loadMoreFeed);
  const lists = useAppStore((s) => s.lists);
  const activeFeed = useAppStore((s) => s.activeFeed);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const pinColumn = useAppStore((s) => s.pinColumn);
  const openComposer = useAppStore((s) => s.openComposer);
  const setCreateFeedOpen = useAppStore((s) => s.setCreateFeedOpen);
  const setMobileFeedsDrawerOpen = useAppStore((s) => s.setMobileFeedsDrawerOpen);
  const feedRefreshState = useAppStore((s) => s.feedRefreshState);
  const setFeedPullState = useAppStore((s) => s.setFeedPullState);
  const triggerFeedRefresh = useAppStore((s) => s.triggerFeedRefresh);
  const isComposerOpen = useAppStore((s) => s.isComposerOpen);
  const isMobileFeedsDrawerOpen = useAppStore((s) => s.isMobileFeedsDrawerOpen);
  const isCreateFeedOpen = useAppStore((s) => s.isCreateFeedOpen);
  const isFeedEditorOpen = useAppStore((s) => s.isFeedEditorOpen);
  const isEditProfileOpen = useAppStore((s) => s.isEditProfileOpen);
  const isLogoutConfirmOpen = useAppStore((s) => s.isLogoutConfirmOpen);
  const lightbox = useAppStore((s) => s.lightbox);
  const { t, locale } = useTranslation();

  useEffect(() => {
    if (!isBackendConnected) return;
    // Skip redundant initial request when hydrateForSession is already loading or just loaded this tab
    if (isLoadingFeed) return;
    if (feedHydratedTab === activeFeed && !feedError) return;
    void loadFeed({ reset: true, tab: activeFeed });
  }, [activeFeed, isBackendConnected, feedHydratedTab, isLoadingFeed, feedError, loadFeed]);

  const refreshing = feedRefreshState === 'refreshing';
  const pullEnabled =
    !isComposerOpen &&
    !isMobileFeedsDrawerOpen &&
    !isCreateFeedOpen &&
    !isFeedEditorOpen &&
    !isEditProfileOpen &&
    !isLogoutConfirmOpen &&
    !lightbox;

  const me = currentUserId ? users.find((u) => u.id === currentUserId) ?? null : null;
  const activeCustomList = lists.find((l) => l.id === activeFeed);

  const feedLabel =
    activeFeed === 'for_you'
      ? t.home.title
      : activeFeed === 'following'
      ? t.home.followingTitle
      : activeFeed === 'ghost_posts'
      ? t.feedEditor.ghostPosts
      : activeFeed === 'ai_threads'
      ? t.feedEditor.aiThreads
      : activeFeed === 'tech_threads'
      ? t.feedEditor.techThreads
      : activeFeed === 'liked'
      ? t.home.likedTitle
      : activeCustomList?.name ?? t.home.title;

  const isPrimaryMobileFeed = activeFeed === 'for_you' || activeFeed === 'following';

  const filteredPosts = useMemo(() => {
    const topLevel = posts.filter((p) => !p.parentPostId);
    if (activeFeed === 'for_you') return topLevel;
    if (activeFeed === 'following') {
      const followedIds = new Set(users.filter((u) => u.isFollowing).map((u) => u.id));
      return topLevel.filter((p) => followedIds.has(p.authorId));
    }
    if (activeFeed === 'liked') return topLevel.filter((p) => p.isLiked);
    return topLevel.filter((p) => p.feedCategories.includes(activeFeed));
  }, [posts, users, activeFeed]);

  const triggerRefresh = () => {
    void triggerFeedRefresh({
      errorMessage: t.backend.unavailableAction,
      notifyWhenUnconfigured: true,
    });
  };

  const { pullOffset, isDragging } = usePullToRefresh({
    enabled: pullEnabled,
    isRefreshing: refreshing,
    onPullStateChange: setFeedPullState,
    onRefresh: triggerRefresh,
  });

  const emptyStateCopy =
    activeFeed === 'following'
      ? { title: t.home.emptyFollowing, sub: t.home.emptyFollowingSub }
      : activeFeed === 'liked'
      ? { title: t.home.emptyLiked, sub: t.home.emptyLikedSub }
      : { title: t.home.emptyFeed, sub: t.home.emptyFeedSub };

  // Plain bold title without chevron matching ORIGINAL reference screenshot (Desktop)
  const titleControl = (
    <div className="relative">
      <button
        type="button"
        onClick={() => setFeedMenuOpen((v) => !v)}
        className="inline-flex items-center text-[15.5px] font-bold text-[var(--foreground)] hover:opacity-80 transition-opacity cursor-pointer"
      >
        <span>{feedLabel}</span>
      </button>

      <Dropdown
        open={feedMenuOpen}
        onClose={() => setFeedMenuOpen(false)}
        align="left"
        options={[
          { id: 'for_you', label: t.home.title, onClick: () => setActiveFeed('for_you') },
          { id: 'following', label: t.home.followingTitle, onClick: () => setActiveFeed('following') },
          { id: 'liked', label: t.home.likedTitle, onClick: () => setActiveFeed('liked') },
          ...lists.map((list, i) => ({
            id: list.id,
            label: list.name,
            dividerAbove: i === 0,
            onClick: () => setActiveFeed(list.id),
          })),
        ]}
      />
    </div>
  );

  // Desktop top-right controls order: LEFT = [|+] Create/Add feed, RIGHT = (•••) Options
  const headerRight = (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={t.columns.createNewFeed}
        title={t.columns.createNewFeed}
        onClick={() => setCreateFeedOpen(true)}
        className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
      >
        <FeedColumnAddIcon className="w-[20px] h-[20px]" />
      </button>

      <div className="relative">
        <button
          type="button"
          aria-label={t.columns.pinColumn}
          title={t.columns.pinColumn}
          onClick={() => setOptionsOpen((v) => !v)}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          <FeedMoreCircleIcon className="w-[20px] h-[20px]" />
        </button>

        <Dropdown
          open={optionsOpen}
          onClose={() => setOptionsOpen(false)}
          widthClass="w-[236px]"
          options={[
            {
              id: 'pin_search',
              label: `${t.columns.pinColumn}: ${t.nav.search}`,
              icon: <Columns2 className="w-4 h-4" />,
              onClick: () => pinColumn('search'),
            },
            {
              id: 'pin_activity',
              label: `${t.columns.pinColumn}: ${t.nav.activity}`,
              icon: <Columns2 className="w-4 h-4" />,
              onClick: () => pinColumn('activity'),
            },
            {
              id: 'pin_profile',
              label: `${t.columns.pinColumn}: ${t.nav.profile}`,
              icon: <Columns2 className="w-4 h-4" />,
              onClick: () => pinColumn('profile'),
            },
            {
              id: 'pin_insights',
              label: `${t.columns.pinColumn}: ${t.nav.insights}`,
              icon: <Columns2 className="w-4 h-4" />,
              onClick: () => pinColumn('insights'),
            },
            {
              id: 'refresh',
              label: t.home.refreshFeed,
              icon: <RefreshCw className="w-4 h-4" />,
              dividerAbove: true,
              onClick: triggerRefresh,
            },
          ]}
        />
      </div>
    </div>
  );

  return (
    <CenterColumn title={titleControl} rightSlot={headerRight} hideMobileHeader>
      {/* Mobile-only compact feed switcher matching Threads iOS */}
      {isPrimaryMobileFeed ? (
        <div className="md:hidden sticky top-[48px] z-20 grid grid-cols-2 border-b border-[var(--border)] bg-[var(--background)]/92 backdrop-blur-xl">
          <button
            type="button"
            onClick={() => setActiveFeed('for_you')}
            className={`h-[42px] text-[14.5px] font-semibold relative flex items-center justify-center transition-colors cursor-pointer ${
              activeFeed === 'for_you' ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
            }`}
          >
            <span>{t.home.title}</span>
            {activeFeed === 'for_you' && (
              <motion.span
                layoutId="mobileHomeFeedUnderline"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--foreground)]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveFeed('following')}
            className={`h-[42px] text-[14.5px] font-semibold relative flex items-center justify-center transition-colors cursor-pointer ${
              activeFeed === 'following' ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
            }`}
          >
            <span>{t.home.followingTitle}</span>
            {activeFeed === 'following' && (
              <motion.span
                layoutId="mobileHomeFeedUnderline"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--foreground)]"
              />
            )}
          </button>
        </div>
      ) : (
        <div className="md:hidden sticky top-[48px] z-20 h-[42px] px-4 border-b border-[var(--border)] bg-[var(--background)]/92 backdrop-blur-xl flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileFeedsDrawerOpen(true)}
            className="text-[14.5px] font-bold text-[var(--foreground)] truncate cursor-pointer"
          >
            {feedLabel}
          </button>
          <button
            type="button"
            onClick={() => setActiveFeed('for_you')}
            className="text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {t.home.title}
          </button>
        </div>
      )}

      <div
        style={
          pullOffset > 0 || isDragging
            ? {
                transform: `translate3d(0, ${pullOffset.toFixed(1)}px, 0)`,
                transition: isDragging
                  ? 'none'
                  : 'transform 280ms cubic-bezier(0.22, 1, 0.36, 1)',
                willChange: 'transform',
              }
            : undefined
        }
      >
        {/* Mobile inline quick-compose strip matching iPhone Threads video (00:00, 00:09, 01:18) */}
        <button
          type="button"
          onClick={() => openComposer()}
          className="md:hidden w-full px-4 py-3.5 border-b border-[var(--border)] flex items-center gap-3 text-left active:bg-[var(--surface-hover)]/45 transition-colors cursor-pointer"
        >
          <Avatar user={me} size="md" />
          <div className="min-w-0 flex-1">
            <p className="text-[14.5px] font-semibold text-[var(--foreground)] leading-tight truncate">
              {me?.username ?? t.nav.profile}
            </p>
            <p className="text-[14.5px] text-[var(--muted)] leading-snug mt-0.5 truncate">
              {t.home.whatsNew}
            </p>
          </div>
        </button>

        {/* Desktop inline composer (untouched) */}
        <div className="hidden md:block">
          <InlineComposer />
        </div>

        {(refreshing || (isLoadingFeed && filteredPosts.length === 0)) ? (
          <LoadingState rows={3} />
        ) : feedError && filteredPosts.length === 0 ? (
          <EmptyState
            title={locale === 'ru' ? 'Не удалось загрузить ленту' : 'Failed to load feed'}
            description={feedError}
            action={
              <button
                type="button"
                onClick={() => void loadFeed({ reset: true, tab: activeFeed })}
                className="h-[36px] px-4 rounded-full border border-[var(--border-strong)] text-[13.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
              >
                {locale === 'ru' ? 'Повторить' : 'Retry'}
              </button>
            }
          />
        ) : filteredPosts.length === 0 ? (
          <EmptyState title={emptyStateCopy.title} description={emptyStateCopy.sub} />
        ) : (
          <motion.div
            initial={{ opacity: 0.01 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          >
            {filteredPosts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
            {hasMorePosts && (
              <div className="py-5 flex justify-center">
                <button
                  type="button"
                  disabled={isLoadingFeed}
                  onClick={() => void loadMoreFeed()}
                  className="h-[38px] px-5 rounded-full border border-[var(--border-strong)] text-[13.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                >
                  {isLoadingFeed && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{locale === 'ru' ? 'Загрузить ещё' : 'Load more'}</span>
                </button>
              </div>
            )}
          </motion.div>
        )}
      </div>
    </CenterColumn>
  );
};
