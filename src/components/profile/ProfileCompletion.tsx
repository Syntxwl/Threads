import React from 'react';
import { Camera, Check, FileText, Link2, UserRound } from 'lucide-react';
import { UserProfile } from '../../types';
import { getProfileCompletion } from '../../services/profileService';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

interface ProfileCompletionProps {
  user: UserProfile;
  userThreadsCount?: number;
}

/**
 * «Заполните профиль» indicator computed strictly from real profile fields:
 * Имя (displayName), Аватар (avatarImage), Биография (bio), Ссылка (valid http/https link).
 * Clicking any incomplete item opens EditProfileModal so the user can fill it immediately.
 */
export const ProfileCompletion: React.FC<ProfileCompletionProps> = ({ user }) => {
  const setEditProfileOpen = useAppStore((s) => s.setEditProfileOpen);
  const { locale } = useTranslation();

  const status = getProfileCompletion(user);
  if (status.isComplete) return null;

  const isRu = locale === 'ru';
  const remaining = status.totalCount - status.completedCount;
  const percent = Math.round((status.completedCount / status.totalCount) * 100);

  const items = [
    {
      id: 'displayName',
      done: status.hasDisplayName,
      icon: UserRound,
      label: isRu ? 'Имя' : 'Display name',
      hint: isRu ? 'Добавьте отображаемое имя' : 'Add your display name',
    },
    {
      id: 'avatar',
      done: status.hasAvatar,
      icon: Camera,
      label: isRu ? 'Аватар' : 'Avatar',
      hint: isRu ? 'Загрузите фото профиля' : 'Upload a profile photo',
    },
    {
      id: 'bio',
      done: status.hasBio,
      icon: FileText,
      label: isRu ? 'Биография' : 'Bio',
      hint: isRu ? 'Расскажите о себе' : 'Write a short bio',
    },
    {
      id: 'link',
      done: status.hasLink,
      icon: Link2,
      label: isRu ? 'Ссылка' : 'Link',
      hint: isRu ? 'Укажите сайт или соцсеть' : 'Add a website link',
    },
  ];

  const remainingLabel = isRu
    ? `${status.completedCount} из ${status.totalCount} · ${
        remaining === 1 ? 'остался 1 пункт' : `осталось ${remaining}`
      }`
    : `${status.completedCount} of ${status.totalCount} · ${remaining} left`;

  return (
    <section
      className="w-full py-4 border-b border-[var(--border)] overflow-x-clip"
      aria-label={isRu ? 'Заполните профиль' : 'Complete your profile'}
    >
      <div className="px-4 sm:px-6 flex items-center justify-between gap-2 mb-2.5">
        <h3 className="text-[15px] font-bold text-[var(--foreground)] truncate">
          {isRu ? 'Заполните профиль' : 'Complete your profile'}
        </h3>
        <span className="text-[12.5px] text-[var(--muted)] tabular-nums whitespace-nowrap shrink-0">
          {remainingLabel}
        </span>
      </div>

      {/* Real progress bar */}
      <div className="px-4 sm:px-6 mb-3.5">
        <div className="h-[3px] w-full rounded-full bg-[var(--surface-hover)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--foreground)] transition-all duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {/* Responsive 2x2 grid on mobile, 4-column row on sm+ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 px-4 sm:px-6">
        {items.map((item) => {
          const Icon = item.done ? Check : item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setEditProfileOpen(true)}
              className={`group text-left p-3 rounded-[14px] border transition-colors cursor-pointer flex flex-col gap-2 min-w-0 ${
                item.done
                  ? 'bg-[var(--surface)]/60 border-[var(--border)] opacity-80 hover:opacity-100'
                  : 'bg-[var(--surface)] border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                    item.done
                      ? 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)]'
                      : 'bg-[var(--background)] border border-[var(--border-strong)] text-[var(--foreground)]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" strokeWidth={2} />
                </span>
                <span
                  className={`text-[11px] font-medium truncate ${
                    item.done ? 'text-[var(--foreground)]' : 'text-[var(--muted)]'
                  }`}
                >
                  {item.done
                    ? isRu
                      ? 'готово'
                      : 'done'
                    : isRu
                    ? 'не заполнено'
                    : 'missing'}
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-[13.5px] font-semibold text-[var(--foreground)] truncate">
                  {item.label}
                </p>
                <p className="text-[11.5px] text-[var(--muted)] leading-snug line-clamp-2 mt-0.5">
                  {item.hint}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};
