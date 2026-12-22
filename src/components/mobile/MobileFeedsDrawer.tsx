import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BarChart2,
  Bookmark,
  Check,
  Heart,
  Pencil,
  Plus,
  Send,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  EphemeralFeedIcon,
  FeedClusterBadge,
} from '../navigation/SidebarIcons';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { FeedOrderId, FeedTab } from '../../types';

export const MOBILE_DRAWER_WIDTH = 296;

/**
 * Authentic iPhone Threads slide-out Feeds drawer ("Ленты", video 00:16–00:20 & 01:12–01:20).
 * Pairs with MainLayout's synchronized horizontal shift so the main screen smoothly slides right
 * while the drawer reveals from the left with dim scrim and full swipe-to-close support.
 */
export const MobileFeedsDrawer: React.FC = () => {
  const isOpen = useAppStore((s) => s.isMobileFeedsDrawerOpen);
  const setOpen = useAppStore((s) => s.setMobileFeedsDrawerOpen);
  const activeFeed = useAppStore((s) => s.activeFeed);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const feedOrder = useAppStore((s) => s.feedOrder);
  const lists = useAppStore((s) => s.lists);
  const setCreateFeedOpen = useAppStore((s) => s.setCreateFeedOpen);
  const setFeedEditorOpen = useAppStore((s) => s.setFeedEditorOpen);
  const isSuperAdmin = useAppStore((s) => s.isSuperAdmin);
  const setAccountSwitcherOpen = useAppStore((s) => s.setAccountSwitcherOpen);
  const unreadMessagesCount = useAppStore((s) =>
    s.conversations.reduce((acc, c) => acc + c.unreadCount, 0)
  );

  const navigate = useNavigate();
  const location = useLocation();
  const { t, locale } = useTranslation();

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, setOpen]);

  const handleSelectFeed = (feed: FeedTab) => {
    setActiveFeed(feed);
    setOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
    }
  };

  const handleNavigate = (path: string) => {
    setOpen(false);
    navigate(path);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = Math.abs(touch.clientY - touchStartRef.current.y);
    touchStartRef.current = null;
    // Swipe left to close drawer
    if (dx < -48 && dy < 72) {
      setOpen(false);
    }
  };

  const renderFeedRow = (id: FeedOrderId) => {
    const isSelected = location.pathname === '/' && activeFeed === id;

    let title: string;
    let trailing: React.ReactNode = null;

    switch (id) {
      case 'for_you':
        title = t.feedEditor.forYou;
        break;
      case 'following':
        title = t.feedEditor.following;
        break;
      case 'ghost_posts':
        title = t.feedEditor.ghostPosts;
        trailing = (
          <EphemeralFeedIcon className="w-[22px] h-[22px] text-[var(--foreground)] shrink-0" />
        );
        break;
      case 'ai_threads':
        title = t.feedEditor.aiThreads;
        trailing = <FeedClusterBadge variant="ai" className="w-[26px] h-[24px] shrink-0" />;
        break;
      case 'tech_threads':
        title = t.feedEditor.techThreads;
        trailing = <FeedClusterBadge variant="tech" className="w-[26px] h-[24px] shrink-0" />;
        break;
    }

    return (
      <button
        key={id}
        type="button"
        onClick={() => handleSelectFeed(id)}
        className={`w-full min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors active:bg-[var(--surface-active)] cursor-pointer ${
          isSelected ? 'bg-[var(--surface-hover)]/80' : 'hover:bg-[var(--surface-hover)]/50'
        }`}
      >
        <span className="min-w-0 flex-1 flex items-center gap-2">
          <span
            className={`text-[15.5px] leading-snug truncate ${
              isSelected
                ? 'font-bold text-[var(--foreground)]'
                : 'font-semibold text-[var(--foreground)]'
            }`}
          >
            {title}
          </span>
        </span>
        <span className="flex items-center gap-2 shrink-0">
          {trailing}
          {isSelected && <Check className="w-4 h-4 text-[var(--foreground)]" strokeWidth={2.4} />}
        </span>
      </button>
    );
  };

  const pinnedLists = lists.filter((l) => l.pinned);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="md:hidden fixed inset-0 z-50"
          role="dialog"
          aria-modal="true"
          aria-label={t.nav.feeds}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {/* Dim scrim covering the right-shifted main screen */}
          <motion.button
            type="button"
            aria-label={t.common.close}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
            onClick={() => setOpen(false)}
            className="fixed inset-0 bg-black/50 cursor-pointer"
          />

          {/* Slide-out Left Feeds Panel */}
          <motion.aside
            initial={{ x: -MOBILE_DRAWER_WIDTH }}
            animate={{ x: 0 }}
            exit={{ x: -MOBILE_DRAWER_WIDTH }}
            transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}
            style={{ width: `min(82vw, ${MOBILE_DRAWER_WIDTH}px)` }}
            className="fixed top-0 left-0 bottom-0 z-10 bg-[var(--background)] border-r border-[var(--border)] flex flex-col pt-safe pb-safe overflow-hidden"
          >
            {/* Header Row: «Ленты» + (+) Create + (Pencil) Edit */}
            <div className="px-4 pt-4 pb-3 flex items-center justify-between gap-2 shrink-0">
              <h2 className="text-[26px] font-extrabold tracking-[-0.025em] text-[var(--foreground)] leading-none">
                {t.nav.feeds}
              </h2>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setCreateFeedOpen(true);
                  }}
                  aria-label={t.columns.createNewFeed}
                  className="w-9 h-9 rounded-full border border-[var(--border-strong)] bg-[var(--surface)] flex items-center justify-center text-[var(--foreground)] active:scale-92 transition-transform cursor-pointer"
                >
                  <Plus className="w-[18px] h-[18px]" strokeWidth={2} />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setFeedEditorOpen(true);
                  }}
                  aria-label={t.feedEditor.title}
                  className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-92 transition-transform cursor-pointer"
                >
                  <Pencil className="w-[18px] h-[18px]" strokeWidth={1.9} />
                </button>
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto no-scrollbar px-4 pb-6 space-y-3.5">
              {/* Two Equal Quick Action Cards: Likes (Heart) & Saved (Bookmark) — video 00:17 */}
              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => handleSelectFeed('liked')}
                  aria-label={t.moreMenu.yourLikes}
                  className={`h-[48px] rounded-[14px] border flex items-center justify-center transition-colors active:scale-[0.97] cursor-pointer ${
                    location.pathname === '/' && activeFeed === 'liked'
                      ? 'bg-[var(--surface-active)] border-[var(--border-strong)] text-[var(--foreground)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Heart
                    className="w-[20px] h-[20px]"
                    strokeWidth={1.85}
                    fill={
                      location.pathname === '/' && activeFeed === 'liked'
                        ? 'currentColor'
                        : 'none'
                    }
                  />
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('/saved')}
                  aria-label={t.nav.saved}
                  className={`h-[48px] rounded-[14px] border flex items-center justify-center transition-colors active:scale-[0.97] cursor-pointer ${
                    location.pathname === '/saved'
                      ? 'bg-[var(--surface-active)] border-[var(--border-strong)] text-[var(--foreground)]'
                      : 'bg-[var(--surface)] border-[var(--border)] text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <Bookmark
                    className="w-[20px] h-[20px]"
                    strokeWidth={1.85}
                    fill={location.pathname === '/saved' ? 'currentColor' : 'none'}
                  />
                </button>
              </div>

              {/* Main Feeds Grouped Card — video 00:17–00:19 */}
              <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                {feedOrder.map(renderFeedRow)}
                {pinnedLists.map((list) => {
                  const isSelected = location.pathname === '/' && activeFeed === list.id;
                  return (
                    <button
                      key={list.id}
                      type="button"
                      onClick={() => handleSelectFeed(list.id)}
                      className={`w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left transition-colors active:bg-[var(--surface-active)] cursor-pointer ${
                        isSelected ? 'bg-[var(--surface-hover)]/80' : ''
                      }`}
                    >
                      <span className="text-[15.5px] font-semibold text-[var(--foreground)] truncate">
                        {list.name}
                      </span>
                      {isSelected && <Check className="w-4 h-4 text-[var(--foreground)] shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {/* Secondary Quick Destinations (Messages, Insights, Settings) */}
              <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleNavigate('/messages')}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)]/50 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 text-[15px] font-medium text-[var(--foreground)]">
                    <Send className="w-[18px] h-[18px] text-[var(--muted)]" strokeWidth={1.8} />
                    <span>{t.nav.messages}</span>
                  </span>
                  {unreadMessagesCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1.5 rounded-full bg-[var(--danger)] text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
                      {unreadMessagesCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('/insights')}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)]/50 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 text-[15px] font-medium text-[var(--foreground)]">
                    <BarChart2 className="w-[18px] h-[18px] text-[var(--muted)]" strokeWidth={1.8} />
                    <span>{t.nav.insights}</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('/settings')}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)]/50 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 text-[15px] font-medium text-[var(--foreground)]">
                    <Settings className="w-[18px] h-[18px] text-[var(--muted)]" strokeWidth={1.8} />
                    <span>{t.nav.settings}</span>
                  </span>
                </button>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => handleNavigate('/admin')}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)]/50 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-3 text-[15px] font-semibold text-[var(--foreground)]">
                      <ShieldCheck className="w-[18px] h-[18px] text-[var(--accent)]" strokeWidth={1.9} />
                      <span>{locale === 'ru' ? 'Админ-панель' : 'Admin Panel'}</span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setAccountSwitcherOpen(true);
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--surface-hover)]/50 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 text-[15px] font-medium text-[var(--foreground)]">
                    <Users className="w-[18px] h-[18px] text-[var(--muted)]" strokeWidth={1.8} />
                    <span>{locale === 'ru' ? 'Переключить аккаунт' : 'Switch account'}</span>
                  </span>
                </button>
              </div>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
