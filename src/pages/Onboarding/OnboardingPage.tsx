import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { ThreadsWordmark } from '../../components/icons/ThreadsWordmark';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/buttons/Button';
import {
  getSafeExternalUrl,
  normalizeUsername,
  profileService,
} from '../../services/profileService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';

type UsernameStatus = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._]{1,28}[a-z0-9]$/;
const MAX_BIO_LENGTH = 500;
const MAX_DISPLAY_NAME_LENGTH = 80;

export const OnboardingPage: React.FC = () => {
  const navigate = useNavigate();
  const currentUserId = useAppStore((s) => s.currentUserId);
  const users = useAppStore((s) => s.users);
  const upsertUsers = useAppStore((s) => s.upsertUsers);
  const pushToast = useAppStore((s) => s.pushToast);

  const currentUser = useMemo(
    () => (currentUserId ? users.find((u) => u.id === currentUserId) ?? null : null),
    [currentUserId, users]
  );

  const [username, setUsername] = useState(currentUser?.username ?? '');
  const [displayName, setDisplayName] = useState(
    currentUser?.displayName &&
      currentUser.displayName.toLowerCase() !== currentUser.username.toLowerCase()
      ? currentUser.displayName
      : ''
  );
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(currentUser?.link ?? '');

  const [usernameStatus, setUsernameStatus] = useState<UsernameStatus>('idle');
  const [submitting, setSubmitting] = useState(false);
  const [skipping, setSkipping] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const initializedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (!currentUser || initializedForUserRef.current === currentUser.id) return;
    initializedForUserRef.current = currentUser.id;
    setUsername(currentUser.username || '');
    setDisplayName(
      currentUser.displayName &&
        currentUser.displayName.toLowerCase() !== currentUser.username.toLowerCase()
        ? currentUser.displayName
        : ''
    );
    setBio(currentUser.bio || '');
    setWebsiteUrl(currentUser.link || '');
  }, [currentUser]);

  const normalized = normalizeUsername(username);
  const isUnchangedCurrentUsername = Boolean(
    currentUser?.username &&
      normalized.length >= 3 &&
      normalized === normalizeUsername(currentUser.username)
  );

  useEffect(() => {
    if (!normalized) {
      setUsernameStatus('idle');
      return;
    }
    if (!USERNAME_PATTERN.test(normalized)) {
      setUsernameStatus('invalid');
      return;
    }
    if (isUnchangedCurrentUsername) {
      setUsernameStatus('available');
      return;
    }
    if (!isSupabaseConfigured()) {
      setUsernameStatus('available');
      return;
    }

    let cancelled = false;
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      const res = await profileService.checkUsernameAvailable(normalized);
      if (cancelled) return;
      if (!res.ok) {
        setUsernameStatus('idle');
        return;
      }
      setUsernameStatus(res.data ? 'available' : 'taken');
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [normalized, isUnchangedCurrentUsername]);

  // Never show onboarding again once completed
  if (currentUser?.onboardingCompleted === true) {
    return <Navigate to="/" replace />;
  }

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser) return;
    if (!isSupabaseConfigured()) {
      setError('Подключение к Supabase не настроено.');
      return;
    }
    setError(null);
    setAvatarBusy(true);
    const res = await profileService.uploadAndSetAvatar(
      currentUser.id,
      file,
      currentUser.avatarPath ?? null
    );
    setAvatarBusy(false);
    if (!res.ok || !res.data) {
      setError(res.message || 'Не удалось загрузить аватар.');
      return;
    }
    upsertUsers([res.data]);
    pushToast('Аватар обновлён');
  };

  const handleAvatarRemove = async () => {
    if (!currentUser || !currentUser.avatarImage) return;
    if (!isSupabaseConfigured()) return;
    setError(null);
    setAvatarBusy(true);
    const res = await profileService.removeAvatar(
      currentUser.id,
      currentUser.avatarPath ?? null
    );
    setAvatarBusy(false);
    if (!res.ok || !res.data) {
      setError(res.message || 'Не удалось удалить аватар.');
      return;
    }
    upsertUsers([res.data]);
    pushToast('Аватар удалён');
  };

  const validateUsernameBeforeSubmit = (): boolean => {
    if (!USERNAME_PATTERN.test(normalized)) {
      setError(
        'Имя пользователя должно содержать 3–30 символов (a-z, 0-9, ., _) и начинаться/заканчиваться буквой или цифрой.'
      );
      return false;
    }
    if (usernameStatus === 'taken') {
      setError('Это имя пользователя уже занято. Выберите другое.');
      return false;
    }
    if (usernameStatus === 'checking') {
      setError('Дождитесь завершения проверки имени пользователя.');
      return false;
    }
    return true;
  };

  const submitOnboarding = async (skipOptional: boolean) => {
    setError(null);
    if (!validateUsernameBeforeSubmit()) return;

    if (!isSupabaseConfigured()) {
      setError('Подключение к Supabase не настроено. Задайте VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.');
      return;
    }

    const trimmedUrl = skipOptional ? '' : websiteUrl.trim();
    if (trimmedUrl && !getSafeExternalUrl(trimmedUrl)) {
      setError('Ссылка должна начинаться с http:// или https:// и быть корректным адресом.');
      return;
    }

    if (skipOptional) setSkipping(true);
    else setSubmitting(true);

    const res = await profileService.completeOnboarding({
      username: normalized,
      displayName: skipOptional ? '' : displayName.trim().slice(0, MAX_DISPLAY_NAME_LENGTH),
      bio: skipOptional ? '' : bio.trim().slice(0, MAX_BIO_LENGTH),
      websiteUrl: trimmedUrl || undefined,
    });

    setSubmitting(false);
    setSkipping(false);

    if (!res.ok || !res.data) {
      if (res.code === 'conflict') {
        setUsernameStatus('taken');
        setError('Это имя пользователя уже занято. Выберите другое.');
        return;
      }
      setError(res.message || 'Не удалось сохранить профиль. Попробуйте ещё раз.');
      return;
    }

    upsertUsers([
      {
        ...res.data,
        onboardingCompleted: true,
      },
    ]);
    pushToast('Профиль настроен');
    navigate('/', { replace: true });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitOnboarding(false);
  };

  const isBusy = submitting || skipping || avatarBusy;
  const canSubmit =
    !isBusy &&
    USERNAME_PATTERN.test(normalized) &&
    usernameStatus !== 'taken' &&
    usernameStatus !== 'checking';

  return (
    <div className="min-h-dvh bg-[var(--background)] text-[var(--foreground)] flex flex-col items-center justify-center px-4 py-8 sm:py-12">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-[460px]"
      >
        {/* Header */}
        <div className="flex flex-col items-center text-center mb-7">
          <div className="mb-4 text-[var(--foreground)]">
            <ThreadsWordmark height={34} iconOnly />
          </div>
          <h1 className="text-[24px] sm:text-[26px] font-bold tracking-tight text-[var(--foreground)]">
            Настройте свой профиль
          </h1>
          <p className="mt-2 text-[14.5px] leading-relaxed text-[var(--muted)] max-w-[380px]">
            Расскажите немного о себе, чтобы другие пользователи могли вас узнать
          </p>
        </div>

        {/* Form card */}
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[var(--surface)] border border-[var(--border)] p-5 sm:p-6 space-y-5"
        >
          {/* Avatar upload */}
          <div className="flex items-center gap-4 pb-4 border-b border-[var(--border)]">
            <div className="relative">
              <Avatar user={currentUser} size="xl" />
              {avatarBusy && (
                <div className="absolute inset-0 rounded-full bg-black/55 flex items-center justify-center">
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-semibold text-[var(--foreground)]">
                Аватар
              </p>
              <p className="text-[12.5px] text-[var(--muted)] mt-0.5">
                Необязательно · JPG, PNG, WebP до 5 МБ
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-2.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={handleAvatarChange}
                  className="sr-only"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={avatarBusy || !isSupabaseConfigured()}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{currentUser?.avatarImage ? 'Заменить' : 'Загрузить'}</span>
                </Button>
                {currentUser?.avatarImage && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={avatarBusy}
                    onClick={handleAvatarRemove}
                    className="text-[var(--danger)] hover:text-[var(--danger)]"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Удалить</span>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Mandatory unique username */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="onboarding-username"
                className="text-[13.5px] font-semibold text-[var(--foreground)]"
              >
                Имя пользователя <span className="text-[var(--danger)]">*</span>
              </label>
              {usernameStatus === 'checking' && (
                <span className="inline-flex items-center gap-1 text-[12px] text-[var(--muted)]">
                  <Loader2 className="w-3 h-3 animate-spin" /> Проверка…
                </span>
              )}
              {usernameStatus === 'available' && (
                <span className="inline-flex items-center gap-1 text-[12px] text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Свободно
                </span>
              )}
              {usernameStatus === 'taken' && (
                <span className="inline-flex items-center gap-1 text-[12px] text-[var(--danger)]">
                  <AlertCircle className="w-3.5 h-3.5" /> Занято
                </span>
              )}
              {usernameStatus === 'invalid' && (
                <span className="inline-flex items-center gap-1 text-[12px] text-[var(--danger)]">
                  <AlertCircle className="w-3.5 h-3.5" /> Некорректно
                </span>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[14.5px] text-[var(--muted)] select-none">
                @
              </span>
              <input
                id="onboarding-username"
                type="text"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value.replace(/\s+/g, ''));
                  setError(null);
                }}
                placeholder="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={31}
                required
                className="w-full h-[46px] pl-8 pr-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border-strong)] text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--foreground)] transition-colors"
              />
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--muted)]">
              3–30 символов: латиница, цифры, точка или подчёркивание. Будет сохранено как{' '}
              <span className="text-[var(--foreground)] font-medium">
                @{normalized || 'username'}
              </span>
            </p>
          </div>

          {/* Optional display name */}
          <div>
            <label
              htmlFor="onboarding-display-name"
              className="block text-[13.5px] font-semibold text-[var(--foreground)] mb-1.5"
            >
              Отображаемое имя{' '}
              <span className="text-[12px] font-normal text-[var(--muted)]">
                (необязательно)
              </span>
            </label>
            <input
              id="onboarding-display-name"
              type="text"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setError(null);
              }}
              placeholder="Как вас называть"
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              className="w-full h-[46px] px-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--foreground)] transition-colors"
            />
          </div>

          {/* Optional bio */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label
                htmlFor="onboarding-bio"
                className="text-[13.5px] font-semibold text-[var(--foreground)]"
              >
                Биография{' '}
                <span className="text-[12px] font-normal text-[var(--muted)]">
                  (необязательно)
                </span>
              </label>
              <span className="text-[11.5px] text-[var(--muted)] tabular-nums">
                {bio.length}/{MAX_BIO_LENGTH}
              </span>
            </div>
            <textarea
              id="onboarding-bio"
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setError(null);
              }}
              placeholder="Коротко о себе, интересах или проектах"
              rows={3}
              maxLength={MAX_BIO_LENGTH}
              className="w-full px-3.5 py-3 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--foreground)] transition-colors resize-none"
            />
          </div>

          {/* Optional website URL */}
          <div>
            <label
              htmlFor="onboarding-website"
              className="block text-[13.5px] font-semibold text-[var(--foreground)] mb-1.5"
            >
              Ссылка{' '}
              <span className="text-[12px] font-normal text-[var(--muted)]">
                (необязательно)
              </span>
            </label>
            <input
              id="onboarding-website"
              type="url"
              value={websiteUrl}
              onChange={(e) => {
                setWebsiteUrl(e.target.value);
                setError(null);
              }}
              placeholder="https://example.com"
              autoComplete="url"
              className="w-full h-[46px] px-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--foreground)] transition-colors"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 p-3 rounded-[12px] bg-red-500/10 border border-red-500/25 text-[13px] text-[var(--danger)] leading-snug"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Actions */}
          <div className="pt-1 flex flex-col gap-2.5">
            <Button
              type="submit"
              variant="primary"
              fullWidth
              disabled={!canSubmit}
              className="h-[46px] rounded-[12px] text-[15px]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Сохранение…</span>
                </>
              ) : (
                'Продолжить'
              )}
            </Button>

            <Button
              type="button"
              variant="ghost"
              fullWidth
              disabled={!canSubmit}
              onClick={() => void submitOnboarding(true)}
              className="h-[42px] rounded-[12px] text-[14px] text-[var(--muted)] hover:text-[var(--foreground)]"
            >
              {skipping ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Сохранение…</span>
                </>
              ) : (
                'Пропустить'
              )}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
};
