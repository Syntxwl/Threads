import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AtSign,
  CheckCheck,
  ChevronDown,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  UserPlus,
} from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { Avatar } from '../../components/ui/Avatar';
import { VerifiedBadge } from '../../components/icons/VerifiedBadge';
import { Button } from '../../components/buttons/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { Dropdown } from '../../components/ui/Dropdown';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { notificationsService } from '../../services/notificationsService';
import { formatFullDateTime, formatPostDate, parseSafeTimestamp } from '../../utils/dateFormat';
import { ActivityFilter } from '../../types';

const badgeMeta: Record<
  Exclude<ActivityFilter, 'all'>,
  { bg: string; icon: React.ComponentType<{ className?: string }> }
> = {
  likes: { bg: '#FF3040', icon: Heart },
  follows: { bg: '#6E3AFF', icon: UserPlus },
  replies: { bg: '#0095F6', icon: MessageCircle },
  mentions: { bg: '#16A34A', icon: AtSign },
  reposts: { bg: '#C026D3', icon: Repeat2 },
};

export const ActivityPage: React.FC = () => {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const activities = useAppStore((s) => s.activities);
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const setActivities = useAppStore((s) => s.setActivities);
  const markActivityRead = useAppStore((s) => s.markActivityRead);
  const markAllActivitiesRead = useAppStore((s) => s.markAllActivitiesRead);
  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale } = useTranslation();

  const loadNotifications = useCallback(async () => {
    if (!isBackendConnected || !currentUserId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await notificationsService.fetchNotifications(currentUserId);
      if (res.ok && res.data) {
        if (res.data.users.length > 0) upsertUsers(res.data.users);
        setActivities(res.data.items);
      } else {
        setError(res.message || (locale === 'ru' ? 'Не удалось загрузить уведомления' : 'Failed to load activity'));
      }
    } finally {
      setLoading(false);
    }
  }, [isBackendConnected, currentUserId, upsertUsers, setActivities, locale]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  const filters: { id: ActivityFilter; label: string }[] = [
    { id: 'all', label: t.activity.filters.all },
    { id: 'follows', label: t.activity.filters.follows },
    { id: 'replies', label: t.activity.filters.replies },
    { id: 'mentions', label: t.activity.filters.mentions },
    { id: 'reposts', label: t.activity.filters.reposts },
    { id: 'likes', label: t.activity.filters.likes },
  ];

  const activeFilterLabel =
    filters.find((f) => f.id === filter)?.label ?? t.activity.filters.all;

  const filtered = useMemo(() => {
    if (filter === 'all') return activities;
    return activities.filter((a) => a.type === filter);
  }, [activities, filter]);

  const unreadCount = activities.filter((a) => !a.isRead).length;

  // Title + Filter Dropdown matching Video 4 (00:34–00:36): «Действия» + «Все v»
  const headerTitle = (
    <div className="relative inline-flex items-center gap-2">
      <span className="text-[15.5px] font-bold text-[var(--foreground)]">
        {t.activity.title}
      </span>
      <button
        type="button"
        onClick={() => setFilterMenuOpen((v) => !v)}
        className="inline-flex items-center gap-1 text-[14px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
      >
        <span>{activeFilterLabel}</span>
        <ChevronDown className="w-3.5 h-3.5" />
      </button>

      <Dropdown
        open={filterMenuOpen}
        onClose={() => setFilterMenuOpen(false)}
        align="left"
        options={filters.map((f) => ({
          id: f.id,
          label: f.label,
          onClick: () => setFilter(f.id),
        }))}
      />
    </div>
  );

  const headerRight = (
    <div className="relative">
      <button
        type="button"
        onClick={() => setMoreMenuOpen((v) => !v)}
        aria-label={t.activity.title}
        className="w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>
      <Dropdown
        open={moreMenuOpen}
        onClose={() => setMoreMenuOpen(false)}
        align="right"
        options={[
          {
            id: 'mark_all',
            label:
              unreadCount > 0
                ? `${t.activity.markAllRead} (${unreadCount})`
                : t.activity.markAllRead,
            icon: <CheckCheck className="w-4 h-4" />,
            onClick: () => {
              if (unreadCount > 0) markAllActivitiesRead();
            },
          },
        ]}
      />
    </div>
  );

  return (
    <CenterColumn title={headerTitle} rightSlot={headerRight} hideMobileHeader>
      <div className="sticky top-[52px] md:static z-20 px-4 sm:px-5 py-2.5 md:py-3 border-b border-[var(--border)] bg-[var(--background)]/95 md:bg-transparent backdrop-blur-md md:backdrop-blur-none flex items-center gap-2 overflow-x-auto no-scrollbar">
        {filters.map((item) => {
          const isActive = filter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`h-[32px] px-3.5 rounded-[10px] text-[13px] font-semibold whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] border-transparent'
                  : 'bg-transparent text-[var(--foreground)] border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {loading && activities.length === 0 ? (
        <div className="py-16 flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--muted)]" />
        </div>
      ) : error && activities.length === 0 ? (
        <EmptyState
          icon={<Heart className="w-5 h-5" />}
          title={error}
          action={
            <Button variant="outline" size="sm" onClick={() => void loadNotifications()}>
              {locale === 'ru' ? 'Повторить' : 'Retry'}
            </Button>
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Heart className="w-5 h-5" />}
          title={t.activity.empty}
          description={t.activity.emptySub}
        />
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {filtered.map((item) => {
            const actor = users.find((u) => u.id === item.actorId);
            if (!actor) return null;
            const meta = badgeMeta[item.type];
            const BadgeIcon = meta.icon;

            return (
              <div
                key={item.id}
                onClick={() => {
                  markActivityRead(item.id);
                  if (item.targetPostId) navigate(`/post/${item.targetPostId}`);
                }}
                className={`px-5 sm:px-6 py-4 flex items-start gap-3.5 transition-colors cursor-pointer ${
                  item.isRead
                    ? 'hover:bg-[var(--surface-hover)]/45'
                    : 'bg-[var(--surface-hover)]/50 hover:bg-[var(--surface-hover)]'
                }`}
              >
                <div className="relative shrink-0 mt-0.5">
                  <Link
                    to={`/u/${actor.username}`}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Avatar user={actor} size="md" />
                  </Link>
                  <span
                    className="absolute -bottom-1 -right-1 w-[18px] h-[18px] rounded-full border-2 border-[var(--surface)] flex items-center justify-center text-white"
                    style={{ backgroundColor: meta.bg }}
                  >
                    <BadgeIcon className="w-2.5 h-2.5" />
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Link
                          to={`/u/${actor.username}`}
                          onClick={(e) => e.stopPropagation()}
                          className="text-[14px] font-semibold text-[var(--foreground)] hover:underline inline-flex items-center gap-1"
                        >
                          {actor.username}
                          {actor.verified && <VerifiedBadge size={13} />}
                        </Link>
                        {(() => {
                          const parsedDate = parseSafeTimestamp(item.createdAt);
                          const displayDate = formatPostDate(item.createdAt, locale);
                          if (!displayDate) return null;
                          return (
                            <time
                              dateTime={parsedDate ? parsedDate.toISOString() : undefined}
                              title={formatFullDateTime(item.createdAt, locale) || undefined}
                              className="text-[13px] text-[var(--muted)] tabular-nums whitespace-nowrap"
                            >
                              {displayDate}
                            </time>
                          );
                        })()}
                      </div>
                      <p className="text-[14px] text-[var(--muted)] mt-0.5">
                        {t.activity.types[item.type]}
                      </p>
                      {item.snippet && (
                        <p className="text-[14px] text-[var(--foreground)] mt-1 line-clamp-2">
                          {item.snippet}
                        </p>
                      )}
                    </div>

                    {item.type === 'follows' && (
                      <Button
                        size="sm"
                        variant={actor.isFollowing ? 'outline' : 'primary'}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!toggleFollow(actor.id)) {
                            pushToast(t.backend.unavailableAction);
                          }
                        }}
                      >
                        {actor.isFollowing ? t.sidebar.following : t.sidebar.follow}
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </CenterColumn>
  );
};
