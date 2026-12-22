import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X, Clock } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';

export const SearchPopover: React.FC = () => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const users = useAppStore((s) => s.users);
  const recentSearches = useAppStore((s) => s.recentSearches);
  const addRecentSearch = useAppStore((s) => s.addRecentSearch);
  const clearRecentSearches = useAppStore((s) => s.clearRecentSearches);
  const { t, formatFollowers } = useTranslation();

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const filteredUsers = query.trim()
    ? users.filter(
        (u) =>
          u.username.toLowerCase().includes(query.toLowerCase()) ||
          u.displayName.toLowerCase().includes(query.toLowerCase())
      )
    : [];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      navigate('/search');
      setFocused(false);
      return;
    }
    addRecentSearch(query);
    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    setFocused(false);
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} className="relative flex items-center">
        <Search className="w-[15px] h-[15px] text-[var(--muted)] absolute left-3.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.sidebar.searchPlaceholder}
          className="w-full h-[40px] pl-10 pr-9 rounded-full bg-[var(--surface-elevated)] dark:bg-[#1a1a1a] border border-[var(--border)]/80 text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none transition-colors"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear search"
            className="absolute right-3 w-5 h-5 rounded-full bg-[var(--surface-active)] flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </form>

      {focused && (
        <div
          className="absolute top-full left-0 right-0 mt-2 z-40 rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] overflow-hidden"
          style={{ boxShadow: 'var(--shadow-popover)' }}
        >
          {!query.trim() && recentSearches.length > 0 && (
            <div className="p-3 border-b border-[var(--border)]">
              <div className="flex items-center justify-between mb-2 px-1">
                <span className="text-[12px] font-semibold text-[var(--muted)]">
                  {t.sidebar.recentSearches}
                </span>
                <button
                  type="button"
                  onClick={clearRecentSearches}
                  className="text-[12px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {t.sidebar.clearAll}
                </button>
              </div>
              <div className="flex flex-col gap-0.5">
                {recentSearches.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setQuery(item);
                      navigate(`/search?q=${encodeURIComponent(item)}`);
                      setFocused(false);
                    }}
                    className="w-full flex items-center gap-2.5 px-2 py-2 rounded-[10px] text-[14px] text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer text-left"
                  >
                    <Clock className="w-4 h-4 text-[var(--muted)] shrink-0" />
                    <span className="truncate">{item}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="p-2 max-h-[300px] overflow-y-auto">
            {query.trim() ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    addRecentSearch(query);
                    navigate(`/search?q=${encodeURIComponent(query.trim())}`);
                    setFocused(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2.5 rounded-[10px] text-[14px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer text-left"
                >
                  <Search className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  <span className="truncate">
                    {t.sidebar.seeAllResults} «{query}»
                  </span>
                </button>

                {filteredUsers.slice(0, 5).map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => {
                      navigate(`/u/${user.username}`);
                      setFocused(false);
                    }}
                    className="w-full flex items-center gap-3 px-2.5 py-2 rounded-[10px] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer text-left"
                  >
                    <Avatar user={user} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 text-[14px] font-semibold text-[var(--foreground)] truncate">
                        <span className="truncate">{user.username}</span>
                        {user.verified && <VerifiedBadge size={13} />}
                      </div>
                      <p className="text-[12px] text-[var(--muted)] truncate tabular-nums">
                        {user.displayName} · {formatFollowers(user.followersCount)}
                      </p>
                    </div>
                  </button>
                ))}
              </>
            ) : recentSearches.length === 0 ? (
              <p className="px-3 py-3 text-[13px] text-[var(--muted)]">
                {t.sidebar.noQuickResults}
              </p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
