import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListFilter, Plus, Trash2 } from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { Button } from '../../components/buttons/Button';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { feedAdapter } from '../../services/feedAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export const ListsPage: React.FC = () => {
  const navigate = useNavigate();
  const lists = useAppStore((s) => s.lists);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const setLists = useAppStore((s) => s.setLists);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const setCreateFeedOpen = useAppStore((s) => s.setCreateFeedOpen);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale } = useTranslation();
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!currentUserId || !isSupabaseConfigured()) return;
    let active = true;
    setLoading(true);
    void feedAdapter.fetchLists(currentUserId).then((res) => {
      if (!active) return;
      setLoading(false);
      if (res.ok && res.data) setLists(res.data);
    });
    return () => {
      active = false;
    };
  }, [currentUserId, setLists]);

  const handleDelete = async (listId: string) => {
    const res = await feedAdapter.deleteCustomList(listId);
    if (!res.ok) {
      pushToast(res.message || t.backend.unavailableAction);
      return;
    }
    setLists(lists.filter((l) => l.id !== listId));
    pushToast(locale === 'ru' ? 'Лента удалена' : 'Feed deleted');
  };

  const headerRight = (
    <Button variant="primary" size="sm" onClick={() => setCreateFeedOpen(true)}>
      <Plus className="w-4 h-4" />
      {t.lists.createList}
    </Button>
  );

  return (
    <CenterColumn title={t.lists.title} rightSlot={headerRight}>
      <div className="px-5 sm:px-6 py-4 border-b border-[var(--border)]">
        <p className="text-[13px] text-[var(--muted)]">{t.lists.subtitle}</p>
      </div>

      {loading && lists.length === 0 ? (
        <LoadingState rows={3} />
      ) : lists.length === 0 ? (
        <EmptyState
          icon={<ListFilter className="w-5 h-5" />}
          title={t.lists.emptyTitle}
          description={t.lists.emptySub}
          action={
            <Button variant="outline" onClick={() => setCreateFeedOpen(true)}>
              {t.lists.createList}
            </Button>
          }
        />
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {lists.map((list) => (
            <div
              key={list.id}
              className="px-5 sm:px-6 py-5 flex items-center justify-between gap-4 hover:bg-[var(--surface-hover)]/40 transition-colors"
            >
              <div className="min-w-0">
                <h2 className="text-[15px] font-bold text-[var(--foreground)] truncate">
                  {list.name}
                </h2>
                {list.description && (
                  <p className="text-[13px] text-[var(--muted)] mt-0.5 leading-snug">
                    {list.description}
                  </p>
                )}
                <p className="text-[12px] text-[var(--muted)] mt-1.5 tabular-nums">
                  {list.memberIds.length} {t.lists.members} ·{' '}
                  {list.pinned ? t.lists.pinned : t.lists.unpinned}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setActiveFeed(list.id);
                    navigate('/');
                  }}
                >
                  {t.lists.openFeed}
                </Button>
                <button
                  type="button"
                  onClick={() => void handleDelete(list.id)}
                  aria-label={t.lists.delete}
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--surface-hover)] cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </CenterColumn>
  );
};
