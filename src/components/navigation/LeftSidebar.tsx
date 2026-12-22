import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ListFilter } from 'lucide-react';
import { MoreMenu } from './MoreMenu';
import { Tooltip } from '../ui/Tooltip';
import {
  EphemeralFeedIcon,
  FeedClusterBadge,
  SidebarBookmarkIcon,
  SidebarHeartIcon,
  SidebarHomeIcon,
  SidebarInsightsIcon,
  SidebarMessagesIcon,
  SidebarMoreIcon,
  SidebarPlusIcon,
  SidebarProfileIcon,
  SidebarSearchIcon,
} from './SidebarIcons';
import { ThreadsWordmark } from '../icons/ThreadsWordmark';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { FeedTab } from '../../types';

interface NavEntry {
  id: string;
  label: string;
  to?: string;
  isAction?: boolean;
  isActive?: boolean;
  badge?: number;
  onClick?: () => void;
  renderIcon: (active: boolean) => React.ReactNode;
}

export const LeftSidebar: React.FC = () => {
  const [moreOpen, setMoreOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const activeFeed = useAppStore((s) => s.activeFeed);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const feedOrder = useAppStore((s) => s.feedOrder);
  const setFeedEditorOpen = useAppStore((s) => s.setFeedEditorOpen);
  const openComposer = useAppStore((s) => s.openComposer);
  const lists = useAppStore((s) => s.lists);
  const unreadActivityCount = useAppStore(
    (s) => s.activities.filter((a) => !a.isRead).length
  );
  const unreadMessagesCount = useAppStore((s) =>
    s.conversations.reduce((acc, c) => acc + c.unreadCount, 0)
  );

  const { t } = useTranslation();

  const isHomeRoute = location.pathname === '/';

  const handleSelectFeed = (feed: FeedTab) => {
    setActiveFeed(feed);
    if (!isHomeRoute) navigate('/');
  };

  // Top primary group (1–3) matching IMAGE 1 exact order & labels
  const topNavGroup: NavEntry[] = [
    {
      id: 'home',
      label: t.nav.home,
      to: '/',
      isActive: isHomeRoute && activeFeed === 'for_you',
      onClick: () => setActiveFeed('for_you'),
      renderIcon: (active) => <SidebarHomeIcon active={active} className="w-[18px] h-[18px]" />,
    },
    {
      id: 'composer',
      label: t.nav.newPost,
      isAction: true,
      onClick: () => openComposer(),
      renderIcon: () => <SidebarPlusIcon className="w-[18px] h-[18px]" />,
    },
    {
      id: 'search',
      label: t.nav.search,
      to: '/search',
      renderIcon: (active) => <SidebarSearchIcon active={active} className="w-[18px] h-[18px]" />,
    },
  ];

  // Secondary primary group (4–8) separated by clean 22px vertical gap as in IMAGE 1
  const mainNavGroup: NavEntry[] = [
    {
      id: 'messages',
      label: t.nav.messages,
      to: '/messages',
      badge: unreadMessagesCount,
      renderIcon: (active) => <SidebarMessagesIcon active={active} className="w-[18px] h-[18px]" />,
    },
    {
      id: 'activity',
      label: t.nav.activity,
      to: '/activity',
      badge: unreadActivityCount,
      renderIcon: (active) => <SidebarHeartIcon active={active} className="w-[18px] h-[18px]" />,
    },
    {
      id: 'profile',
      label: t.nav.profile,
      to: '/profile',
      renderIcon: (active) => <SidebarProfileIcon active={active} className="w-[18px] h-[18px]" />,
    },
    {
      id: 'insights',
      label: t.nav.insights,
      to: '/insights',
      renderIcon: (active) => <SidebarInsightsIcon active={active} className="w-[18px] h-[18px]" />,
    },
    {
      id: 'saved',
      label: t.nav.saved,
      to: '/saved',
      renderIcon: (active) => <SidebarBookmarkIcon active={active} className="w-[18px] h-[18px]" />,
    },
  ];

  const pinnedLists = lists.filter((l) => l.pinned);
  const sidebarFeedIds = feedOrder.filter((id) => id !== 'for_you');

  const renderNavItem = (item: NavEntry) => {
    if (item.isAction) {
      return (
        <div key={item.id} className="w-full">
          <button
            type="button"
            onClick={item.onClick}
            title={item.label}
            className="w-full h-[34px] px-[9px] rounded-[8px] flex items-center justify-center lg:justify-start gap-[12px] text-[14.5px] leading-[1.2] font-normal text-[var(--foreground)] hover:bg-black/[0.05] dark:hover:bg-[#222222] transition-colors cursor-pointer"
          >
            <span className="w-[18px] h-[18px] flex items-center justify-center shrink-0">
              {item.renderIcon(false)}
            </span>
            <span className="hidden lg:inline truncate">{item.label}</span>
          </button>
        </div>
      );
    }

    return (
      <NavLink
        key={item.id}
        to={item.to!}
        onClick={item.onClick}
        title={item.label}
        className={({ isActive }) => {
          const active = item.isActive !== undefined ? item.isActive : isActive;
          return `w-full h-[36px] px-[10px] rounded-[10px] flex items-center justify-center lg:justify-start gap-[12px] text-[14.5px] leading-[1.2] transition-colors relative ${
            active
              ? 'bg-black/[0.07] dark:bg-[#262626] text-[var(--foreground)] font-semibold'
              : 'text-[var(--foreground)] font-normal hover:bg-black/[0.05] dark:hover:bg-[#1e1e1e]'
          }`;
        }}
      >
        {({ isActive }) => {
          const active = item.isActive !== undefined ? item.isActive : isActive;
          return (
            <>
              <span className="relative w-[18px] h-[18px] flex items-center justify-center shrink-0">
                {item.renderIcon(active)}
                {item.badge && item.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-[var(--danger)] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                    {item.badge}
                  </span>
                ) : null}
              </span>
              <span className="hidden lg:inline truncate">{item.label}</span>
            </>
          );
        }}
      </NavLink>
    );
  };

  const feedItemClasses = (isActive: boolean) =>
    `w-full px-[10px] rounded-[10px] flex items-center justify-between gap-2 text-[14.5px] transition-colors cursor-pointer ${
      isActive
        ? 'bg-black/[0.07] dark:bg-[#262626] text-[var(--foreground)] font-semibold'
        : 'text-[var(--foreground)] font-normal hover:bg-black/[0.05] dark:hover:bg-[#1e1e1e]'
    }`;

  return (
    <aside
      aria-label="Primary navigation"
      className="hidden md:flex flex-col justify-between fixed top-0 left-0 bottom-0 z-30 w-[76px] lg:w-[var(--sidebar-left-width)] bg-[var(--background)] px-2.5 lg:pl-[15px] lg:pr-[29px] pt-[26px] pb-4 select-none"
    >
      <div className="flex flex-col min-h-0 overflow-y-auto no-scrollbar">
        {/* Logo — Transparent horizontal Threads wordmark (IMAGE 2, no square box) */}
        <div className="mb-[38px] lg:pl-[7px] flex items-center justify-center lg:justify-start h-[28px]">
          <Link
            to="/"
            onClick={() => setActiveFeed('for_you')}
            aria-label={t.brand.name}
            className="inline-flex items-center text-[var(--foreground)] hover:opacity-85 transition-opacity"
          >
            <span className="hidden lg:inline-flex">
              <ThreadsWordmark height={24} />
            </span>
            <span className="inline-flex lg:hidden">
              <ThreadsWordmark height={25} iconOnly />
            </span>
          </Link>
        </div>

        {/* Navigation Groups 1–3 and 4–8 with exact 22px gap and zero divider */}
        <nav className="flex flex-col">
          <div className="flex flex-col gap-[1px]">
            {topNavGroup.map(renderNavItem)}
          </div>

          <div className="mt-[22px] flex flex-col gap-[1px]">
            {mainNavGroup.map(renderNavItem)}
          </div>
        </nav>

        {/* Feeds Section («Ленты») — exact spacing & structure from IMAGE 1, live synced with FeedEditorModal */}
        <div className="hidden lg:block mt-[40px]">
          <div className="flex items-center justify-between px-[9px] mb-[14px]">
            <span className="text-[13px] font-normal text-[var(--muted)] leading-none">
              {t.nav.feeds}
            </span>
            <button
              type="button"
              onClick={() => setFeedEditorOpen(true)}
              className="text-[13px] font-normal text-[var(--muted)] hover:text-[var(--foreground)] transition-colors leading-none cursor-pointer"
            >
              {t.nav.edit}
            </button>
          </div>

          <div className="flex flex-col gap-[4px]">
            {sidebarFeedIds.map((feedId) => {
              if (feedId === 'following') {
                return (
                  <button
                    key={feedId}
                    type="button"
                    onClick={() => handleSelectFeed('following')}
                    className={`${feedItemClasses(isHomeRoute && activeFeed === 'following')} h-[32px] leading-[1.2]`}
                  >
                    <span className="truncate">{t.nav.following}</span>
                  </button>
                );
              }
              if (feedId === 'ghost_posts') {
                return (
                  <button
                    key={feedId}
                    type="button"
                    onClick={() => handleSelectFeed('ghost_posts')}
                    className={`${feedItemClasses(isHomeRoute && activeFeed === 'ghost_posts')} min-h-[44px] py-[4px] leading-[1.22]`}
                  >
                    <span className="text-left whitespace-pre-line">{t.nav.ghostPosts}</span>
                    <EphemeralFeedIcon className="w-[20px] h-[20px] shrink-0 text-[var(--foreground)]" />
                  </button>
                );
              }
              if (feedId === 'ai_threads') {
                return (
                  <button
                    key={feedId}
                    type="button"
                    onClick={() => handleSelectFeed('ai_threads')}
                    className={`${feedItemClasses(isHomeRoute && activeFeed === 'ai_threads')} h-[32px] leading-[1.2]`}
                  >
                    <span className="truncate">{t.nav.aiThreads}</span>
                    <FeedClusterBadge variant="ai" className="w-[24px] h-[22px] shrink-0" />
                  </button>
                );
              }
              return (
                <button
                  key={feedId}
                  type="button"
                  onClick={() => handleSelectFeed('tech_threads')}
                  className={`${feedItemClasses(isHomeRoute && activeFeed === 'tech_threads')} h-[32px] leading-[1.2]`}
                >
                  <span className="truncate">{t.nav.techThreads}</span>
                  <FeedClusterBadge variant="tech" className="w-[24px] h-[22px] shrink-0" />
                </button>
              );
            })}

            {/* Dynamic backend-hydrated pinned custom feeds if present */}
            {pinnedLists.map((list) => (
              <button
                key={list.id}
                type="button"
                onClick={() => handleSelectFeed(list.id)}
                className={`${feedItemClasses(isHomeRoute && activeFeed === list.id)} h-[32px] leading-[1.2]`}
              >
                <span className="truncate">{list.name}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Tablet collapsed Feeds shortcut */}
        <div className="lg:hidden mt-6 flex justify-center">
          <Tooltip content={t.nav.lists} position="right">
            <NavLink
              to="/lists"
              className={({ isActive }) =>
                `w-[38px] h-[38px] rounded-[8px] flex items-center justify-center transition-colors ${
                  isActive
                    ? 'bg-black/[0.07] dark:bg-[#2d2d2d] text-[var(--foreground)]'
                    : 'text-[var(--muted)] hover:bg-black/[0.05] dark:hover:bg-[#222222] hover:text-[var(--foreground)]'
                }`
              }
              aria-label={t.nav.lists}
            >
              <ListFilter className="w-[18px] h-[18px]" />
            </NavLink>
          </Tooltip>
        </div>
      </div>

      {/* Bottom More Menu trigger styled identically to sidebar rows */}
      <div className="relative pt-2">
        <MoreMenu open={moreOpen} onClose={() => setMoreOpen(false)} position="top" align="left" />
        <button
          type="button"
          onClick={() => setMoreOpen((v) => !v)}
          aria-expanded={moreOpen}
          aria-haspopup="menu"
          className={`w-full h-[34px] px-[9px] rounded-[8px] flex items-center justify-center lg:justify-start gap-[12px] text-[14.5px] leading-[1.2] font-normal transition-colors cursor-pointer ${
            moreOpen
              ? 'bg-black/[0.07] dark:bg-[#2d2d2d] text-[var(--foreground)] font-medium'
              : 'text-[var(--foreground)] hover:bg-black/[0.05] dark:hover:bg-[#222222]'
          }`}
          title={t.nav.more}
        >
          <SidebarMoreIcon className="w-[18px] h-[18px] shrink-0" />
          <span className="hidden lg:inline">{t.nav.more}</span>
        </button>
      </div>
    </aside>
  );
};
