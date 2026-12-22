import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bookmark, Folder } from 'lucide-react';
import { PostCard } from '../../components/posts/PostCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { Button } from '../../components/buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { feedAdapter } from '../../services/feedAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';

export const SavedPage: React.FC = () => {
  const [activeCollection, setActiveCollection] = useState<'all'>('all');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const posts = useAppStore((s) => s.posts);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const upsertPosts = useAppStore((s) => s.upsertPosts);
  const { t } = useTranslation();

  useEffect(() => {
    if (!currentUserId || !isSupabaseConfigured()) return;
    let active = true;
    setLoading(true);
    void feedAdapter
      .fetchFeedPage({ onlySaved: true, currentUserId, limit: 50, offset: 0 })
      .then((res) => {
        if (!active) return;
        setLoading(false);
        if (res.ok) {
          if (res.users?.length) upsertUsers(res.users);
          if (res.posts?.length) upsertPosts(res.posts);
        }
      });
    return () => {
      active = false;
    };
  }, [currentUserId, upsertUsers, upsertPosts]);

  const savedPosts = posts.filter((p) => p.isSaved);

  return (
    <div className="min-h-[calc(100vh-108px)] md:min-h-screen flex flex-col md:flex-row bg-[var(--background)]">
      <aside className="w-full md:w-[270px] lg:w-[296px] shrink-0 border-b md:border-b-0 md:border-r border-[var(--border)] px-5 py-5">
        <h1 className="text-[19px] font-bold text-[var(--foreground)] mb-4">
          {t.saved.title}
        </h1>

        <div className="space-y-1">
          <button
            type="button"
            onClick={() => setActiveCollection('all')}
            className={`w-full h-[46px] px-3.5 rounded-[12px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
              activeCollection === 'all'
                ? 'bg-[var(--surface-active)] text-[var(--foreground)] font-semibold'
                : 'text-[var(--foreground-secondary)] hover:bg-[var(--surface-hover)]'
            }`}
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <Folder className="w-[18px] h-[18px] text-amber-400/90 shrink-0" strokeWidth={1.8} />
              <span className="text-[14.5px] truncate">{t.saved.allSaved}</span>
            </span>
            {savedPosts.length > 0 && (
              <span className="text-[12px] text-[var(--muted)] tabular-nums">
                {savedPosts.length}
              </span>
            )}
          </button>
        </div>

        <p className="mt-4 px-1 text-[12px] text-[var(--muted)] leading-relaxed">
          {t.saved.subtitle}
        </p>
      </aside>

      <section className="flex-1 min-w-0 flex justify-center px-0 sm:px-6 md:py-4">
        <div className="w-full max-w-[var(--feed-max-width)] flex flex-col">
          <div className="flex-1 bg-[var(--surface)] md:rounded-[24px] md:border md:border-[var(--border)] overflow-hidden min-h-[calc(100vh-140px)] md:min-h-[calc(100vh-32px)] pb-[calc(env(safe-area-inset-bottom,0px)+82px)] md:pb-0">
            {loading && savedPosts.length === 0 ? (
              <LoadingState rows={3} />
            ) : savedPosts.length === 0 ? (
              <EmptyState
                icon={<Bookmark className="w-5 h-5" />}
                title={t.saved.emptyTitle}
                description={t.saved.emptySub}
                action={
                  <Button variant="primary" onClick={() => navigate('/')}>
                    {t.saved.exploreFeed}
                  </Button>
                }
              />
            ) : (
              <div>
                {savedPosts.map((post) => (
                  <PostCard key={post.id} post={post} />
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
