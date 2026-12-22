import React, { useEffect } from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { profileService } from '../../services/profileService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { UserCard } from '../ui/UserCard';

export const SuggestedUsersCard: React.FC = () => {
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const { t } = useTranslation();

  const suggestions = users.filter((u) => u.id !== currentUserId).slice(0, 5);

  useEffect(() => {
    if (!isSupabaseConfigured() || !isBackendConnected || suggestions.length >= 3) return;
    let active = true;
    void profileService.fetchSuggestedProfiles(currentUserId, 8).then((res) => {
      if (!active || !res.ok || !res.data?.length) return;
      upsertUsers(res.data);
    });
    return () => {
      active = false;
    };
  }, [isBackendConnected, currentUserId, suggestions.length, upsertUsers]);

  return (
    <section className="px-1">
      <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-3.5 tracking-[-0.01em]">
        {t.sidebar.suggestedFollows}
      </h2>
      {suggestions.length === 0 ? (
        <p className="py-2 text-[13px] text-[var(--muted)] leading-relaxed">
          {t.sidebar.noSuggestions}
        </p>
      ) : (
        <div className="flex flex-col gap-3.5">
          {suggestions.map((user) => (
            <UserCard key={user.id} user={user} compact showBio />
          ))}
        </div>
      )}
    </section>
  );
};
