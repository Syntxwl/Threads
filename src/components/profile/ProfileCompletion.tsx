import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, Check, FileText, PenSquare, UserPlus } from 'lucide-react';
import { UserProfile } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

interface ProfileCompletionProps {
  user: UserProfile;
  userThreadsCount?: number;
}

interface CompletionStep {
  id: string;
  done: boolean;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  description: string;
  ctaLabel: string;
  onAction: () => void;
}

/**
 * Threads-faithful «Закончите заполнение профиля» 3-card block computed strictly
 * from real Supabase profile & posts data (zero fabricated values).
 */
export const ProfileCompletion: React.FC<ProfileCompletionProps> = ({
  user,
  userThreadsCount = 0,
}) => {
  const navigate = useNavigate();
  const setEditProfileOpen = useAppStore((s) => s.setEditProfileOpen);
  const openComposer = useAppStore((s) => s.openComposer);
  const { locale } = useTranslation();

  const isRu = locale === 'ru';
  const hasFollowedEnough = (user.followingCount ?? 0) >= 10;
  const hasCreatedThread = userThreadsCount > 0 || (user.postsCount ?? 0) > 0;
  const hasAvatar = Boolean(user.avatarImage && user.avatarImage.trim().length > 0);
  const hasBio = Boolean(user.bio && user.bio.trim().length > 0);

  const allSteps: CompletionStep[] = [
    {
      id: 'follow',
      done: hasFollowedEnough,
      icon: UserPlus,
      title: isRu ? 'Подпишитесь на 10 профилей' : 'Follow 10 profiles',
      description: isRu
        ? 'Смотрите в ленте ветки, которые вам интересны.'
        : 'Fill your feed with threads that interest you.',
      ctaLabel: isRu ? 'Смотреть профили' : 'See profiles',
      onAction: () => navigate('/search'),
    },
    {
      id: 'thread',
      done: hasCreatedThread,
      icon: PenSquare,
      title: isRu ? 'Создайте ветку' : 'Create thread',
      description: isRu
        ? 'Расскажите, что вас волнует, или поделитесь актуальной публикацией.'
        : 'Say what is on your mind or share a recent highlight.',
      ctaLabel: isRu ? 'Создать' : 'Create',
      onAction: () => openComposer(),
    },
    {
      id: 'avatar',
      done: hasAvatar,
      icon: Camera,
      title: isRu ? 'Добавьте фото профиля' : 'Add profile photo',
      description: isRu
        ? 'С фото людям будет проще вас узнать.'
        : 'Make it easier for people to recognize you.',
      ctaLabel: isRu ? 'Добавить' : 'Add',
      onAction: () => setEditProfileOpen(true),
    },
    {
      id: 'bio',
      done: hasBio,
      icon: FileText,
      title: isRu ? 'Добавьте биографию' : 'Add bio',
      description: isRu
        ? 'Представьтесь и расскажите людям о своих интересах.'
        : 'Introduce yourself and tell people what you are into.',
      ctaLabel: isRu ? 'Добавить' : 'Add',
      onAction: () => setEditProfileOpen(true),
    },
  ];

  const remaining = allSteps.filter((step) => !step.done).length;
  if (remaining === 0) return null;

  // Show 3 cards matching the original Threads desktop 3-column layout, prioritizing incomplete steps
  const visibleSteps = [
    ...allSteps.filter((s) => !s.done),
    ...allSteps.filter((s) => s.done),
  ].slice(0, 3);

  const remainingText = isRu
    ? remaining === 1
      ? 'Остался 1'
      : `Осталось ${remaining}`
    : `${remaining} left`;

  return (
    <section
      className="w-full py-5 border-b border-[var(--border)] overflow-x-clip"
      aria-label={isRu ? 'Закончите заполнение профиля' : 'Finish your profile'}
    >
      <div className="px-4 sm:px-6 flex items-center justify-between gap-2 mb-3.5">
        <h3 className="text-[15px] font-bold text-[var(--foreground)] truncate">
          {isRu ? 'Закончите заполнение профиля' : 'Finish your profile'}
        </h3>
        <span className="text-[13.5px] text-[var(--muted)] tabular-nums whitespace-nowrap shrink-0">
          {remainingText}
        </span>
      </div>

      {/* Horizontal snap strip on narrow mobile, exact 3-column card grid on sm+/desktop */}
      <div
        data-no-tab-swipe="true"
        className="flex gap-2.5 overflow-x-auto no-scrollbar snap-x snap-mandatory px-4 sm:grid sm:grid-cols-3 sm:px-6 sm:overflow-visible"
      >
        {visibleSteps.map((step) => {
          const Icon = step.done ? Check : step.icon;
          return (
            <div
              key={step.id}
              className="snap-start shrink-0 w-[210px] sm:w-auto min-w-0 rounded-[16px] bg-[var(--surface-elevated)] dark:bg-[#181818] border border-[var(--border)]/80 px-3.5 py-5 flex flex-col items-center text-center justify-between min-h-[214px]"
            >
              <div className="flex flex-col items-center">
                <div className="w-[52px] h-[52px] rounded-full bg-black/[0.06] dark:bg-[#242424] flex items-center justify-center text-[var(--foreground)]">
                  <Icon className="w-[21px] h-[21px]" strokeWidth={1.9} />
                </div>

                <p className="mt-3.5 text-[14px] font-bold text-[var(--foreground)] leading-[1.28]">
                  {step.title}
                </p>

                <p className="mt-1.5 text-[12px] text-[var(--muted)] leading-[1.38] line-clamp-3">
                  {step.description}
                </p>
              </div>

              <button
                type="button"
                onClick={step.onAction}
                className={`mt-4 w-full h-[34px] px-3 rounded-[10px] text-[13.5px] font-semibold transition-all active:scale-[0.98] cursor-pointer truncate ${
                  step.done
                    ? 'bg-transparent border border-[var(--border)] text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                    : 'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)]'
                }`}
              >
                {step.done ? (isRu ? 'Готово' : 'Done') : step.ctaLabel}
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
};
