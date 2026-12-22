import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Bookmark,
  ChevronRight,
  Flag,
  Link2,
  Loader2,
  MoreHorizontal,
  Pencil,
  Trash2,
  VolumeX,
} from 'lucide-react';
import { PostItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { getSafeExternalUrl, profileService } from '../../services/profileService';
import { searchService } from '../../services/searchService';
import { formatFullDateTime, formatPostDate, parseSafeTimestamp } from '../../utils/dateFormat';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
import { Dropdown } from '../ui/Dropdown';
import { PostMedia } from './PostMedia';
import { PostActions } from './PostActions';

interface PostCardProps {
  post: PostItem;
  showThreadLine?: boolean;
  disableDetailClick?: boolean;
  isOriginalAuthor?: boolean;
  onReplyClick?: (post: PostItem) => void;
  hideBorder?: boolean;
  compact?: boolean;
  hideReplyToBanner?: boolean;
}

export const PostCard: React.FC<PostCardProps> = ({
  post,
  showThreadLine = false,
  disableDetailClick = false,
  isOriginalAuthor = false,
  onReplyClick,
  hideBorder = false,
  compact = false,
  hideReplyToBanner = false,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(post.content);
  const [savingEdit, setSavingEdit] = useState(false);
  const navigate = useNavigate();

  const users = useAppStore((s) => s.users);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const toggleFollow = useAppStore((s) => s.toggleFollow);
  const toggleSave = useAppStore((s) => s.toggleSave);
  const votePoll = useAppStore((s) => s.votePoll);
  const updatePost = useAppStore((s) => s.updatePost);
  const deletePost = useAppStore((s) => s.deletePost);
  const pushToast = useAppStore((s) => s.pushToast);

  const { t, locale } = useTranslation();

  const author = users.find((u) => u.id === post.authorId);
  if (!author) return null;

  const isMe = Boolean(currentUserId && author.id === currentUserId);

  const handleSaveEdit = async () => {
    const trimmed = editText.trim();
    if (!trimmed || savingEdit) return;
    setSavingEdit(true);
    const ok = await updatePost(post.id, trimmed);
    setSavingEdit(false);
    if (ok) {
      setIsEditing(false);
      pushToast(locale === 'ru' ? 'Публикация обновлена' : 'Post updated');
    }
  };

  const renderContentWithTags = (text: string) => {
    const parts = text.split(/(https?:\/\/[^\s]+|#[a-zA-Z0-9_а-яА-ЯёЁ]+|@[a-zA-Z0-9_.]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('http://') || part.startsWith('https://')) {
        const safeHref = getSafeExternalUrl(part);
        if (!safeHref) return <React.Fragment key={idx}>{part}</React.Fragment>;
        let display = part;
        try {
          const parsed = new URL(safeHref);
          display = parsed.hostname.replace(/^www\./, '') + (parsed.pathname !== '/' ? parsed.pathname : '');
        } catch {
          display = part;
        }
        return (
          <a
            key={idx}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="text-[var(--accent)] hover:underline break-all"
          >
            {display}
          </a>
        );
      }
      if (part.startsWith('#')) {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/search?q=${encodeURIComponent(part)}`);
            }}
            className="text-[var(--accent)] hover:underline cursor-pointer"
          >
            {part}
          </button>
        );
      }
      if (part.startsWith('@')) {
        const handle = part.slice(1);
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/u/${handle}`);
            }}
            className="text-[var(--accent)] hover:underline cursor-pointer"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const totalVotes = post.poll
    ? post.poll.options.reduce((sum, o) => sum + o.votes, 0)
    : 0;

  return (
    <article
      onClick={() => {
        if (!disableDetailClick) navigate(`/post/${post.id}`);
      }}
      className={`${compact ? 'px-4 sm:px-6 py-2.5' : 'px-4 sm:px-6 py-3.5 sm:py-4'} ${
        hideBorder ? '' : 'border-b border-[var(--border)]'
      } transition-colors ${
        disableDetailClick ? '' : 'hover:bg-[var(--surface-hover)]/35 active:bg-[var(--surface-hover)]/45 cursor-pointer'
      }`}
    >
      <div className="flex gap-3">
        <div className="flex flex-col items-center shrink-0">
          <Link
            to={isMe ? '/profile' : `/u/${author.username}`}
            onClick={(e) => e.stopPropagation()}
            className="mt-0.5"
          >
            <Avatar
              user={author}
              size={compact ? 'sm' : 'md'}
              showFollowBadge={!isMe && !author.isFollowing}
              onFollowBadgeClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!toggleFollow(author.id)) {
                  pushToast(t.backend.unavailableAction);
                }
              }}
            />
          </Link>
          {showThreadLine && (
            <div className="w-[2px] flex-1 bg-[var(--border-strong)] rounded-full mt-2 min-h-[20px]" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <Link
                to={isMe ? '/profile' : `/u/${author.username}`}
                onClick={(e) => e.stopPropagation()}
                className="text-[15px] font-semibold text-[var(--foreground)] hover:underline truncate"
              >
                {author.username}
              </Link>
              {author.verified && <VerifiedBadge size={14} />}

              {post.topic && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/search?q=${encodeURIComponent(post.topic!)}`);
                  }}
                  className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                  <span className="truncate">{post.topic}</span>
                </button>
              )}

              {(() => {
                const parsedDate = parseSafeTimestamp(post.createdAt || post.timestampMs);
                const displayDate = formatPostDate(post.createdAt || post.timestampMs, locale);
                if (!displayDate) return null;
                return (
                  <time
                    dateTime={parsedDate ? parsedDate.toISOString() : undefined}
                    title={formatFullDateTime(post.createdAt || post.timestampMs, locale) || undefined}
                    className="text-[14px] text-[var(--muted)] whitespace-nowrap tabular-nums"
                  >
                    {displayDate}
                  </time>
                );
              })()}

              {isOriginalAuthor && (
                <span className="text-[12.5px] font-medium text-[var(--muted)] whitespace-nowrap">
                  · {locale === 'ru' ? 'Автор' : 'Author'}
                </span>
              )}
            </div>

            <div className="relative shrink-0" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                aria-label="More options"
                onClick={() => setMenuOpen((v) => !v)}
                className="w-8 h-8 -mr-1.5 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="w-[18px] h-[18px]" />
              </button>

              <Dropdown
                open={menuOpen}
                onClose={() => setMenuOpen(false)}
                options={[
                  {
                    id: 'save',
                    label: post.isSaved ? t.post.unsave : t.post.save,
                    icon: (
                      <Bookmark
                        className="w-4 h-4"
                        fill={post.isSaved ? 'currentColor' : 'none'}
                      />
                    ),
                    onClick: () => {
                      if (!toggleSave(post.id)) {
                        pushToast(t.backend.unavailableAction);
                      }
                    },
                  },
                  {
                    id: 'copy',
                    label: t.post.copyLink,
                    icon: <Link2 className="w-4 h-4" />,
                    onClick: () => {
                      navigator.clipboard
                        ?.writeText(`${window.location.origin}/post/${post.id}`)
                        .catch(() => {});
                      pushToast(t.post.linkCopied);
                    },
                  },
                  ...(isMe
                    ? [
                        {
                          id: 'edit',
                          label: locale === 'ru' ? 'Редактировать' : 'Edit',
                          icon: <Pencil className="w-4 h-4" />,
                          dividerAbove: true,
                          onClick: () => {
                            setEditText(post.content);
                            setIsEditing(true);
                          },
                        },
                        {
                          id: 'delete',
                          label: locale === 'ru' ? 'Удалить' : 'Delete',
                          icon: <Trash2 className="w-4 h-4" />,
                          danger: true,
                          onClick: () => {
                            void deletePost(post.id).then((ok) => {
                              if (ok) {
                                pushToast(locale === 'ru' ? 'Публикация удалена' : 'Post deleted');
                              }
                            });
                          },
                        },
                      ]
                    : [
                        {
                          id: 'mute',
                          label: t.post.muteUser,
                          icon: <VolumeX className="w-4 h-4" />,
                          dividerAbove: true,
                          onClick: () => {
                            if (!isBackendConnected || !currentUserId) {
                              pushToast(t.backend.unavailableAction);
                              return;
                            }
                            void profileService
                              .setModerationRelation(currentUserId, author.id, 'hidden', true)
                              .then((res) => {
                                pushToast(
                                  res.ok
                                    ? locale === 'ru'
                                      ? `Профиль @${author.username} скрыт`
                                      : `Muted @${author.username}`
                                    : res.message || t.backend.unavailableAction
                                );
                              });
                          },
                        },
                        {
                          id: 'report',
                          label: t.post.report,
                          icon: <Flag className="w-4 h-4" />,
                          danger: true,
                          onClick: () => {
                            if (!isBackendConnected || !currentUserId) {
                              pushToast(t.backend.unavailableAction);
                              return;
                            }
                            void searchService
                              .submitReport({
                                reporterId: currentUserId,
                                targetType: 'post',
                                targetId: post.id,
                                reason: 'reported_from_post_menu',
                              })
                              .then((res) => {
                                pushToast(
                                  res.ok
                                    ? locale === 'ru'
                                      ? 'Жалоба отправлена'
                                      : 'Report submitted'
                                    : res.message || t.backend.unavailableAction
                                );
                              });
                          },
                        },
                      ]),
                ]}
              />
            </div>
          </div>

          {post.replyToUsername && !hideReplyToBanner && (
            <p className="text-[13px] text-[var(--muted)] mt-0.5">
              {t.post.replyingTo}{' '}
              <span className="text-[var(--accent)]">@{post.replyToUsername}</span>
            </p>
          )}

          {isEditing ? (
            <div onClick={(e) => e.stopPropagation()} className="mt-2 space-y-2">
              <textarea
                rows={3}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                disabled={savingEdit}
                className="w-full p-2.5 rounded-[10px] bg-[var(--background)] border border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] focus:outline-none resize-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={savingEdit}
                  onClick={() => setIsEditing(false)}
                  className="h-[32px] px-3 rounded-full text-[13px] text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  disabled={savingEdit || !editText.trim()}
                  onClick={() => void handleSaveEdit()}
                  className="h-[32px] px-4 rounded-full bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] text-[13px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{t.common.save}</span>
                </button>
              </div>
            </div>
          ) : post.content.trim().length > 0 ? (
            <p className="mt-0.5 text-[15px] leading-[1.46] text-[var(--foreground)] whitespace-pre-line break-words">
              {renderContentWithTags(post.content)}
              {post.editedAt && (
                <span className="ml-1.5 text-[11.5px] text-[var(--muted)]">
                  ({locale === 'ru' ? 'изм.' : 'edited'})
                </span>
              )}
            </p>
          ) : null}

          {post.media && post.media.length > 0 && (
            <div onClick={(e) => e.stopPropagation()}>
              <PostMedia media={post.media} />
            </div>
          )}

          {post.poll && (
            <div onClick={(e) => e.stopPropagation()} className="mt-3 space-y-2">
              {post.poll.options.map((opt) => {
                const hasVoted = Boolean(post.poll?.votedOptionId);
                const isSelected = post.poll?.votedOptionId === opt.id;
                const pct =
                  totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      if (!votePoll(post.id, opt.id)) {
                        pushToast(t.backend.unavailableAction);
                      }
                    }}
                    className={`relative w-full h-[40px] px-3.5 rounded-[10px] border text-left overflow-hidden flex items-center justify-between text-[14px] transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-[var(--foreground)] font-semibold'
                        : 'border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {hasVoted && (
                      <span
                        className="absolute inset-y-0 left-0 bg-[var(--surface-active)] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    )}
                    <span className="relative z-10 truncate text-[var(--foreground)]">
                      {opt.text}
                    </span>
                    {hasVoted && (
                      <span className="relative z-10 text-[13px] text-[var(--muted)] tabular-nums ml-2">
                        {pct}%
                      </span>
                    )}
                  </button>
                );
              })}
              <p className="text-[12px] text-[var(--muted)] tabular-nums">
                {totalVotes} {t.post.votes} · {post.poll.endsIn}
              </p>
            </div>
          )}

          <PostActions
            post={post}
            onReplyClick={onReplyClick ? () => onReplyClick(post) : undefined}
          />
        </div>
      </div>
    </article>
  );
};
