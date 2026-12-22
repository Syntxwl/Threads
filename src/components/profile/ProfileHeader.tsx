import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  Instagram,
  Link as LinkIcon,
  Plus,
  Share,
  X,
} from 'lucide-react';
import { UserProfile } from '../../types';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { messagingService } from '../../services/messagingService';
import { getSafeExternalUrl } from '../../services/profileService';

interface ProfileHeaderProps {
  user: UserProfile;
  isOwnProfile: boolean;
}

function formatDisplayLink(rawLink: string): string {
  try {
    const url = new URL(rawLink.startsWith('http') ? rawLink : `https://${rawLink}`);
    return url.hostname.replace(/^www\./, '') + (url.pathname !== '/' ? url.pathname : '');
  } catch {
    return rawLink;
  }
}

export const ProfileHeader: React.FC<ProfileHeaderProps> = ({ user, isOwnProfile }) => {
  const [avatarZoomOpen, setAvatarZoomOpen] = useState(false);
  const navigate = useNavigate();

  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const setEditProfileOpen = useAppStore((s) => s.setEditProfileOpen);
  const setAccountSwitcherOpen = useAppStore((s) => s.setAccountSwitcherOpen);
  const setCreateFeedOpen = useAppStore((s) => s.setCreateFeedOpen);
  const showInstagramBadge = useAppStore((s) => s.settings.showInstagramBadge);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, formatFollowers } = useTranslation();

  useEffect(() => {
    if (!avatarZoomOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAvatarZoomOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [avatarZoomOpen]);

  const handleShareProfile = async () => {
    const shareUrl = `${window.location.origin}/u/${user.username}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: user.displayName, url: shareUrl });
        return;
      } catch {
        // User dismissed native share sheet
      }
    }
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    pushToast(t.post.linkCopied);
  };

  return (
    <div className="w-full px-4 sm:px-6 pt-2 md:pt-6 pb-4">
      {/* Top Row: Display Name + Switch Chevron + Username | Circular Avatar */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 flex-1 pt-0.5">
          {isOwnProfile ? (
            <button
              type="button"
              onClick={() => setAccountSwitcherOpen(true)}
              aria-haspopup="dialog"
              className="group max-w-full text-left active:opacity-70 transition-opacity cursor-pointer block"
            >
              <div className="inline-flex items-center gap-1.5 max-w-full">
                <h1 className="text-[26px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[var(--foreground)] truncate leading-[1.15]">
                  {user.displayName}
                </h1>
                {user.verified && <VerifiedBadge size={18} />}
                <ChevronDown
                  className="w-[18px] h-[18px] text-[var(--foreground)]/80 shrink-0 transition-transform duration-150 group-hover:translate-y-0.5"
                  strokeWidth={2.2}
                />
              </div>
              <p className="text-[15px] text-[var(--foreground-secondary)] mt-0.5 truncate">
                @{user.username}
              </p>
            </button>
          ) : (
            <div>
              <div className="inline-flex items-center gap-1.5 max-w-full">
                <h1 className="text-[26px] sm:text-[24px] font-extrabold tracking-[-0.025em] text-[var(--foreground)] truncate leading-[1.15]">
                  {user.displayName}
                </h1>
                {user.verified && <VerifiedBadge size={18} />}
              </div>
              <p className="text-[15px] text-[var(--foreground-secondary)] mt-0.5 truncate">
                @{user.username}
              </p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAvatarZoomOpen(true)}
          aria-label={user.displayName}
          className="rounded-full focus:outline-none hover:opacity-90 active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <Avatar
            user={user}
            size="xl"
            className="w-[74px] h-[74px] sm:w-[84px] sm:h-[84px] [&_div]:!w-full [&_div]:!h-full"
          />
        </button>
      </div>

      {/* Bio (real data only) */}
      {user.bio && (
        <p className="mt-3 text-[15px] leading-[1.45] text-[var(--foreground)] whitespace-pre-line break-words">
          {user.bio}
        </p>
      )}

      {/* Linked external URL (real data only, restricted to http/https) */}
      {(() => {
        const safeHref = getSafeExternalUrl(user.link);
        if (!safeHref || !user.link) return null;
        return (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1.5 text-[14.5px] font-semibold text-[var(--foreground)] hover:underline max-w-full"
          >
            <LinkIcon className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
            <span className="truncate">{formatDisplayLink(safeHref)}</span>
          </a>
        );
      })()}

      {/* Topic / Feed Chips row matching IMAGE 2 */}
      {(user.topics.length > 0 || isOwnProfile) && (
        <div className="mt-3 flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full">
          {user.topics.map((topic) => (
            <button
              key={topic}
              type="button"
              onClick={() => navigate(`/search?q=${encodeURIComponent(topic)}`)}
              className="h-[30px] px-3 rounded-full border border-[var(--border-strong)] bg-transparent text-[13px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0"
            >
              {topic}
            </button>
          ))}

          {isOwnProfile && user.topics.length > 0 && (
            <button
              type="button"
              onClick={() => setCreateFeedOpen(true)}
              aria-label={t.columns.createNewFeed}
              className="w-[30px] h-[30px] rounded-full border border-[var(--border-strong)] bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" strokeWidth={2} />
            </button>
          )}
        </div>
      )}

      {/* Followers Row (real count only, zero fabricated mini-avatars) */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <p className="text-[14.5px] text-[var(--muted)] tabular-nums">
          {formatFollowers(user.followersCount)}
        </p>

        {showInstagramBadge && (
          <button
            type="button"
            onClick={() => pushToast(t.backend.unavailableAction)}
            aria-label="Instagram"
            title="Instagram"
            className="hidden md:flex w-8 h-8 rounded-full items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
          >
            <Instagram className="w-[18px] h-[18px]" strokeWidth={1.8} />
          </button>
        )}
      </div>

      {/* Action Buttons Row — exact iOS 3-control geometry (Edit | Insights | Share) */}
      <div className="mt-4 flex items-center gap-2 w-full">
        {isOwnProfile ? (
          <>
            <button
              type="button"
              onClick={() => setEditProfileOpen(true)}
              className="flex-1 min-w-0 h-[36px] px-2.5 rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[13.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all cursor-pointer truncate"
            >
              {t.profile.editProfile}
            </button>
            <button
              type="button"
              onClick={() => navigate('/insights')}
              className="flex-1 min-w-0 h-[36px] px-2.5 rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[13.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all cursor-pointer truncate"
            >
              {t.profile.viewInsights}
            </button>
            <button
              type="button"
              onClick={handleShareProfile}
              aria-label={t.post.share}
              className="w-[36px] h-[36px] rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Share className="w-[16px] h-[16px]" strokeWidth={1.9} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                if (!toggleFollow(user.id)) {
                  pushToast(t.backend.unavailableAction);
                }
              }}
              className={`flex-1 min-w-0 h-[36px] px-3 rounded-[10px] text-[13.5px] font-semibold active:scale-[0.98] transition-all cursor-pointer truncate ${
                user.isFollowing
                  ? 'bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                  : 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)]'
              }`}
            >
              {user.isFollowing ? t.sidebar.following : t.sidebar.follow}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!useAppStore.getState().isBackendConnected) {
                  pushToast(t.backend.unavailableAction);
                  return;
                }
                void messagingService.getOrCreateDirect(user.id).then((res) => {
                  if (res.ok && res.data) {
                    navigate(`/messages?chat=${encodeURIComponent(res.data)}`);
                  } else {
                    pushToast(res.message || t.backend.unavailableAction);
                  }
                });
              }}
              className="flex-1 min-w-0 h-[36px] px-3 rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[13.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-[0.98] transition-all cursor-pointer truncate"
            >
              {t.profile.message}
            </button>
            <button
              type="button"
              onClick={handleShareProfile}
              aria-label={t.post.share}
              className="w-[36px] h-[36px] rounded-[10px] bg-[var(--surface-elevated)] dark:bg-[#1e1e20] border border-[var(--border)] dark:border-white/[0.08] text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-95 transition-all flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Share className="w-[16px] h-[16px]" strokeWidth={1.9} />
            </button>
          </>
        )}
      </div>

      {/* Avatar Zoom Overlay */}
      <AnimatePresence>
        {avatarZoomOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setAvatarZoomOpen(false)}
            className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-6"
          >
            <button
              type="button"
              onClick={() => setAvatarZoomOpen(false)}
              aria-label={t.common.close}
              className="absolute top-[calc(env(safe-area-inset-top,0px)+16px)] left-4 w-10 h-10 rounded-full bg-white/10 text-white hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <motion.div
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="w-[220px] h-[220px] sm:w-[260px] sm:h-[260px] rounded-full overflow-hidden border border-white/15 bg-[var(--surface)] flex items-center justify-center"
            >
              {user.avatarImage ? (
                <img
                  src={user.avatarImage}
                  alt={user.displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-[64px] font-extrabold text-[var(--foreground)]">
                  {user.avatarInitials || user.displayName.slice(0, 2).toUpperCase()}
                </span>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
