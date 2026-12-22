import React from 'react';
import { Link } from 'react-router-dom';
import { UserProfile } from '../../types';
import { Avatar } from './Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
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
        compact ? 'py-0.5' : 'px-5 py-4 border-b border-[var(--border)] last:border-b-0'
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
              className="flex items-center gap-1 text-[14px] font-bold text-[var(--foreground)] hover:underline truncate leading-[1.25]"
            >
              <span className="truncate">{user.username}</span>
              {user.verified && <VerifiedBadge size={13} />}
            </Link>
            <p className="text-[13px] text-[var(--muted)] truncate leading-[1.3]">
              {user.displayName}
            </p>
          </div>

          {!isMe && (
            <button
              type="button"
              onClick={() => {
                if (!toggleFollow(user.id)) {
                  pushToast(t.backend.unavailableAction);
                }
              }}
              className={`h-[32px] px-3.5 rounded-[10px] border text-[13.5px] font-semibold transition-colors active:scale-[0.98] cursor-pointer shrink-0 ${
                user.isFollowing
                  ? 'border-[var(--border)] text-[var(--muted)] bg-transparent hover:bg-[var(--surface-hover)]'
                  : 'border-[var(--border-strong)] text-[var(--foreground)] bg-transparent hover:bg-[var(--surface-hover)]'
              }`}
            >
              {user.isFollowing ? t.sidebar.following : t.sidebar.follow}
            </button>
          )}
        </div>

        {showBio && user.bio && (
          <p className="mt-1.5 text-[13px] text-[var(--foreground)]/90 leading-[1.38] line-clamp-2 break-words">
            {user.bio}
          </p>
        )}

        <p className="mt-1.5 text-[12.5px] text-[var(--muted)] tabular-nums">
          {formatFollowers(user.followersCount)}
        </p>
      </div>
    </div>
  );
};
