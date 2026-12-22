import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, Hash, Loader2, Search as SearchIcon, X } from 'lucide-react';
import { CenterColumn } from '../../components/layout/CenterColumn';
import { Tabs } from '../../components/ui/Tabs';
import { Avatar } from '../../components/ui/Avatar';
import { VerifiedBadge } from '../../components/icons/VerifiedBadge';
import { PostCard } from '../../components/posts/PostCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { searchService } from '../../services/searchService';
import { profileService } from '../../services/profileService';
import { canNavigateBackInApp } from '../../utils/threadTree';
import { PostItem, SearchFilter, UserProfile } from '../../types';

interface SearchUserRowProps {
  user: UserProfile;
  isLast?: boolean;
}

const SearchUserRow: React.FC<SearchUserRowProps> = ({ user, isLast = false }) => {
  const currentUserId = useAppStore((s) => s.currentUserId);
  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, formatFollowers } = useTranslation();

  const isMe = Boolean(currentUserId && user.id === currentUserId);
  const profilePath = isMe ? '/profile' : `/u/${user.username}`;

  return (
    <div className="flex items-start gap-3 px-4 md:px-6 pt-3.5">
      <Link
        to={profilePath}
        className="shrink-0 mt-0.5 active:opacity-80 transition-opacity"
        aria-label={user.username}
      >
        <Avatar
          user={user}
          size="md"
          className="[&_div]:!w-[38px] [&_div]:!h-[38px]"
        />
      </Link>

      <div
        className={`flex-1 min-w-0 pb-3.5 ${
          isLast ? '' : 'border-b border-[var(--border)]'
        }`}
      >
        <div className="flex items-center justify-between gap-3">
          <Link
            to={profilePath}
            className="min-w-0 flex-1 block active:opacity-70 transition-opacity"
          >
            <div className="flex items-center gap-1 min-w-0">
              <span className="text-[15px] font-bold leading-[1.28] text-[var(--foreground)] truncate">
                {user.username}
              </span>
              {user.verified && <VerifiedBadge size={15} className="shrink-0" />}
            </div>
            <p className="text-[14.5px] leading-[1.28] text-[var(--muted)] truncate mt-0.5">
              {user.displayName}
            </p>
          </Link>

          {!isMe && (
            <button
              type="button"
              onClick={() => {
                if (!toggleFollow(user.id)) {
                  pushToast(t.backend.unavailableAction);
                }
              }}
              className={`shrink-0 h-[40px] w-[132px] min-[375px]:w-[146px] min-[390px]:w-[162px] min-[402px]:w-[172px] min-[430px]:w-[184px] md:w-[152px] px-3 rounded-[11px] text-[14.5px] font-semibold tracking-[-0.01em] whitespace-nowrap truncate active:scale-[0.97] transition-all cursor-pointer ${
                user.isFollowing
                  ? 'bg-transparent border border-[var(--border-strong)] text-[var(--muted)] hover:bg-[var(--surface-hover)]'
                  : 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)]'
              }`}
            >
              {user.isFollowing ? t.sidebar.following : t.sidebar.follow}
            </button>
          )}
        </div>

        <p className="mt-2.5 text-[14.5px] leading-[1.2] text-[var(--foreground)]/92 tabular-nums">
          {formatFollowers(user.followersCount, { compact: true })}
        </p>
      </div>
    </div>
  );
};

const SuggestionsSkeleton: React.FC = () => (
  <div aria-hidden="true">
    {Array.from({ length: 6 }).map((_, idx) => (
      <div key={idx} className="flex items-start gap-3 px-4 md:px-6 pt-3.5 animate-pulse">
        <div className="w-[38px] h-[38px] rounded-full bg-[var(--surface-hover)] shrink-0 mt-0.5" />
        <div className="flex-1 min-w-0 pb-3.5 border-b border-[var(--border)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="h-[15px] w-28 max-w-full rounded bg-[var(--surface-hover)]" />
              <div className="h-[14px] w-24 max-w-full rounded bg-[var(--surface-hover)]/80" />
            </div>
            <div className="h-[40px] w-[132px] min-[375px]:w-[146px] min-[390px]:w-[162px] min-[402px]:w-[172px] min-[430px]:w-[184px] md:w-[152px] rounded-[11px] bg-[var(--surface-hover)] shrink-0" />
          </div>
          <div className="mt-2.5 h-[14px] w-32 rounded bg-[var(--surface-hover)]/75" />
        </div>
      </div>
    ))}
  </div>
);

