import React from 'react';
import { Avatar } from '../ui/Avatar';
import { Button } from '../buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

export const InlineComposer: React.FC = () => {
  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const openComposer = useAppStore((s) => s.openComposer);
  const { t } = useTranslation();

  const me = currentUserId ? users.find((u) => u.id === currentUserId) : null;

  return (
    <div
      onClick={() => openComposer()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openComposer();
        }
      }}
      className="px-4 sm:px-6 py-4 border-b border-[var(--border)] flex items-center justify-between gap-3 cursor-text hover:bg-[var(--surface-hover)]/35 transition-colors"
    >
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <Avatar user={me} size="md" />
        <span className="text-[15px] text-[var(--muted)] truncate">
          {t.home.whatsNew}
        </span>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={(e) => {
          e.stopPropagation();
          openComposer();
        }}
      >
        {t.home.post}
      </Button>
    </div>
  );
};
