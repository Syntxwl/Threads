import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  CircleEllipsis,
  Instagram,
  Search,
  Settings,
  Share2,
  User,
} from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { ProfileHeader } from '../../components/profile/ProfileHeader';
import { ProfileCompletion } from '../../components/profile/ProfileCompletion';
import { InlineComposer } from '../../components/composer/InlineComposer';
import { PostCard } from '../../components/posts/PostCard';
import { Tabs } from '../../components/ui/Tabs';
import { EmptyState } from '../../components/ui/EmptyState';
import { LoadingState } from '../../components/ui/LoadingState';
import { Dropdown } from '../../components/ui/Dropdown';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { profileService } from '../../services/profileService';
import { feedAdapter } from '../../services/feedAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { ProfileTab } from '../../types';

const VALID_TABS: ProfileTab[] = ['threads', 'replies', 'media', 'reposts'];

export const ProfilePage: React.FC = () => {
  const { username } = useParams<{ username?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const [loadingProfile, setLoadingProfile] = useState(false);
  const [loadingTab, setLoadingTab] = useState(false);

  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const authSessionState = useAppStore((s) => s.authSessionState);
  const posts = useAppStore((s) => s.posts);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const upsertPosts = useAppStore((s) => s.upsertPosts);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t } = useTranslation();

  // Persist active tab cleanly in URL query (?tab=...) so position survives route navigation
  const rawTab = searchParams.get('tab') as ProfileTab | null;
  const activeTab: ProfileTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : 'threads';

  const handleTabChange = (nextTab: ProfileTab) => {
    const next = new URLSearchParams(searchParams);
    if (nextTab === 'threads') {
      next.delete('tab');
    } else {
      next.set('tab', nextTab);
    }
    setSearchParams(next, { replace: true });
  };

  const user = useMemo(() => {
    if (!username) {
      return currentUserId ? users.find((u) => u.id === currentUserId) ?? null : null;
    }
    return users.find((u) => u.username.toLowerCase() === username.toLowerCase()) ?? null;
  }, [username, users, currentUserId]);

  // Load remote profile when viewing /u/:username OR when /profile refreshes before own profile is hydrated
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (username) {
      let active = true;
      setLoadingProfile(true);
      void profileService.fetchProfileByUsername(username, currentUserId).then((res) => {
        if (!active) return;
        setLoadingProfile(false);
        if (res.ok && res.data) {
          upsertUsers([res.data]);
        }
      });
      return () => {
        active = false;
      };
    }

    if (!user && currentUserId && authSessionState === 'active') {
      let active = true;
      setLoadingProfile(true);
      void profileService.fetchProfileById(currentUserId, currentUserId).then((res) => {
        if (!active) return;
        setLoadingProfile(false);
        if (res.ok && res.data) {
          upsertUsers([res.data]);
        }
      });
      return () => {
        active = false;
      };
    }
  }, [username, currentUserId, authSessionState, user, upsertUsers]);

  const isOwnProfile = Boolean(user && currentUserId && user.id === currentUserId);

  // Fetch remote posts for the profile + active tab
  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured()) return;
    let active = true;
    setLoadingTab(true);
    void feedAdapter
      .fetchFeedPage({
        limit: 30,
        offset: 0,
        currentUserId,
        authorId: activeTab === 'reposts' ? undefined : user.id,
        onlyReplies: activeTab === 'replies',
        onlyMedia: activeTab === 'media',
        onlyRepostedBy: activeTab === 'reposts' ? user.id : undefined,
      })
      .then((res) => {
        if (!active) return;
        setLoadingTab(false);
        if (res.ok) {
          if (res.users?.length) upsertUsers(res.users);
          if (res.posts?.length) upsertPosts(res.posts);
        }
      });
    return () => {
      active = false;
    };
  }, [user?.id, activeTab, currentUserId, upsertUsers, upsertPosts]);
  const isOwnRoute = !username;

  const userThreadsCount = useMemo(
    () => (user ? posts.filter((p) => p.authorId === user.id && !p.parentPostId).length : 0),
    [posts, user]
  );

  const tabPosts = useMemo(() => {
    if (!user) return [];
    if (activeTab === 'threads') {
      return posts.filter((p) => p.authorId === user.id && !p.parentPostId);
    }
    if (activeTab === 'replies') {
      return posts.filter((p) => p.authorId === user.id && Boolean(p.parentPostId));
    }
    if (activeTab === 'media') {
      return posts.filter(
        (p) => p.authorId === user.id && p.media && p.media.length > 0
      );
    }
    return posts.filter((p) => p.isReposted && (isOwnProfile || p.authorId === user.id));
  }, [activeTab, posts, user, isOwnProfile]);

  const emptyMessage =
    activeTab === 'threads'
      ? t.profile.emptyThreads
      : activeTab === 'replies'
      ? t.profile.emptyReplies
      : activeTab === 'media'
      ? t.profile.emptyMedia
      : t.profile.emptyReposts;

  const tabItems: { id: ProfileTab; label: string }[] = [
    { id: 'threads', label: t.profile.tabs.threads },
    { id: 'replies', label: t.profile.tabs.replies },
    { id: 'media', label: t.profile.tabs.media },
    { id: 'reposts', label: t.profile.tabs.reposts },
  ];

  // Dedicated iOS Mobile Profile Top Bar matching IMAGE 2 (Search | Instagram | Settings)
  const mobileProfileHeader = (
    <header className="md:hidden sticky top-0 z-30 w-full pt-safe bg-[var(--background)]/92 backdrop-blur-xl">
      <div className="h-[48px] px-4 flex items-center justify-between gap-2">
        <div className="flex items-center min-w-[40px]">
          {!isOwnRoute && (
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label={t.common.back}
              className="w-10 h-10 -ml-2.5 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
            >
              <ChevronLeft className="w-[26px] h-[26px]" strokeWidth={2} />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() =>
              navigate(
                user ? `/search?q=${encodeURIComponent(`from:${user.username}`)}` : '/search'
              )
            }
            aria-label={t.profile.searchInProfile}
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
          >
            <Search className="w-[22px] h-[22px]" strokeWidth={1.9} />
          </button>

          {isOwnRoute && (
            <>
              <button
                type="button"
                onClick={() => navigate('/insights')}
                aria-label={t.nav.insights}
                className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
              >
                <Instagram className="w-[22px] h-[22px]" strokeWidth={1.85} />
              </button>

              <button
                type="button"
                onClick={() => navigate('/settings')}
                aria-label={t.nav.settings}
                className="w-10 h-10 -mr-2 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer"
              >
                <Settings className="w-[22px] h-[22px]" strokeWidth={1.9} />
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );

  // Desktop Header Right Controls matching Threads desktop reference (bare Search + CircleEllipsis)
  const headerRight = (
    <div className="flex items-center gap-1">
      {user && (
        <button
          type="button"
          onClick={() => navigate(`/search?q=${encodeURIComponent(`from:${user.username}`)}`)}
          aria-label={t.profile.searchInProfile}
          title={t.profile.searchInProfile}
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          <Search className="w-[19px] h-[19px]" strokeWidth={1.85} />
        </button>
      )}
      <div className="relative">
        <button
          type="button"
          aria-label="Profile options"
          onClick={() => setMenuOpen((v) => !v)}
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          <CircleEllipsis className="w-[20px] h-[20px]" strokeWidth={1.75} />
        </button>
        <Dropdown
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          options={[
            {
              id: 'copy',
              label: t.post.copyLink,
              icon: <Share2 className="w-4 h-4" />,
              onClick: () => {
                navigator.clipboard?.writeText(window.location.href).catch(() => {});
                pushToast(t.post.linkCopied);
              },
            },
          ]}
        />
      </div>
    </div>
  );

  if (!user) {
    return (
      <div className="w-full flex flex-col min-w-0">
        {mobileProfileHeader}
        <CenterColumn
          title={username ?? t.nav.profile}
          showBack={Boolean(username)}
          rightSlot={headerRight}
          hideMobileHeader
        >
          {/* Sticky 4-tab bar (fits cleanly at 360px with zero horizontal overflow) */}
          <div className="sticky top-[calc(env(safe-area-inset-top,0px)+48px)] md:top-[58px] z-20 bg-[var(--background)]/94 md:bg-[var(--surface)]/95 backdrop-blur-xl">
            <Tabs<ProfileTab>
              items={tabItems}
              activeId={activeTab}
              onChange={handleTabChange}
            />
          </div>

          {loadingProfile ? (
            <LoadingState rows={3} />
          ) : (
            <EmptyState
              icon={<User className="w-5 h-5" />}
              title={username ? t.profile.userNotFound : t.profile.guestTitle}
              description={username ? t.profile.userNotFoundSub : t.profile.guestSub}
            action={
              isOwnRoute ? (
                <div className="flex flex-wrap items-center justify-center gap-2.5 w-full max-w-[300px]">
                  <button
                    type="button"
                    onClick={() => navigate('/login')}
                    className="flex-1 min-w-[120px] h-[38px] px-4 rounded-[10px] bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] text-[14px] font-semibold active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {t.auth.loginButton}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/settings')}
                    className="flex-1 min-w-[120px] h-[38px] px-4 rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] text-[var(--foreground)] text-[14px] font-semibold active:scale-[0.98] transition-all cursor-pointer"
                  >
                    {t.nav.settings}
                  </button>
                </div>
              ) : undefined
            }
            />
          )}
        </CenterColumn>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col min-w-0">
      {mobileProfileHeader}
      <CenterColumn
        title={user.username}
        showBack={Boolean(username)}
        rightSlot={headerRight}
        hideMobileHeader
      >
        <ProfileHeader user={user} isOwnProfile={isOwnProfile} />

        {/* Sticky Tabs Bar matching IMAGE 1 scroll behavior */}
        <div className="sticky top-[calc(env(safe-area-inset-top,0px)+48px)] md:top-[58px] z-20 bg-[var(--background)]/94 md:bg-[var(--surface)]/95 backdrop-blur-xl">
          <Tabs<ProfileTab>
            items={tabItems}
            activeId={activeTab}
            onChange={handleTabChange}
          />
        </div>

        {isOwnProfile && activeTab === 'threads' && (
          <>
            <InlineComposer />
            <ProfileCompletion user={user} userThreadsCount={userThreadsCount} />
          </>
        )}

        {loadingTab && tabPosts.length === 0 ? (
          <LoadingState rows={2} />
        ) : tabPosts.length === 0 ? (
          <EmptyState title={emptyMessage} />
        ) : (
          <div>
            {tabPosts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        )}
      </CenterColumn>
    </div>
  );
};
