import React from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import {
  SidebarMoreIcon,
  SidebarSearchIcon,
} from '../navigation/SidebarIcons';
import { ThreadsWordmark } from '../icons/ThreadsWordmark';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

/**
 * Routes that render their own dedicated iOS-style mobile navigation header
 * (Profile, Settings, Insights, Thread, Messages, Saved) so we never stack duplicate bars.
 */
const SELF_HEADER_PREFIXES = [
  '/search',
  '/messages',
  '/settings',
  '/insights',
  '/post/',
  '/profile',
  '/u/',
  '/admin',
];

export const MobileHeader: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const setMobileFeedsDrawerOpen = useAppStore((s) => s.setMobileFeedsDrawerOpen);
  const feedRefreshState = useAppStore((s) => s.feedRefreshState);
  const feedPullProgress = useAppStore((s) => s.feedPullProgress);
  const feedRefreshCycle = useAppStore((s) => s.feedRefreshCycle);
  const { t } = useTranslation();

  if (SELF_HEADER_PREFIXES.some((prefix) => location.pathname.startsWith(prefix))) {
    return null;
  }

  const isHome = location.pathname === '/';

  return (
    <header className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--background)]/92 backdrop-blur-xl">
      <div className="h-[48px] px-4 flex items-center justify-between">
        {/* Left: 2-line Feeds Drawer trigger on Home, crisp iOS Back chevron on nested screens */}
        <div className="w-11 flex items-center justify-start">
          {isHome ? (
            <button
              type="button"
              onClick={() => setMobileFeedsDrawerOpen(true)}
              aria-label={t.nav.feeds}
              className="w-11 h-11 -ml-2.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <SidebarMoreIcon className="w-[21px] h-[21px]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={t.common.back}
              className="w-11 h-11 -ml-2.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <ChevronLeft className="w-[25px] h-[25px]" strokeWidth={2} />
            </button>
          )}
        </div>

        {/* Center: Official horizontal transparent Threads wordmark (IMAGE 2) */}
        <Link
          to="/"
          onClick={() => {
            setActiveFeed('for_you');
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          aria-label={t.brand.name}
          className="h-11 px-2 flex items-center justify-center active:scale-95 transition-transform"
        >
          <ThreadsWordmark
            height={22}
            refreshState={isHome ? feedRefreshState : 'idle'}
            pullProgress={isHome ? feedPullProgress : 0}
            refreshCycle={feedRefreshCycle}
          />
        </Link>

        {/* Right: Minimalist Search icon matching iPhone Threads top bar */}
        <div className="w-11 flex items-center justify-end">
          <NavLink
            to="/search"
            aria-label={t.nav.search}
            className={({ isActive }) =>
              `w-11 h-11 -mr-2.5 rounded-full flex items-center justify-center active:scale-90 transition-transform ${
                isActive ? 'text-[var(--foreground)]' : 'text-[var(--foreground)]/90'
              }`
            }
          >
            {({ isActive }) => (
              <SidebarSearchIcon active={isActive} className="w-[21px] h-[21px]" />
            )}
          </NavLink>
        </div>
      </div>
    </header>
  );
};
