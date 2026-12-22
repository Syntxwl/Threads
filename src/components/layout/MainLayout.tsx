import React, { useEffect, useRef, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Plus } from 'lucide-react';
import { LeftSidebar } from '../navigation/LeftSidebar';
import { RightSidebar } from '../sidebar/RightSidebar';
import { MobileHeader } from './MobileHeader';
import { MobileBottomNav } from './MobileBottomNav';
import { MobileFeedsDrawer, MOBILE_DRAWER_WIDTH } from '../mobile/MobileFeedsDrawer';
import { PinnedColumnCard } from './PinnedColumnCard';
import { ComposerModal } from '../composer/ComposerModal';
import { CreateFeedModal } from '../modals/CreateFeedModal';
import { FeedEditorModal } from '../feeds/FeedEditorModal';
import { EditProfileModal } from '../modals/EditProfileModal';
import { AccountSwitcherModal } from '../modals/AccountSwitcherModal';
import { MediaLightbox } from '../modals/MediaLightbox';
import { AuthAlertModal } from '../auth/AuthAlertModal';
import { OfflineBanner } from '../ui/OfflineBanner';
import { Dropdown } from '../ui/Dropdown';
import { authAdapter } from '../../services/authAdapter';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

const WIDE_WORKSPACE_ROUTES = ['/messages', '/insights', '/saved', '/settings', '/admin'];
const MOBILE_PRIMARY_TAB_ROUTES = ['/', '/messages', '/activity', '/profile'] as const;

function getPrimaryTabIndex(pathname: string): number {
  if (pathname === '/') return 0;
  if (pathname.startsWith('/messages')) return 1;
  if (pathname.startsWith('/activity')) return 2;
  if (pathname === '/profile') return 3;
  return -1;
}

