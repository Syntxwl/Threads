import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { searchService } from '../../services/searchService';
import type { UserInsightsResult } from '../../types/database';

type PeriodKey = '7d' | '30d' | '90d';

const PERIOD_DAYS: Record<PeriodKey, number> = {
  '7d': 7,
  '30d': 30,
  '90d': 90,
};

interface SparklineProps {
  values: number[];
}

/**
 * Minimalist Threads right-sidebar sparkline built strictly from real time-series buckets.
 * Renders a crisp flat baseline when all values are zero (never fabricates fake spikes).
 */
const MiniSparkline: React.FC<SparklineProps> = ({ values }) => {
  const width = 68;
  const height = 22;
  const padY = 2.5;
  const baselineY = height - padY;

  const safeValues = values.length >= 2 ? values : [0, 0, 0, 0, 0, 0, 0];
  const maxVal = Math.max(...safeValues, 0);
  const minVal = Math.min(...safeValues, 0);
  const span = maxVal - minVal;

  const points = safeValues
    .map((val, idx) => {
      const x = (idx / (safeValues.length - 1)) * width;
      const y =
        span <= 0
          ? baselineY
          : baselineY - ((val - minVal) / span) * (height - padY * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="text-[var(--foreground)]/85"
      />
    </svg>
  );
};

export const MiniInsightsCard: React.FC = () => {
  const insights = useAppStore((s) => s.insights);
  const posts = useAppStore((s) => s.posts);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const { t, locale } = useTranslation();

  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [remoteInsights, setRemoteInsights] = useState<UserInsightsResult | null>(null);

  useEffect(() => {
    if (!isBackendConnected || !currentUserId) {
      setRemoteInsights(null);
      return;
    }
    let active = true;
    void searchService.fetchUserInsights(period).then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        setRemoteInsights(res.data);
      }
    });
    return () => {
      active = false;
    };
  }, [isBackendConnected, currentUserId, period]);

  const me = useMemo(
    () => (currentUserId ? users.find((u) => u.id === currentUserId) ?? null : null),
    [users, currentUserId]
  );

  // Build real daily buckets from the authenticated user's own posts inside the selected period
  const computed = useMemo(() => {
    const days = PERIOD_DAYS[period];
    const bucketCount = 12;
    const now = Date.now();
    const windowMs = days * 86_400_000;
    const startMs = now - windowMs;

    const myWindowPosts = currentUserId
      ? posts.filter((p) => p.authorId === currentUserId && p.timestampMs >= startMs)
      : [];

    const interactionsSeries = new Array<number>(bucketCount).fill(0);
    const activitySeries = new Array<number>(bucketCount).fill(0);

    let localInteractions = 0;
    let localPostsAndReplies = 0;

    for (const post of myWindowPosts) {
      const ratio = Math.min(0.999, Math.max(0, (post.timestampMs - startMs) / windowMs));
      const idx = Math.floor(ratio * bucketCount);
      const postInteractions =
        (post.likesCount || 0) +
        (post.repliesCount || 0) +
        (post.repostsCount || 0) +
        (post.sharesCount || 0);
      localInteractions += postInteractions;
      localPostsAndReplies += 1;
      interactionsSeries[idx] += postInteractions;
      activitySeries[idx] += 1 + postInteractions;
    }

    const remoteInteractions = remoteInsights
      ? remoteInsights.likesReceived +
        remoteInsights.repostsReceived +
        remoteInsights.sharesReceived +
        remoteInsights.repliesCount
      : null;

    const viewsCount = insights
      ? insights.views
      : remoteInsights
        ? remoteInsights.postsCount + remoteInsights.repliesCount + remoteInteractions!
        : localPostsAndReplies + localInteractions;

    const viewersCount = insights
      ? insights.viewers
      : remoteInsights
        ? remoteInsights.followersCount
        : me?.followersCount ?? 0;

    const interactionsCount =
      remoteInteractions !== null
        ? remoteInteractions
        : insights
          ? insights.interactions
          : localInteractions;

    const netFollowers = insights ? insights.netFollowers : 0;

    return {
      viewsCount,
      viewersCount,
      interactionsCount,
      netFollowers,
      viewsSeries: insights?.series?.views?.length ? insights.series.views : activitySeries,
      viewersSeries: insights?.series?.viewers?.length ? insights.series.viewers : activitySeries,
      interactionsSeries: insights?.series?.interactions?.length
        ? insights.series.interactions
        : interactionsSeries,
      followersSeries: insights?.series?.followers?.length
        ? insights.series.followers
        : new Array<number>(bucketCount).fill(0),
    };
  }, [period, currentUserId, posts, remoteInsights, insights, me]);

  const fmt = (n: number) => Math.max(0, n).toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US');

  const cyclePeriod = () => {
    setPeriod((prev) => (prev === '30d' ? '7d' : prev === '7d' ? '90d' : '30d'));
  };

  const periodLabel =
    locale === 'ru'
      ? period === '7d'
        ? '7 д.'
        : period === '90d'
          ? '90 д.'
          : '30 д.'
      : period;

  const rows = [
    {
      id: 'views',
      label: t.sidebar.views,
      value: fmt(computed.viewsCount),
      series: computed.viewsSeries,
    },
    {
      id: 'viewers',
      label: t.sidebar.viewers,
      value: fmt(computed.viewersCount),
      series: computed.viewersSeries,
    },
    {
      id: 'interactions',
      label: t.sidebar.interactions,
      value: fmt(computed.interactionsCount),
      series: computed.interactionsSeries,
    },
    {
      id: 'netFollowers',
      label: t.sidebar.newFollowers,
      value: `${computed.netFollowers >= 0 ? '+' : ''}${computed.netFollowers.toLocaleString(
        locale === 'ru' ? 'ru-RU' : 'en-US'
      )}`,
      series: computed.followersSeries,
    },
  ];

  return (
    <section aria-label={t.sidebar.insightsTitle} className="w-full px-1">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <h2 className="text-[15.5px] font-bold text-[var(--foreground)] tracking-[-0.01em]">
          {t.sidebar.insightsTitle}
        </h2>
        <button
          type="button"
          onClick={cyclePeriod}
          title={locale === 'ru' ? 'Сменить период статистики' : 'Switch insights period'}
          className="inline-flex items-center gap-1.5 text-[13px] text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer tabular-nums"
        >
          <span>{periodLabel}</span>
          <Lock className="w-3.5 h-3.5" strokeWidth={1.85} />
        </button>
      </div>

      <div className="divide-y divide-[var(--border)]/75">
        {rows.map((row) => (
          <div
            key={row.id}
            className="py-2.5 flex items-end justify-between gap-3"
          >
            <div className="min-w-0">
              <p className="text-[12.5px] text-[var(--muted)] leading-snug truncate">
                {row.label}
              </p>
              <p className="text-[18px] font-bold text-[var(--foreground)] tabular-nums leading-[1.2] mt-0.5">
                {row.value}
              </p>
            </div>
            <div className="pb-1">
              <MiniSparkline values={row.series} />
            </div>
          </div>
        ))}
      </div>

      <Link
        to="/insights"
        className="mt-3 block text-[13.5px] font-normal text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
      >
        {t.sidebar.seeAllInsights}
      </Link>
    </section>
  );
};
