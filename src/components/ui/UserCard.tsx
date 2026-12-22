import React from 'react';
import { Link } from 'react-router-dom';
import { UserProfile } from '../../types';
import { Avatar } from './Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
import { Button } from '../buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

interface UserCardProps {
  user: UserProfile;
  compact?: boolean;
  showBio?: boolean;
}

export const UserCard: React.FC<UserCardProps> = ({
  user,
  compact = false,
  showBio = true,
}) => {
  const currentUserId = useAppStore((s) => s.currentUserId);
  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, formatFollowers } = useTranslation();

  const isMe = Boolean(currentUserId && user.id === currentUserId);

  return (
    <div
      className={`flex items-start gap-3 ${
        compact ? 'py-2.5' : 'px-5 py-4 border-b border-[var(--border)] last:border-b-0'
      }`}
    >
      <Link to={isMe ? '/profile' : `/u/${user.username}`} className="shrink-0 mt-0.5">
        <Avatar user={user} size="md" />
      </Link>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link
              to={isMe ? '/profile' : `/u/${user.username}`}
              className="flex items-center gap-1 text-[14px] font-semibold text-[var(--foreground)] hover:underline truncate"
            >
              <span className="truncate">{user.username}</span>
              {user.verified && <VerifiedBadge size={14} />}
            </Link>
            <p className="text-[13px] text-[var(--muted)] truncate">{user.displayName}</p>
          </div>

          {!isMe && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                if (!toggleFollow(user.id)) {
                  pushToast(t.backend.unavailableAction);
                }
              }}
              className={
                user.isFollowing
                  ? 'text-[var(--muted)] border-[var(--border)]'
                  : 'text-[var(--foreground)] border-[var(--border-strong)]'
              }
            >
              {user.isFollowing ? t.sidebar.following : t.sidebar.follow}
            </Button>
          )}
        </div>

        {showBio && user.bio && (
          <p className="mt-1.5 text-[13px] text-[var(--foreground-secondary)] leading-[1.4] line-clamp-2">
            {user.bio}
          </p>
        )}

        <p className="mt-1.5 text-[12px] text-[var(--muted)] tabular-nums">
          {formatFollowers(user.followersCount)}
        </p>
      </div>
    </div>
  );
};
