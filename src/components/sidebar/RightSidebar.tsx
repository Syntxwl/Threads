import React from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { SearchPopover } from './SearchPopover';
import { MiniInsightsCard } from './MiniInsightsCard';
import { SuggestedUsersCard } from './SuggestedUsersCard';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

export const RightSidebar: React.FC = () => {
  const location = useLocation();
  const draftsCount = useAppStore((s) => s.drafts.length);
  const openComposer = useAppStore((s) => s.openComposer);
  const { t, locale, setLocale } = useTranslation();
  const isOwnProfile = location.pathname === '/profile';

  return (
    <aside
      aria-label="Sidebar"
      className="hidden xl:flex flex-col justify-between fixed top-0 right-0 bottom-0 z-20 w-[var(--sidebar-right-width)] overflow-y-auto no-scrollbar pt-[18px] pb-3 pr-5 pl-3 bg-[var(--background)]"
    >
      <div className="flex flex-col gap-5">
        <SearchPopover />

        {isOwnProfile && (
          <>
            <MiniInsightsCard />

            {/* Drafts quick-access row matching original Threads desktop profile reference */}
            <button
              type="button"
              onClick={() => openComposer({ openDrafts: true })}
              className="w-full py-3.5 px-1 border-y border-[var(--border)]/75 flex items-center justify-between gap-2 text-left hover:opacity-85 transition-opacity cursor-pointer"
            >
              <span className="text-[15px] font-bold text-[var(--foreground)]">
                {locale === 'ru' ? 'Черновики' : 'Drafts'}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[14px] text-[var(--muted)] tabular-nums">
                {draftsCount > 0 && <span>{draftsCount}</span>}
                <ChevronRight className="w-4 h-4" strokeWidth={1.85} />
              </span>
            </button>
          </>
        )}

        <SuggestedUsersCard />
      </div>

      <footer className="mt-auto pt-8 pb-1 px-2 text-center text-[11.5px] text-[var(--muted)] leading-[1.65]">
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5">
          <span>© 2026</span>
          <span>{t.sidebar.termsThreads}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5">
          <span>{t.sidebar.privacy}</span>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5">
          <span>{t.sidebar.cookiesPolicy}</span>
          <span>·</span>
          <button
            type="button"
            onClick={() => setLocale(locale === 'ru' ? 'en' : 'ru')}
            className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {locale === 'ru' ? 'English' : 'Русский'}
          </button>
        </div>
        <p className="mt-1.5 text-[10.5px] text-[var(--muted)]/75 leading-snug">
          {t.brand.disclaimer}
        </p>
      </footer>
    </aside>
  );
};
