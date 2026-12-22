import React from 'react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { UserCard } from '../ui/UserCard';

export const SuggestedUsersCard: React.FC = () => {
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const { t } = useTranslation();

  const suggestions = users.filter((u) => u.id !== currentUserId).slice(0, 5);

  return (
    <section className="px-1 pt-2">
      <h2 className="text-[15px] font-bold text-[var(--foreground)] mb-3">
        {t.sidebar.suggestedFollows}
      </h2>
      {suggestions.length === 0 ? (
        <p className="py-2 text-[13px] text-[var(--muted)] leading-relaxed">
          {t.sidebar.noSuggestions}
        </p>
      ) : (
        <div className="divide-y divide-[var(--border)]/70">
          {suggestions.map((user) => (
            <UserCard key={user.id} user={user} compact showBio />
          ))}
        </div>
      )}
    </section>
  );
};