export const SearchPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get('q') ?? '';

  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<SearchFilter>('top');

  // Search query state
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [remoteUserIds, setRemoteUserIds] = useState<string[] | null>(null);
  const [remotePosts, setRemotePosts] = useState<PostItem[] | null>(null);

  // Suggested follows state (real accounts from Supabase)
  const [suggestedIds, setSuggestedIds] = useState<string[]>([]);
  const [suggestedLoading, setSuggestedLoading] = useState(false);
  const [suggestedError, setSuggestedError] = useState<string | null>(null);

  const searchSeqRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const users = useAppStore((s) => s.users);
  const posts = useAppStore((s) => s.posts);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const trendingTopics = useAppStore((s) => s.trendingTopics);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const upsertPosts = useAppStore((s) => s.upsertPosts);
  const setTrendingTopics = useAppStore((s) => s.setTrendingTopics);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const { t, locale } = useTranslation();

  const usersById = useMemo(() => {
    const map = new Map<string, UserProfile>();
    for (const u of users) map.set(u.id, u);
    return map;
  }, [users]);

  useEffect(() => {
    const urlQuery = searchParams.get('q') ?? '';
    setQuery((prev) => (prev === urlQuery ? prev : urlQuery));
  }, [searchParams]);

  const loadSuggestions = useCallback(async () => {
    if (!isBackendConnected) {
      setSuggestedIds([]);
      setSuggestedError(null);
      setSuggestedLoading(false);
      return;
    }

    setSuggestedLoading(true);
    setSuggestedError(null);
    const res = await profileService.fetchSuggestedProfiles(currentUserId, 25);
    if (res.ok && res.data) {
      if (res.data.length > 0) upsertUsers(res.data);
      setSuggestedIds(res.data.map((u) => u.id));
      setSuggestedError(null);
    } else {
      setSuggestedError(
        res.message ||
          (locale === 'ru'
            ? 'Не удалось загрузить рекомендации'
            : 'Could not load suggestions')
      );
      setSuggestedIds([]);
    }
    setSuggestedLoading(false);
  }, [isBackendConnected, currentUserId, upsertUsers, locale]);

  useEffect(() => {
    let active = true;
    if (!isBackendConnected) {
      setSuggestedIds([]);
      setSuggestedError(null);
      setSuggestedLoading(false);
      return undefined;
    }

    setSuggestedLoading(true);
    setSuggestedError(null);

    void Promise.all([
      profileService.fetchSuggestedProfiles(currentUserId, 25),
      searchService.fetchTrendingTopics(20),
    ]).then(([suggRes, topicsRes]) => {
      if (!active) return;
      if (suggRes.ok && suggRes.data) {
        if (suggRes.data.length > 0) upsertUsers(suggRes.data);
        setSuggestedIds(suggRes.data.map((u) => u.id));
        setSuggestedError(null);
      } else {
        setSuggestedError(
          suggRes.message ||
            (locale === 'ru'
              ? 'Не удалось загрузить рекомендации'
              : 'Could not load suggestions')
        );
        setSuggestedIds([]);
      }
      if (topicsRes.ok && topicsRes.data) {
        setTrendingTopics(topicsRes.data);
      }
      setSuggestedLoading(false);
    });

    return () => {
      active = false;
    };
  }, [isBackendConnected, currentUserId, upsertUsers, setTrendingTopics, locale]);

  const trimmedQuery = query.trim();
  const normalized = trimmedQuery.replace(/^@+/, '').toLowerCase();
  const isSearchingMode = trimmedQuery.length > 0;

  const runSearch = useCallback(
    async (rawTerm: string, activeFilter: SearchFilter) => {
      const cleanTerm = rawTerm.trim();
      if (!isBackendConnected || !cleanTerm) {
        setRemoteUserIds(null);
        setRemotePosts(null);
        setSearchError(null);
        setSearching(false);
        return;
      }

      const seq = ++searchSeqRef.current;
      setSearching(true);
      setSearchError(null);

      try {
        const sortMode = activeFilter === 'recent' ? 'recent' : 'top';
        const [profRes, postRes] = await Promise.all([
          searchService.searchProfiles(cleanTerm, currentUserId, 25),
          searchService.searchPosts(cleanTerm, sortMode, currentUserId, 25),
        ]);

        if (seq !== searchSeqRef.current) return;

        let firstErr: string | null = null;
        if (profRes.ok && profRes.data) {
          if (profRes.data.length > 0) upsertUsers(profRes.data);
          setRemoteUserIds(profRes.data.map((u) => u.id));
        } else {
          firstErr = profRes.message || (locale === 'ru' ? 'Ошибка поиска' : 'Search failed');
          setRemoteUserIds([]);
        }

        if (postRes.ok && postRes.data) {
          if (postRes.data.users.length > 0) upsertUsers(postRes.data.users);
          if (postRes.data.posts.length > 0) upsertPosts(postRes.data.posts);
          setRemotePosts(postRes.data.posts);
        } else {
          if (!firstErr) {
            firstErr = postRes.message || (locale === 'ru' ? 'Ошибка поиска' : 'Search failed');
          }
          setRemotePosts([]);
        }

        setSearchError(firstErr && profRes.ok === false && postRes.ok === false ? firstErr : null);
      } finally {
        if (seq === searchSeqRef.current) setSearching(false);
      }
    },
    [isBackendConnected, currentUserId, upsertUsers, upsertPosts, locale]
  );

  // Debounced remote search via Supabase RPCs
  useEffect(() => {
    if (!isBackendConnected || !trimmedQuery) {
      searchSeqRef.current += 1;
      setRemoteUserIds(null);
      setRemotePosts(null);
      setSearchError(null);
      setSearching(false);
      return undefined;
    }

    setSearching(true);
    setSearchError(null);
    const timer = window.setTimeout(() => {
      void runSearch(trimmedQuery, filter);
    }, 280);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isBackendConnected, trimmedQuery, filter, runSearch]);

  // Live store-backed suggested users (follow button updates instantly everywhere)
  const suggestedUsers = useMemo(() => {
    if (isBackendConnected) {
      return suggestedIds
        .map((id) => usersById.get(id))
        .filter((u): u is UserProfile => Boolean(u && (!currentUserId || u.id !== currentUserId)));
    }
    return users.filter((u) => (!currentUserId || u.id !== currentUserId) && !u.isPrivate);
  }, [isBackendConnected, suggestedIds, usersById, users, currentUserId]);

  // Live store-backed matching users (follow button updates instantly everywhere)
  const matchingUsers = useMemo(() => {
    if (!isSearchingMode) return suggestedUsers;
    if (isBackendConnected && remoteUserIds !== null) {
      return remoteUserIds
        .map((id) => usersById.get(id))
        .filter((u): u is UserProfile => Boolean(u));
    }
    return users.filter(
      (u) =>
        u.username.toLowerCase().includes(normalized) ||
        u.displayName.toLowerCase().includes(normalized) ||
        u.bio.toLowerCase().includes(normalized)
    );
  }, [isSearchingMode, suggestedUsers, isBackendConnected, remoteUserIds, usersById, users, normalized]);

  const matchingPosts = useMemo(() => {
    if (isBackendConnected && isSearchingMode && remotePosts !== null) return remotePosts;
    const base = posts.filter((p) => !p.parentPostId);
    const filtered = !normalized
      ? base
      : base.filter((p) => {
          const author = usersById.get(p.authorId);
          return (
            p.content.toLowerCase().includes(normalized) ||
            (p.topic?.toLowerCase().includes(normalized) ?? false) ||
            (author?.username.toLowerCase().includes(normalized) ?? false) ||
            (author?.displayName.toLowerCase().includes(normalized) ?? false)
          );
        });
    if (filter === 'recent') {
      return [...filtered].sort((a, b) => b.timestampMs - a.timestampMs);
    }
    return [...filtered].sort((a, b) => b.likesCount - a.likesCount);
  }, [isBackendConnected, isSearchingMode, remotePosts, posts, normalized, usersById, filter]);

  const matchingTopics = useMemo(() => {
    if (!normalized) return trendingTopics;
    return trendingTopics.filter((item) => item.tag.toLowerCase().includes(normalized));
  }, [trendingTopics, normalized]);

  const handleSearchChange = (value: string) => {
    setQuery(value);
    if (value.trim()) {
      setSearchParams({ q: value }, { replace: true });
    } else {
      setSearchParams({}, { replace: true });
    }
  };

  const handleBack = () => {
    if (canNavigateBackInApp()) {
      navigate(-1);
    } else {
      navigate('/');
    }
  };

  const hasAnySearchResults =
    (filter === 'profiles' && matchingUsers.length > 0) ||
    (filter === 'topics' && matchingTopics.length > 0) ||
    ((filter === 'top' || filter === 'recent') &&
      (matchingUsers.length > 0 || matchingPosts.length > 0));

  const searchBarNode = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmedQuery) {
          addRecentSearch(trimmedQuery);
          inputRef.current?.blur();
        }
      }}
    >
      <div className="relative flex items-center h-[44px] px-3.5 rounded-[14px] bg-[var(--surface-hover)] dark:bg-[#1c1c1e] border border-transparent focus-within:border-[var(--border-strong)] transition-colors">
        <SearchIcon
          className="w-[18px] h-[18px] text-[var(--muted)] shrink-0 mr-2.5"
          strokeWidth={1.9}
        />
        <input
          ref={inputRef}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          value={query}
          onChange={(e) => handleSearchChange(e.target.value)}
          placeholder={t.search.placeholder}
          aria-label={t.search.title}
          className="flex-1 min-w-0 bg-transparent text-[16px] leading-snug text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-decoration]:hidden"
        />
        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              handleSearchChange('');
              inputRef.current?.focus();
            }}
            aria-label={locale === 'ru' ? 'Очистить' : 'Clear'}
            className="ml-1.5 w-6 h-6 rounded-full bg-[var(--muted)]/25 flex items-center justify-center text-[var(--foreground)]/80 hover:bg-[var(--muted)]/40 active:scale-90 transition-all cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" strokeWidth={2.4} />
          </button>
        )}
      </div>
    </form>
  );

  return (
    <CenterColumn title={t.search.title} hideMobileHeader>
      {/* Mobile Pixel-Perfect Threads Search Header (REFERENCE 1 — IMG_2063) */}
      <div className="md:hidden sticky top-0 z-30 pt-safe bg-[var(--background)]/95 backdrop-blur-xl">
        <div className="px-3 pt-2 pb-2 flex items-center gap-0.5">
          <button
            type="button"
            onClick={handleBack}
            aria-label={t.common.back}
            className="w-10 h-10 -ml-2 rounded-full flex items-center justify-center text-[var(--foreground)] active:scale-90 transition-transform cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-[28px] h-[28px]" strokeWidth={2.2} />
          </button>
          <h1 className="text-[28px] min-[375px]:text-[30px] leading-[1.08] font-extrabold tracking-[-0.03em] text-[var(--foreground)] truncate">
            {t.search.title}
          </h1>
        </div>
        <div className="px-4 pt-0.5 pb-3">{searchBarNode}</div>
      </div>

      {/* Desktop Search Bar (inside CenterColumn card surface) */}
      <div className="hidden md:block px-6 pt-5 pb-3">{searchBarNode}</div>

      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        className="pb-[calc(env(safe-area-inset-bottom,0px)+100px)] md:pb-10"
      >
        {!isSearchingMode ? (
          /* ================= DEFAULT STATE: «Рекомендуемые подписки» (IMG_2063) ================= */
          <section>
            <div className="px-4 md:px-6 pt-2.5 md:pt-3 pb-1">
              <h2 className="text-[15px] font-semibold text-[var(--muted)] tracking-[-0.01em]">
                {t.sidebar.suggestedFollows}
              </h2>
            </div>

            {suggestedLoading ? (
              <SuggestionsSkeleton />
            ) : suggestedError ? (
              <div className="px-4 md:px-6 py-10 text-center space-y-3">
                <p className="text-[14.5px] text-[var(--muted)]">{suggestedError}</p>
                <button
                  type="button"
                  onClick={() => void loadSuggestions()}
                  className="h-[38px] px-5 rounded-[10px] bg-[var(--surface-hover)] border border-[var(--border)] text-[14px] font-semibold text-[var(--foreground)] active:scale-95 transition-transform cursor-pointer"
                >
                  {locale === 'ru' ? 'Повторить' : 'Retry'}
                </button>
              </div>
            ) : suggestedUsers.length === 0 ? (
              <EmptyState
                icon={<SearchIcon className="w-5 h-5" />}
                title={
                  isBackendConnected
                    ? locale === 'ru'
                      ? 'Пока нет рекомендаций'
                      : 'No suggestions yet'
                    : t.search.emptyInitial
                }
                description={
                  isBackendConnected
                    ? locale === 'ru'
                      ? 'Здесь появятся реальные профили, на которые можно подписаться.'
                      : 'Real accounts you can follow will appear here.'
                    : t.sidebar.noSuggestions
                }
              />
            ) : (
              <div>
                {suggestedUsers.map((user, idx) => (
                  <SearchUserRow
                    key={user.id}
                    user={user}
                    isLast={idx === suggestedUsers.length - 1}
                  />
                ))}
              </div>
            )}
          </section>
        ) : (
          /* ================= ACTIVE SEARCH RESULTS ================= */
          <div>
            <Tabs<SearchFilter>
              activeId={filter}
              onChange={setFilter}
              items={[
                { id: 'top', label: t.search.tabs.top },
                { id: 'recent', label: t.search.tabs.recent },
                { id: 'profiles', label: t.search.tabs.profiles },
                { id: 'topics', label: t.search.tabs.topics },
              ]}
            />

            {searching && (
              <div className="py-8 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--muted)]" />
              </div>
            )}

            {!searching && searchError && (
              <div className="px-4 md:px-6 py-10 text-center space-y-3">
                <p className="text-[14.5px] text-[var(--muted)]">{searchError}</p>
                <button
                  type="button"
                  onClick={() => void runSearch(trimmedQuery, filter)}
                  className="h-[38px] px-5 rounded-[10px] bg-[var(--surface-hover)] border border-[var(--border)] text-[14px] font-semibold text-[var(--foreground)] active:scale-95 transition-transform cursor-pointer"
                >
                  {locale === 'ru' ? 'Повторить' : 'Retry'}
                </button>
              </div>
            )}

            {!searching && !searchError && !hasAnySearchResults && (
              <EmptyState
                icon={<SearchIcon className="w-5 h-5" />}
                title={t.search.noResults}
                description={t.search.noResultsSub}
              />
            )}

            {!searching && !searchError && hasAnySearchResults && (
              <div>
                {(filter === 'profiles' || (filter === 'top' && matchingUsers.length > 0)) && (
                  <section>
                    {filter === 'top' && (
                      <div className="px-4 md:px-6 pt-4 pb-1">
                        <h2 className="text-[14px] font-semibold text-[var(--muted)]">
                          {t.search.peopleSection}
                        </h2>
                      </div>
                    )}
                    {(filter === 'profiles' ? matchingUsers : matchingUsers.slice(0, 5)).map(
                      (user, idx, arr) => (
                        <SearchUserRow
                          key={user.id}
                          user={user}
                          isLast={idx === arr.length - 1}
                        />
                      )
                    )}
                  </section>
                )}

                {filter === 'topics' && (
                  <section className="divide-y divide-[var(--border)]">
                    <div className="px-4 md:px-6 pt-4 pb-2">
                      <h2 className="text-[14px] font-semibold text-[var(--muted)]">
                        {t.search.topicsSection}
                      </h2>
                    </div>
                    {matchingTopics.map((topic) => (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => {
                          handleSearchChange(topic.tag);
                          setFilter('top');
                        }}
                        className="w-full px-4 md:px-6 py-4 flex items-center justify-between hover:bg-[var(--surface-hover)]/60 transition-colors cursor-pointer text-left"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-9 h-9 rounded-full border border-[var(--border)] bg-[var(--background)] flex items-center justify-center text-[var(--muted)] shrink-0">
                            <Hash className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-[15px] font-semibold text-[var(--foreground)] truncate">
                              {topic.tag}
                            </p>
                            <p className="text-[13px] text-[var(--muted)] tabular-nums">
                              {topic.postsCount.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US')}{' '}
                              {t.search.postsCount}
                            </p>
                          </div>
                        </div>
                      </button>
                    ))}
                  </section>
                )}

                {(filter === 'top' || filter === 'recent') && matchingPosts.length > 0 && (
                  <section>
                    <div className="px-4 md:px-6 pt-4 pb-1 border-t border-[var(--border)]">
                      <h2 className="text-[14px] font-semibold text-[var(--muted)]">
                        {t.search.postsSection}
                      </h2>
                    </div>
                    {matchingPosts.map((post) => (
                      <PostCard key={post.id} post={post} />
                    ))}
                  </section>
                )}
              </div>
            )}
          </div>
        )}
      </motion.div>
    </CenterColumn>
  );
};