function isInsideHorizontalScrollableOrControl(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target.closest(
      'input, textarea, select, [contenteditable="true"], [data-no-tab-swipe], [role="dialog"]'
    )
  ) {
    return true;
  }
  let el: Element | null = target;
  while (el && el !== document.body) {
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 4
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

export const MainLayout: React.FC = () => {
  const [addColOpen, setAddColOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();

  const pinnedColumns = useAppStore((s) => s.pinnedColumns);
  const pinColumn = useAppStore((s) => s.pinColumn);
  const isLogoutConfirmOpen = useAppStore((s) => s.isLogoutConfirmOpen);
  const setLogoutConfirmOpen = useAppStore((s) => s.setLogoutConfirmOpen);
  const isMobileFeedsDrawerOpen = useAppStore((s) => s.isMobileFeedsDrawerOpen);
  const setMobileFeedsDrawerOpen = useAppStore((s) => s.setMobileFeedsDrawerOpen);
  const authAccessToken = useAppStore((s) => s.authAccessToken);
  const signOutSession = useAppStore((s) => s.signOutSession);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t } = useTranslation();

  const edgeSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const tabSwipeRef = useRef<{ x: number; y: number; active: boolean } | null>(null);

  const isWideWorkspace = WIDE_WORKSPACE_ROUTES.some((route) =>
    location.pathname.startsWith(route)
  );
  const isHomeRoute = location.pathname === '/';
  const showPinnedDeck = isHomeRoute && pinnedColumns.length > 0;
  const isActiveChat =
    location.pathname.startsWith('/messages') &&
    new URLSearchParams(location.search).has('chat');

  // Track directional transition between the 4 primary mobile tabs (VIDEO 2)
  const currentTabIdx = getPrimaryTabIndex(location.pathname);
  const prevTabIdxRef = useRef<number>(currentTabIdx);
  const tabDirectionRef = useRef<number>(0);

  if (
    currentTabIdx !== -1 &&
    prevTabIdxRef.current !== -1 &&
    currentTabIdx !== prevTabIdxRef.current
  ) {
    tabDirectionRef.current = currentTabIdx > prevTabIdxRef.current ? 1 : -1;
  }

  useEffect(() => {
    prevTabIdxRef.current = currentTabIdx;
  }, [currentTabIdx]);

  const tabTransitionKey = currentTabIdx !== -1 ? MOBILE_PRIMARY_TAB_ROUTES[currentTabIdx] : location.pathname;

  const handleConfirmLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    await authAdapter.signOut(authAccessToken);
    signOutSession();
    setLoggingOut(false);
    pushToast(t.auth.logoutSuccessToast);
    navigate('/login', { replace: true });
  };

  // Mobile touch gesture coordinator:
  // - Left-edge swipe-right on Home (clientX <= 32) opens Feeds drawer.
  // - Decisive horizontal swipe on primary tab screens switches between Home / Messages / Activity / Profile
  //   in lockstep with MobileBottomNav's gliding Liquid Glass lens, without interfering with vertical scroll.
  const handleShellTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== 'undefined' && window.innerWidth >= 768) return;
    if (isMobileFeedsDrawerOpen || isLogoutConfirmOpen || isActiveChat) return;
    const touch = e.touches[0];
    if (!touch) return;

    if (isHomeRoute && touch.clientX <= 32) {
      edgeSwipeRef.current = { x: touch.clientX, y: touch.clientY };
      tabSwipeRef.current = null;
      return;
    }

    if (currentTabIdx !== -1 && !isInsideHorizontalScrollableOrControl(e.target)) {
      tabSwipeRef.current = { x: touch.clientX, y: touch.clientY, active: true };
    } else {
      tabSwipeRef.current = null;
    }
  };

  const handleShellTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (!touch) {
      edgeSwipeRef.current = null;
      tabSwipeRef.current = null;
      return;
    }

    if (edgeSwipeRef.current) {
      const dx = touch.clientX - edgeSwipeRef.current.x;
      const dy = Math.abs(touch.clientY - edgeSwipeRef.current.y);
      edgeSwipeRef.current = null;
      if (dx > 52 && dy < 64) {
        setMobileFeedsDrawerOpen(true);
      }
      return;
    }

    if (tabSwipeRef.current?.active && currentTabIdx !== -1) {
      const dx = touch.clientX - tabSwipeRef.current.x;
      const dy = Math.abs(touch.clientY - tabSwipeRef.current.y);
      tabSwipeRef.current = null;

      if (Math.abs(dx) >= 68 && Math.abs(dx) > dy * 1.6) {
        const nextIdx = dx < 0 ? currentTabIdx + 1 : currentTabIdx - 1;
        if (nextIdx >= 0 && nextIdx < MOBILE_PRIMARY_TAB_ROUTES.length) {
          navigate(MOBILE_PRIMARY_TAB_ROUTES[nextIdx]);
        }
      }
    }
  };

  const handleShellTouchCancel = () => {
    edgeSwipeRef.current = null;
    tabSwipeRef.current = null;
  };

  const mobileTabInitial =
    !prefersReducedMotion && currentTabIdx !== -1 && tabDirectionRef.current !== 0
      ? { opacity: 0.72, x: tabDirectionRef.current * 24 }
      : false;

  return (
    <div
      className="min-h-[100dvh] md:min-h-screen bg-[var(--background)] text-[var(--foreground)] flex flex-col overflow-x-clip"
      onTouchStart={handleShellTouchStart}
      onTouchEnd={handleShellTouchEnd}
      onTouchCancel={handleShellTouchCancel}
    >
      <OfflineBanner />
      <LeftSidebar />
      <MobileFeedsDrawer />

      {/* Mobile push-shift canvas wrapper (shifts smoothly right when Feeds drawer opens, zero effect on md+ Desktop) */}
      <div
        className={`flex-1 flex flex-col transition-transform duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] md:!transform-none ${
          isMobileFeedsDrawerOpen ? 'will-change-transform' : ''
        }`}
        style={
          isMobileFeedsDrawerOpen
            ? { transform: `translateX(min(82vw, ${MOBILE_DRAWER_WIDTH}px))` }
            : undefined
        }
      >
        <MobileHeader />

        {/* Main Content Wrapper matching 1918x942 Threads exact geometry on Desktop & full-bleed on Mobile */}
        <div
          className={`flex-1 md:pl-[76px] lg:pl-[var(--sidebar-left-width)] flex justify-center w-full min-w-0 ${
            !isWideWorkspace && !showPinnedDeck ? 'xl:pr-[var(--sidebar-right-width)]' : ''
          }`}
        >
          {isWideWorkspace ? (
            <main className="flex-1 w-full min-w-0 flex flex-col">
              <motion.div
                key={tabTransitionKey}
                initial={mobileTabInitial}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className="w-full flex-1 flex flex-col md:!transform-none md:!opacity-100"
              >
                <Outlet />
              </motion.div>
            </main>
          ) : showPinnedDeck ? (
            <main className="flex-1 w-full min-w-0 flex items-start justify-center gap-3 px-0 md:px-4 overflow-x-auto no-scrollbar">
              <div className="w-full max-w-[var(--feed-max-width)] shrink-0">
                <Outlet />
              </div>

              {pinnedColumns.map((col) => (
                <PinnedColumnCard key={col} kind={col} />
              ))}

              {/* Far-right floating + column adder (matching video 00:07–00:18) */}
              {pinnedColumns.length < 2 && (
                <div className="hidden xl:flex items-center sticky top-0 h-screen pl-2">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setAddColOpen((v) => !v)}
                      aria-label={t.columns.addColumn}
                      title={t.columns.addColumn}
                      className="w-10 h-10 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    <Dropdown
                      open={addColOpen}
                      onClose={() => setAddColOpen(false)}
                      align="right"
                      options={[
                        { id: 'search', label: t.nav.search, onClick: () => pinColumn('search') },
                        { id: 'activity', label: t.nav.activity, onClick: () => pinColumn('activity') },
                        { id: 'profile', label: t.nav.profile, onClick: () => pinColumn('profile') },
                        { id: 'insights', label: t.nav.insights, onClick: () => pinColumn('insights') },
                        { id: 'saved', label: t.nav.saved, onClick: () => pinColumn('saved') },
                      ]}
                    />
                  </div>
                </div>
              )}
            </main>
          ) : (
            <main className="flex-1 w-full min-w-0 flex flex-col items-center md:flex-row md:items-stretch md:justify-center px-0 md:px-4">
              {currentTabIdx !== -1 ? (
                <motion.div
                  key={tabTransitionKey}
                  initial={mobileTabInitial}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  className="w-full flex-1 flex flex-col items-center md:flex-row md:items-stretch md:justify-center md:!transform-none md:!opacity-100"
                >
                  <Outlet />
                </motion.div>
              ) : (
                <Outlet />
              )}
            </main>
          )}
        </div>

        {!isWideWorkspace && !showPinnedDeck && <RightSidebar />}
      </div>

      {/* Fixed viewport-level mobile bottom navigation (outside transform containing block) */}
      <MobileBottomNav />

      {/* Workspace Overlays & Modals */}
      <ComposerModal />
      <CreateFeedModal />
      <FeedEditorModal />
      <EditProfileModal />
      <AccountSwitcherModal />
      <MediaLightbox />

      {/* Animated Logout Confirmation Dialog (VIDEO 2) */}
      <AuthAlertModal
        open={isLogoutConfirmOpen}
        title={t.auth.logoutConfirmTitle}
        description={t.auth.logoutConfirmBody}
        confirmLabel={t.auth.logoutConfirmAction}
        cancelLabel={t.common.cancel}
        confirmTone="danger"
        loading={loggingOut}
        onConfirm={handleConfirmLogout}
        onClose={() => setLogoutConfirmOpen(false)}
      />
    </div>
  );
};
