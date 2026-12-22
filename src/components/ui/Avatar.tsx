import React from 'react';
import { User } from 'lucide-react';
import { UserProfile } from '../../types';

interface AvatarProps {
  user?: Pick<
    UserProfile,
    'displayName' | 'username' | 'avatarBg' | 'avatarAccent' | 'avatarInitials' | 'avatarImage'
  > | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showFollowBadge?: boolean;
  onFollowBadgeClick?: (e: React.MouseEvent) => void;
  className?: string;
}

const sizeClasses: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-5 h-5 text-[9px]',
  sm: 'w-8 h-8 text-[11px]',
  md: 'w-9 h-9 text-[12px]',
  lg: 'w-11 h-11 text-[14px]',
  xl: 'w-[84px] h-[84px] text-[24px]',
};

const iconSizes: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-3 h-3',
  sm: 'w-4 h-4',
  md: 'w-4 h-4',
  lg: 'w-5 h-5',
  xl: 'w-9 h-9',
};

export const Avatar: React.FC<AvatarProps> = ({
  user,
  size = 'md',
  showFollowBadge = false,
  onFollowBadgeClick,
  className = '',
}) => {
  return (
    <div className={`relative inline-flex shrink-0 ${className}`}>
      <div
        className={`${sizeClasses[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold select-none bg-[var(--surface-hover)] text-[var(--muted)] ring-1 ring-inset ring-[var(--border)]`}
        style={
          user?.avatarBg && user?.avatarAccent
            ? { backgroundColor: user.avatarBg, color: user.avatarAccent }
            : undefined
        }
        aria-label={user?.displayName ?? user?.username ?? 'Avatar'}
      >
        {user?.avatarImage ? (
          <img
            src={user.avatarImage}
            alt={user.displayName}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        ) : user?.avatarInitials ? (
          <span className="leading-none">{user.avatarInitials}</span>
        ) : (
          <User className={iconSizes[size]} strokeWidth={1.75} />
        )}
      </div>

      {showFollowBadge && (
        <button
          type="button"
          onClick={onFollowBadgeClick}
          aria-label="Follow user"
          className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] border-2 border-[var(--surface)] flex items-center justify-center text-[11px] font-bold leading-none hover:scale-105 transition-transform cursor-pointer"
        >
          +
        </button>
      )}
    </div>
  );
};
