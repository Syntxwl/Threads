import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BarChart2,
  ChevronDown,
  ChevronLeft,
  Info,
  Loader2,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/buttons/Button';
import { Dropdown } from '../../components/ui/Dropdown';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { searchService } from '../../services/searchService';
import type { UserInsightsResult } from '../../types/database';

type PeriodKey = '7d' | '30d' | '90d';
type MetricKey = 'views' | 'viewers' | 'followers' | 'interactions';
type PostSortKey = 'latest' | 'top';

/**
 * Insights dashboard:
 * - Mobile (<lg): Native iOS Insights screen (video 00:47–00:54) with centered back header,
 *   animated Overview/Audience tabs, horizontally scrollable metric cards, period selector,
 *   and honest empty states (zero fabricated analytics).
 * - Desktop (lg+): Preserves 3-zone desktop Insights layout intact.
 */
export const InsightsPage: React.FC = () => {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<PeriodKey>('30d');
  const [periodMenuOpen, setPeriodMenuOpen] = useState(false);
  const [postSort, setPostSort] = useState<PostSortKey>('latest');
  const [postSortOpen, setPostSortOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [activeMetric, setActiveMetric] = useState<MetricKey>('views');
  const [mobileTab, setMobileTab] = useState<'overview' | 'audience'>('overview');
  const [remoteInsights, setRemoteInsights] = useState<UserInsightsResult | null>(null);
  const [loadingInsights, setLoadingInsights] = useState(false);

  const insights = useAppStore((s) => s.insights);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const posts = useAppStore((s) => s.posts);
  const { t, locale } = useTranslation();
  const isRu = locale === 'ru';

  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;

  useEffect(() => {
    if (!isBackendConnected || !currentUserId) {
      setRemoteInsights(null);
      setLoadingInsights(false);
      return;
    }
    let active = true;
    setLoadingInsights(true);
    searchService
      .fetchUserInsights(period)
      .then((res) => {
        if (!active) return;
        if (res.ok && res.data) {
          setRemoteInsights(res.data);
        } else {
          setRemoteInsights(null);
        }
      })
      .finally(() => {
        if (active) setLoadingInsights(false);
      });
    return () => {
      active = false;
    };
  }, [isBackendConnected, currentUserId, period]);

  const myPosts = useMemo(() => {
    if (!currentUserId) return [];
    const list = posts.filter((p) => p.authorId === currentUserId && !p.parentPostId);
    const filtered = search.trim()
      ? list.filter((p) => p.content.toLowerCase().includes(search.toLowerCase()))
      : list;
    return postSort === 'top'
      ? [...filtered].sort((a, b) => b.likesCount - a.likesCount)
      : [...filtered].sort((a, b) => b.timestampMs - a.timestampMs);
  }, [posts, currentUserId, search, postSort]);

  const periodLabel =
    period === '7d'
      ? t.insights.period7
      : period === '30d'
      ? t.insights.period30
      : t.insights.period90;

  const totalInteractions = remoteInsights
    ? remoteInsights.likesReceived + remoteInsights.repostsReceived + remoteInsights.sharesReceived
    : 0;
  const fmtNum = (n: number) => n.toLocaleString(isRu ? 'ru-RU' : 'en-US');

  const kpis: { key: MetricKey; label: string; value: string }[] = remoteInsights
    ? [
        {
          key: 'views',
          label: isRu ? 'Публикации' : 'Posts',
          value: fmtNum(remoteInsights.postsCount),
        },
        {
          key: 'viewers',
          label: isRu ? 'Ответы' : 'Replies',
          value: fmtNum(remoteInsights.repliesCount),
        },
        {
          key: 'followers',
          label: isRu ? 'Подписчики' : 'Followers',
          value: fmtNum(remoteInsights.followersCount),
        },
        {
          key: 'interactions',
          label: t.insights.interactions,
          value: fmtNum(totalInteractions),
        },
      ]
    : [
        {
          key: 'views',
          label: t.insights.views,
          value: insights ? fmtNum(insights.views) : '—',
        },
        {
          key: 'viewers',
          label: t.insights.viewers,
          value: insights ? fmtNum(insights.viewers) : '—',
        },
        {
          key: 'followers',
          label: t.insights.netFollowers,
          value: insights
            ? `${insights.netFollowers >= 0 ? '+' : ''}${insights.netFollowers}`
            : '—',
        },
        {
          key: 'interactions',
          label: t.insights.interactions,
          value: insights ? fmtNum(insights.interactions) : '—',
        },
      ];

  // Chart coordinates with proper axes & gridlines
  const chartWidth = 680;
  const chartHeight = 190;
  const padLeft = 36;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const plotW = chartWidth - padLeft - padRight;
  const plotH = chartHeight - padTop - padBottom;

  const seriesValues = insights ? insights.series[activeMetric] : [];
  const maxVal = seriesValues.length > 0 ? Math.max(...seriesValues, 1) : 30;
  const yTicks = [maxVal, Math.round((maxVal * 2) / 3), Math.round(maxVal / 3), 0];

  const points = seriesValues
    .map((val, i) => {
      const x = padLeft + (i / Math.max(seriesValues.length - 1, 1)) * plotW;
      const y = padTop + plotH - (val / maxVal) * plotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints =
    seriesValues.length > 1
      ? `${padLeft},${padTop + plotH} ${points} ${padLeft + plotW},${padTop + plotH}`
      : '';

  const nonFollowersCount = insights
    ? Math.round(insights.viewers * (1 - insights.followersPct / 100))
    : null;
  const followersCount =
    insights && nonFollowersCount !== null ? insights.viewers - nonFollowersCount : null;

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--background)]">
      {/* Dedicated Mobile iOS Insights Top Header + Animated 2-Tab Bar (video 00:47–00:54) */}
      <div className="lg:hidden sticky top-0 z-30 pt-safe bg-[var(--background)]/92 backdrop-blur-xl">
        <div className="h-[48px] px-3 grid grid-cols-[44px_1fr_44px] items-center">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label={t.common.back}
            className="w-11 h-11 -ml-1.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
          >
            <ChevronLeft className="w-[26px] h-[26px]" strokeWidth={2} />
          </button>
          <h1 className="text-[16px] font-bold text-[var(--foreground)] text-center truncate">
            {t.insights.title}
          </h1>
          <span aria-hidden="true" />
        </div>

        <div className="grid grid-cols-2 border-b border-[var(--border)]">
          <button
            type="button"
            onClick={() => setMobileTab('overview')}
            className={`h-[42px] text-[14.5px] font-semibold relative flex items-center justify-center transition-colors cursor-pointer ${
              mobileTab === 'overview' ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
            }`}
          >
            <span>{t.insights.overview}</span>
            {mobileTab === 'overview' && (
              <motion.span
                layoutId="mobileInsightsTabUnderline"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--foreground)]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileTab('audience')}
            className={`h-[42px] text-[14.5px] font-semibold relative flex items-center justify-center transition-colors cursor-pointer ${
              mobileTab === 'audience' ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
            }`}
          >
            <span>{t.insights.audienceTab}</span>
            {mobileTab === 'audience' && (
              <motion.span
                layoutId="mobileInsightsTabUnderline"
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--foreground)]"
              />
            )}
          </button>
        </div>
      </div>

      {/* Zone 2: Posts Column (Desktop left rail + Mobile Overview posts section below chart) */}
      <aside
        className={`w-full lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-r border-[var(--border)] flex-col order-2 lg:order-1 ${
          mobileTab === 'overview' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="hidden lg:block px-5 pt-5 pb-3 space-y-4">
          <h1 className="text-[19px] font-bold text-[var(--foreground)]">
            {t.insights.title}
          </h1>

          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.insights.searchPlaceholder}
              className="w-full h-[40px] md:h-[38px] pl-10 pr-3 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none"
            />
          </div>

          <div className="p-3.5 rounded-[14px] bg-[var(--surface)] border border-[var(--border)] flex items-start gap-3">
            <span className="w-9 h-9 rounded-[10px] bg-[var(--surface-hover)] flex items-center justify-center text-[var(--foreground)] shrink-0">
              <BarChart2 className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-[14px] font-bold text-[var(--foreground)]">
                {t.insights.overview}
              </p>
              <p className="text-[12px] text-[var(--muted)] mt-0.5 leading-snug">
                {t.insights.overviewSub}
              </p>
            </div>
          </div>
        </div>

        {/* Posts Header & Filter Chips (video 00:48–00:50) */}
        <div className="px-4 sm:px-5 py-3.5 lg:border-t border-[var(--border)] flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[15px] lg:text-[13px] font-bold lg:font-semibold text-[var(--foreground)]">
            <SlidersHorizontal className="hidden lg:block w-3.5 h-3.5 text-[var(--muted)]" />
            <span className="lg:hidden">{locale === 'ru' ? 'Публикации' : 'Posts'}</span>
            <span className="hidden lg:inline">{t.insights.conversations}</span>
          </div>

          <div className="relative">
            <button
              type="button"
              onClick={() => setPostSortOpen((v) => !v)}
              className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <span>
                {postSort === 'latest'
                  ? t.insights.latestPostsFilter
                  : t.insights.topPostsFilter}
              </span>
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
            <Dropdown
              open={postSortOpen}
              onClose={() => setPostSortOpen(false)}
              align="right"
              options={[
                {
                  id: 'latest',
                  label: t.insights.latestPostsFilter,
                  onClick: () => setPostSort('latest'),
                },
                {
                  id: 'top',
                  label: t.insights.topPostsFilter,
                  onClick: () => setPostSort('top'),
                },
              ]}
            />
          </div>
        </div>

        {/* Mobile Quick Filter Pills (Последние | Популярные) */}
        <div className="lg:hidden px-4 pb-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setPostSort('latest')}
            className={`h-[34px] px-3.5 rounded-full text-[13.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              postSort === 'latest'
                ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)]'
            }`}
          >
            {t.insights.latestPostsFilter}
          </button>
          <button
            type="button"
            onClick={() => setPostSort('top')}
            className={`h-[34px] px-3.5 rounded-full text-[13.5px] font-semibold whitespace-nowrap transition-colors cursor-pointer ${
              postSort === 'top'
                ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                : 'bg-[var(--surface)] border border-[var(--border)] text-[var(--foreground)]'
            }`}
          >
            {t.insights.topPostsFilter}
          </button>
        </div>

        {/* Posts List / Honest Empty State */}
        <div className="flex-1 px-4 sm:px-5 pb-28 lg:pb-5 space-y-2 overflow-y-auto">
          {myPosts.length > 0 && me ? (
            myPosts.map((post) => (
              <div
                key={post.id}
                className="p-3 rounded-[14px] bg-[var(--surface)] border border-[var(--border)] flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <Avatar user={me} size="sm" />
                  <div className="min-w-0">
                    <p className="text-[13.5px] font-semibold text-[var(--foreground)] truncate">
                      {me.username}
                    </p>
                    <p className="text-[13px] text-[var(--foreground-secondary)] line-clamp-2 mt-0.5">
                      {post.content}
                    </p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[14px] font-bold text-[var(--foreground)] tabular-nums">
                    {post.likesCount}
                  </p>
                  <p className="text-[11px] text-[var(--muted)]">{t.insights.views}</p>
                </div>
              </div>
            ))
          ) : (
            <p className="py-6 text-[13.5px] text-[var(--muted)] leading-relaxed">
              {t.insights.noLatestPost}
            </p>
          )}
        </div>
      </aside>

      {/* Zone 3: Detailed Analytics Pane */}
      <div className="flex-1 min-w-0 flex flex-col order-1 lg:order-2">
        {/* Desktop Sticky Top Bar + Mobile Section Header with Period Selector */}
        <header className="h-[52px] lg:h-[60px] px-4 sm:px-8 lg:border-b border-[var(--border)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <h2 className="text-[16px] lg:text-[18px] font-bold text-[var(--foreground)] inline-flex items-center gap-1.5">
              <span className="lg:hidden">
                {mobileTab === 'overview' ? t.nav.profile : t.insights.audience}
              </span>
              <span className="hidden lg:inline">{t.insights.overview}</span>
              <Info className="lg:hidden w-4 h-4 text-[var(--muted)]" />
            </h2>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative">
              <button
                type="button"
                onClick={() => setPeriodMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
              >
                <span>{periodLabel}</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </button>
              <Dropdown
                open={periodMenuOpen}
                onClose={() => setPeriodMenuOpen(false)}
                align="right"
                options={[
                  { id: '7d', label: t.insights.period7, onClick: () => setPeriod('7d') },
                  { id: '30d', label: t.insights.period30, onClick: () => setPeriod('30d') },
                  { id: '90d', label: t.insights.period90, onClick: () => setPeriod('90d') },
                ]}
              />
            </div>

            <div className="hidden lg:block">
              <Button
                variant="outline"
                size="sm"
                disabled={!insights}
                title={!insights ? t.backend.unavailableAction : undefined}
              >
                {t.insights.exportShort}
              </Button>
            </div>
          </div>
        </header>

        <div className="flex-1 px-4 sm:px-8 pb-6 pt-1 lg:pt-6 max-w-[920px] space-y-6">
          {/* Summary Section + Horizontally Scrollable Mobile Metric Cards + Chart */}
          <section
            className={`lg:rounded-[18px] lg:bg-[var(--surface)] lg:border lg:border-[var(--border)] lg:p-6 ${
              mobileTab === 'overview' ? 'block' : 'hidden lg:block'
            }`}
          >
            <h3 className="hidden lg:block text-[15.5px] font-bold text-[var(--foreground)] mb-4">
              {t.insights.summary}
            </h3>

            {/* Horizontally scrollable cards on Mobile (video 00:48–00:52), 4-col grid on sm+ */}
            <div className="flex sm:grid sm:grid-cols-4 gap-2.5 sm:gap-3 mb-5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0">
              {kpis.map((kpi) => {
                const selected = activeMetric === kpi.key;
                return (
                  <button
                    key={kpi.key}
                    type="button"
                    onClick={() => setActiveMetric(kpi.key)}
                    className={`min-w-[136px] sm:min-w-0 p-3.5 rounded-[14px] text-left border transition-colors cursor-pointer shrink-0 ${
                      selected
                        ? 'bg-[var(--surface)] border-[var(--border-strong)]'
                        : 'bg-[var(--surface)]/55 border-[var(--border)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    <p className="text-[12.5px] text-[var(--muted)] truncate">{kpi.label}</p>
                    <p className="text-[22px] font-extrabold text-[var(--foreground)] tabular-nums mt-1.5 leading-none">
                      {kpi.value}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Structured Chart Canvas with Real Axes & Gridlines (Zero Synthetic Curves) */}
            <div className="relative w-full overflow-hidden rounded-[14px] bg-[var(--surface)] lg:bg-transparent border border-[var(--border)] lg:border-0 p-2 lg:p-0">
              <svg viewBox={`0 0 ${chartWidth} ${chartHeight}`} className="w-full h-[180px] sm:h-[190px]">
                {yTicks.map((tick, idx) => {
                  const y = padTop + (idx / (yTicks.length - 1)) * plotH;
                  return (
                    <g key={idx}>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={chartWidth - padRight}
                        y2={y}
                        stroke="var(--border)"
                        strokeDasharray={idx === yTicks.length - 1 ? undefined : '3 4'}
                        strokeWidth="1"
                      />
                      <text
                        x={padLeft - 8}
                        y={y + 4}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="11"
                      >
                        {insights ? tick : '—'}
                      </text>
                    </g>
                  );
                })}

                {insights && seriesValues.length > 1 && (
                  <>
                    <defs>
                      <linearGradient id="insightsArea" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--foreground)" stopOpacity="0.16" />
                        <stop offset="100%" stopColor="var(--foreground)" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    <polygon points={areaPoints} fill="url(#insightsArea)" />
                    <polyline
                      points={points}
                      fill="none"
                      stroke="var(--foreground)"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <text x={padLeft} y={chartHeight - 6} fill="var(--muted)" fontSize="11">
                      {insights.dates[0]}
                    </text>
                    <text
                      x={chartWidth - padRight}
                      y={chartHeight - 6}
                      textAnchor="end"
                      fill="var(--muted)"
                      fontSize="11"
                    >
                      {insights.dates[1]}
                    </text>
                  </>
                )}
              </svg>

              {loadingInsights && (
                <div className="absolute inset-0 flex items-center justify-center bg-[var(--surface)]/65 backdrop-blur-[1px]">
                  <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
                </div>
              )}

              {!loadingInsights && remoteInsights && !insights && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 bg-[var(--surface)]/85">
                  <div className="grid grid-cols-3 gap-4 sm:gap-6 w-full max-w-[440px]">
                    <div className="p-3 rounded-[12px] bg-[var(--background)] border border-[var(--border)]">
                      <p className="text-[11.5px] text-[var(--muted)]">{isRu ? 'Лайки' : 'Likes'}</p>
                      <p className="text-[20px] font-bold text-[var(--foreground)] tabular-nums mt-0.5">
                        {fmtNum(remoteInsights.likesReceived)}
                      </p>
                    </div>
                    <div className="p-3 rounded-[12px] bg-[var(--background)] border border-[var(--border)]">
                      <p className="text-[11.5px] text-[var(--muted)]">{isRu ? 'Репосты' : 'Reposts'}</p>
                      <p className="text-[20px] font-bold text-[var(--foreground)] tabular-nums mt-0.5">
                        {fmtNum(remoteInsights.repostsReceived)}
                      </p>
                    </div>
                    <div className="p-3 rounded-[12px] bg-[var(--background)] border border-[var(--border)]">
                      <p className="text-[11.5px] text-[var(--muted)]">{isRu ? 'Поделились' : 'Shares'}</p>
                      <p className="text-[20px] font-bold text-[var(--foreground)] tabular-nums mt-0.5">
                        {fmtNum(remoteInsights.sharesReceived)}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 text-[12px] text-[var(--muted)] max-w-[380px]">
                    {isRu
                      ? 'Временной ряд по дням не возвращается текущей версией RPC; показаны точные суммарные значения за период.'
                      : 'Daily time-series are not returned by the current RPC; showing exact period totals.'}
                  </p>
                </div>
              )}

              {!loadingInsights && !insights && !remoteInsights && (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6 bg-[var(--surface)]/55 backdrop-blur-[1px]">
                  <p className="text-[14px] font-semibold text-[var(--foreground)]">
                    {t.insights.noDataTitle}
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--muted)] max-w-[340px]">
                    {t.insights.noDataSub}
                  </p>
                </div>
              )}
            </div>
          </section>

          {/* Viewers & Peak Activity Cards (video 00:53) */}
          <div
            className={`grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 pb-20 lg:pb-0 ${
              mobileTab === 'audience' ? 'grid' : 'hidden lg:grid'
            }`}
          >
            <section className="rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6">
              <h3 className="text-[15.5px] font-bold text-[var(--foreground)]">
                {t.insights.audience}
              </h3>
              <p className="text-[28px] font-extrabold text-[var(--foreground)] tabular-nums mt-2 leading-none">
                {remoteInsights
                  ? fmtNum(remoteInsights.followersCount)
                  : insights
                  ? fmtNum(insights.viewers)
                  : '—'}
              </p>
              <p className="text-[13px] text-[var(--muted)] mt-1">
                {remoteInsights
                  ? isRu
                    ? `Подписок: ${fmtNum(remoteInsights.followingCount)}`
                    : `Following: ${fmtNum(remoteInsights.followingCount)}`
                  : t.insights.audienceSub}
              </p>

              <div className="mt-5 pt-4 border-t border-[var(--border)] space-y-3">
                <p className="text-[13.5px] font-semibold text-[var(--foreground)]">
                  {t.insights.viewerTypes}
                </p>
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div className="p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)]">
                    <p className="text-[12px] text-[var(--muted)]">
                      {t.insights.followersLabel}
                    </p>
                    <p className="text-[19px] font-bold text-[var(--foreground)] tabular-nums mt-1">
                      {remoteInsights
                        ? fmtNum(remoteInsights.followersCount)
                        : followersCount !== null
                        ? followersCount
                        : '—'}
                    </p>
                    {insights && (
                      <p className="text-[11.5px] text-[var(--muted)] tabular-nums">
                        {insights.followersPct}%
                      </p>
                    )}
                  </div>
                  <div className="p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)]">
                    <p className="text-[12px] text-[var(--muted)]">
                      {remoteInsights ? (isRu ? 'Подписки' : 'Following') : t.insights.nonFollowersLabel}
                    </p>
                    <p className="text-[19px] font-bold text-[var(--foreground)] tabular-nums mt-1">
                      {remoteInsights
                        ? fmtNum(remoteInsights.followingCount)
                        : nonFollowersCount !== null
                        ? nonFollowersCount
                        : '—'}
                    </p>
                    {insights && (
                      <p className="text-[11.5px] text-[var(--muted)] tabular-nums">
                        {100 - insights.followersPct}%
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-[18px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 flex flex-col justify-between">
              <div>
                <h3 className="text-[15.5px] font-bold text-[var(--foreground)]">
                  {t.insights.peakActivity}
                </h3>
                <p className="text-[13px] text-[var(--muted)] mt-1">{t.insights.peakDays}</p>
              </div>

              {insights && insights.weekdayActivity.length > 0 ? (
                <div className="mt-6 grid grid-cols-7 gap-2 items-end h-[132px]">
                  {insights.weekdayActivity.map((d) => (
                    <div
                      key={d.dayEn}
                      className="flex flex-col items-center gap-2 h-full justify-end"
                    >
                      <div className="w-full max-w-[28px] flex-1 flex items-end">
                        <div
                          className="w-full rounded-t-[6px] bg-[var(--accent)]/85"
                          style={{ height: `${d.pct}%` }}
                        />
                      </div>
                      <span className="text-[12px] text-[var(--muted)] font-medium">
                        {locale === 'ru' ? d.dayRu : d.dayEn}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-6 h-[120px] rounded-[12px] border border-dashed border-[var(--border)] bg-[var(--background)]/40 flex items-center justify-center px-4 text-center text-[13px] text-[var(--muted)]">
                  {t.insights.audienceSub}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
