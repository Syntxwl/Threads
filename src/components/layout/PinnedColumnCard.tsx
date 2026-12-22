import React, { useState } from 'react';
import { MoreHorizontal, PinOff, Search, Heart, User, BarChart2, Bookmark, Users } from 'lucide-react';
import { PinnedColumnKind } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { Dropdown } from '../ui/Dropdown';
import { EmptyState } from '../ui/EmptyState';

interface PinnedColumnCardProps {
  kind: PinnedColumnKind;
}

/**
 * Renders a pinned secondary column side-by-side with the main feed,
 * matching the Threads Deck pinning flow in reference 00:05–00:21.
 */
export const PinnedColumnCard: React.FC<PinnedColumnCardProps> = ({ kind }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const unpinColumn = useAppStore((s) => s.unpinColumn);
  const { t } = useTranslation();

  const meta: Record<
    PinnedColumnKind,
    { title: string; icon: React.ReactNode; emptyTitle: string; emptySub: string }
  > = {
    search: {
      title: t.nav.search,
      icon: <Search className="w-5 h-5" />,
      emptyTitle: t.search.emptyInitial,
      emptySub: t.search.emptyInitialSub,
    },
    activity: {
      title: t.nav.activity,
      icon: <Heart className="w-5 h-5" />,
      emptyTitle: t.activity.empty,
      emptySub: t.activity.emptySub,
    },
    profile: {
      title: t.nav.profile,
      icon: <User className="w-5 h-5" />,
      emptyTitle: t.profile.guestTitle,
      emptySub: t.profile.guestSub,
    },
    insights: {
      title: t.nav.insights,
      icon: <BarChart2 className="w-5 h-5" />,
      emptyTitle: t.insights.noDataTitle,
      emptySub: t.insights.noDataSub,
    },
    saved: {
      title: t.nav.saved,
      icon: <Bookmark className="w-5 h-5" />,
      emptyTitle: t.saved.emptyTitle,
      emptySub: t.saved.emptySub,
    },
    following: {
      title: t.nav.following,
      icon: <Users className="w-5 h-5" />,
      emptyTitle: t.home.emptyFollowing,
      emptySub: t.home.emptyFollowingSub,
    },
    liked: {
      title: t.nav.likedPosts,
      icon: <Heart className="w-5 h-5" />,
      emptyTitle: t.home.emptyLiked,
      emptySub: t.home.emptyLikedSub,
    },
  };

  const info = meta[kind];

  return (
    <div className="hidden xl:flex flex-col w-[600px] 2xl:w-[640px] shrink-0 min-h-screen">
      <div className="sticky top-0 z-20 h-[var(--header-height)] px-2 bg-[var(--background)]/92 backdrop-blur-md flex items-center justify-between gap-3">
        <span className="text-[15px] font-bold text-[var(--foreground)] truncate">
          {info.title}
        </span>

        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Column options"
            className="w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          <Dropdown
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            options={[
              {
                id: 'unpin',
                label: t.columns.unpinColumn,
                icon: <PinOff className="w-4 h-4" />,
                onClick: () => unpinColumn(kind),
              },
            ]}
          />
        </div>
      </div>

      <div className="flex-1 bg-[var(--surface)] border border-b-0 border-[var(--border)] rounded-t-[24px] overflow-x-clip">
        <EmptyState
          icon={info.icon}
          title={info.emptyTitle}
          description={info.emptySub}
        />
      </div>
    </div>
  );
};
