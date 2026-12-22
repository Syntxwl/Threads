import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, Eye, EyeOff, Loader2 } from 'lucide-react';
import { AnimatedThreadsRings } from '../../components/auth/AnimatedThreadsRings';
import { AppInstallQrCard } from '../../components/auth/AppInstallQrCard';
import { AuthAlertModal } from '../../components/auth/AuthAlertModal';
import { BrandLogo } from '../../components/icons/BrandLogo';
import {
  authAdapter,
  classifyLoginIdentifier,
  getLocalizedAuthErrorMessage,
  isPasswordRecoveryUrl,
  normalizeAuthEmail,
  readAuthRedirectError,
} from '../../services/authAdapter';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

interface AlertState {
  title: string;
  description: string;
  action?: 'resend_confirmation';
  resendEmail?: string;
}

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: string } | null)?.from || '/';

  const authSessionState = useAppStore((s) => s.authSessionState);
  const authHydrated = useAppStore((s) => s.authHydrated);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const hydrateForSession = useAppStore((s) => s.hydrateForSession);
  const setSplashVisible = useAppStore((s) => s.setSplashVisible);
  const setReportProblemOpen = useAppStore((s) => s.setReportProblemOpen);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale, setLocale } = useTranslation();

  const searchParams = new URLSearchParams(location.search);
  const isAddAccountFlow =
    searchParams.get('mode') === 'add' || searchParams.get('switch') === '1';
  const initialTab = searchParams.get('tab') === 'signup' ? 'signup' : 'login';
  const initialEmail = searchParams.get('email')?.trim() ?? '';

  const [mode, setMode] = useState<'login' | 'signup'>(initialTab);
  const [identifier, setIdentifier] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [alertModal, setAlertModal] = useState<AlertState | null>(null);

  const completeTransitionToApp = (targetPath: string) => {
    setSplashVisible(true);
    window.setTimeout(() => {
      navigate(targetPath, { replace: true });
      window.setTimeout(() => {
        setSplashVisible(false);
      }, 360);
    }, 320);
  };

  // Handle Supabase Auth callback redirects (email confirmation errors, recovery links)
  useEffect(() => {
    if (isPasswordRecoveryUrl(location.search, location.hash)) {
      navigate(`/reset_password${location.search}${location.hash}`, { replace: true });
      return;
    }

    const redirectErr = readAuthRedirectError(location.search, location.hash);
    if (redirectErr) {
      const msg = getLocalizedAuthErrorMessage(redirectErr, locale, 'login');
      setAlertModal({
        title:
          redirectErr === 'invalid_credentials'
            ? locale === 'ru'
              ? 'Ссылка недействительна или устарела'
              : 'Link expired or invalid'
            : msg.title,
        description:
          redirectErr === 'invalid_credentials'
            ? locale === 'ru'
              ? 'Запросите новое письмо подтверждения или восстановления пароля.'
              : 'Please request a new confirmation or password recovery email.'
            : msg.description,
      });
      // Clean URL params so refreshing doesn't re-show the alert
      navigate('/login', { replace: true });
    }
  }, [location.hash, location.search, locale, navigate]);

  // If Supabase restores/completes a real session (e.g. after refresh or clicking confirmation link),
  // redirect straight into the app — EXCEPT when explicitly adding/switching accounts.
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    if (isAddAccountFlow) return;
    if (authHydrated && authSessionState === 'active' && currentUserId && !submitting) {
      navigate(fromPath, { replace: true });
    }
  }, [authHydrated, authSessionState, currentUserId, fromPath, isAddAccountFlow, navigate, submitting]);

  const hydrateSafely = async (session: Parameters<typeof hydrateForSession>[0]) => {
    try {
      const status = await hydrateForSession(session);
      if (!status.profileOk) {
        pushToast(
          locale === 'ru'
            ? 'Вход выполнен, но профиль не удалось загрузить. Проверьте подключение или обновите страницу.'
            : 'Signed in, but your profile could not be loaded. Check your connection or refresh.'
        );
      }
    } catch {
      pushToast(
        locale === 'ru'
          ? 'Вход выполнен, но возникла ошибка загрузки профиля.'
          : 'Signed in, but an error occurred while loading your profile.'
      );
    }
  };

  const handleResendConfirmation = async (email: string) => {
    if (resending) return;
    setResending(true);
    const res = await authAdapter.resendConfirmationEmail(email);
    setResending(false);

    if (res.ok) {
      setAlertModal({
        title: locale === 'ru' ? 'Письмо отправлено повторно' : 'Confirmation email resent',
        description:
          locale === 'ru'
            ? `Мы снова отправили ссылку подтверждения на ${email}. Проверьте входящие и папку «Спам».`
            : `We sent a new confirmation link to ${email}. Check your inbox and spam folder.`,
      });
      return;
    }

    const localized = getLocalizedAuthErrorMessage(res.code, locale, 'resend');
    setAlertModal({
      title: localized.title,
      description: localized.description,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedId = identifier.trim();
    if (!trimmedId) {
      setFieldError(t.auth.errorEmptyIdentifier);
      return;
    }
    if (!password) {
      setFieldError(t.auth.errorEmptyPassword);
      return;
    }

    if (mode === 'signup') {
      const idKind = classifyLoginIdentifier(trimmedId);
      if (idKind !== 'email') {
        const msg = getLocalizedAuthErrorMessage('invalid_email', locale, 'signup');
        setFieldError(msg.description);
        return;
      }

      const cleanUser = username
        .trim()
        .toLowerCase()
        .replace(/^@+/, '')
        .replace(/[^a-z0-9._]/g, '')
        .slice(0, 30)
        .replace(/^[._]+|[._]+$/g, '');
      if (cleanUser.length < 3) {
        setFieldError(
          locale === 'ru'
            ? 'Имя пользователя должно содержать минимум 3 символа (a-z, 0-9, ., _) и начинаться/заканчиваться буквой или цифрой'
            : 'Username must be at least 3 characters (a-z, 0-9, ., _) and start/end with a letter or digit'
        );
        return;
      }
      if (password.length < 6) {
        setFieldError(
          locale === 'ru'
            ? 'Пароль должен содержать минимум 6 символов'
            : 'Password must be at least 6 characters'
        );
        return;
      }

      setFieldError(null);
      setSubmitting(true);
      const res = await authAdapter.signUpWithEmail({
        email: normalizeAuthEmail(trimmedId),
        password,
        username: cleanUser,
        displayName: displayName.trim() || cleanUser,
      });
      setSubmitting(false);

      if (res.ok && res.data) {
        if (res.data.session) {
          await hydrateSafely(res.data.session);
          completeTransitionToApp(fromPath);
          return;
        }
        setAlertModal({
          title: locale === 'ru' ? 'Подтвердите email' : 'Confirm your email',
          description:
            locale === 'ru'
              ? 'Мы отправили письмо со ссылкой подтверждения. Перейдите по ней и войдите в аккаунт.'
              : 'We sent a confirmation link to your email. Verify it and then sign in.',
          action: 'resend_confirmation',
          resendEmail: normalizeAuthEmail(trimmedId),
        });
        setMode('login');
        return;
      }

      const localized = getLocalizedAuthErrorMessage(res.code, locale, 'signup');
      setAlertModal({
        title: localized.title,
        description: localized.description,
      });
      return;
    }

    // Validate login identifier before hitting Supabase Auth
    const idKind = classifyLoginIdentifier(trimmedId);
    if (idKind === 'phone' || idKind === 'username') {
      const msg = getLocalizedAuthErrorMessage(
        idKind === 'phone' ? 'phone_not_supported' : 'username_not_supported',
        locale,
        'login'
      );
      setFieldError(msg.description);
      return;
    }

    setFieldError(null);
    setSubmitting(true);

    const result = await authAdapter.signInWithPassword(trimmedId, password);
    setSubmitting(false);

    if (result.ok && result.data) {
      await hydrateSafely(result.data);
      completeTransitionToApp(fromPath);
      return;
    }

    if (result.code === 'email_not_confirmed') {
      const localized = getLocalizedAuthErrorMessage(result.code, locale, 'login');
      setAlertModal({
        title: localized.title,
        description: localized.description,
        action: 'resend_confirmation',
        resendEmail: normalizeAuthEmail(trimmedId),
      });
      return;
    }

    const localized = getLocalizedAuthErrorMessage(result.code, locale, 'login');
    setAlertModal({
      title: localized.title,
      description: localized.description,
    });
  };

  const isResendModal = alertModal?.action === 'resend_confirmation' && Boolean(alertModal.resendEmail);

  // Never flash the login form while Supabase is restoring an existing session on page reload
  if (isSupabaseConfigured() && !isAddAccountFlow && (!authHydrated || authSessionState === 'loading')) {
    return (
      <div
        className="min-h-[100dvh] bg-[var(--background)] text-[var(--foreground)] flex items-center justify-center"
        aria-busy="true"
      >
        <div className="animate-pulse opacity-85">
          <BrandLogo size={44} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--background)] text-[var(--foreground)] relative flex flex-col justify-between overflow-x-hidden">
      <AnimatedThreadsRings />

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 pt-[150px] sm:pt-[190px] lg:pt-[200px] pb-8">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          className="w-full max-w-[370px] mx-auto"
        >
          {isAddAccountFlow && authSessionState === 'active' && currentUserId && (
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="mb-4 inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{locale === 'ru' ? 'Назад в приложение' : 'Back to app'}</span>
            </button>
          )}

          <div className="flex justify-center mb-4">
            <BrandLogo size={46} />
          </div>
          <h1 className="text-[15.5px] sm:text-[16px] font-bold text-[var(--foreground)] text-center leading-[1.38] mb-4 px-2">
            {mode === 'login'
              ? isAddAccountFlow
                ? locale === 'ru'
                  ? 'Войдите в другой аккаунт'
                  : 'Sign in to another account'
                : t.auth.loginHeading
              : locale === 'ru'
                ? 'Создайте аккаунт Threads'
                : 'Create your Threads account'}
          </h1>

          <form onSubmit={handleSubmit} className="space-y-2.5" noValidate>
            {mode === 'signup' && (
              <>
                <input
                  type="text"
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => {
                    setDisplayName(e.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                  placeholder={locale === 'ru' ? 'Имя и фамилия' : 'Display name'}
                  disabled={submitting}
                  className="w-full h-[54px] px-4 rounded-[12px] bg-[var(--surface-elevated)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                />
                <input
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    if (fieldError) setFieldError(null);
                  }}
                  placeholder={locale === 'ru' ? 'Имя пользователя (например, alex)' : 'Username (e.g. alex)'}
                  disabled={submitting}
                  className="w-full h-[54px] px-4 rounded-[12px] bg-[var(--surface-elevated)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                />
              </>
            )}

            <div>
              <input
                type="email"
                autoComplete="email"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  if (fieldError) setFieldError(null);
                }}
                placeholder={mode === 'signup' ? 'Email' : t.auth.identifierPlaceholder}
                disabled={submitting}
                className="w-full h-[54px] px-4 rounded-[12px] bg-[var(--surface-elevated)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
              />
            </div>

            <div className="relative flex items-center">
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldError) setFieldError(null);
                }}
                placeholder={t.auth.passwordPlaceholder}
                disabled={submitting}
                className="w-full h-[54px] pl-4 pr-11 rounded-[12px] bg-[var(--surface-elevated)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
              />
              {password.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                  className="absolute right-3 w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-[18px] h-[18px]" />
                  ) : (
                    <Eye className="w-[18px] h-[18px]" />
                  )}
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {fieldError && (
                <motion.p
                  initial={{ opacity: 0, height: 0, y: -4 }}
                  animate={{ opacity: 1, height: 'auto', y: 0 }}
                  exit={{ opacity: 0, height: 0, y: -4 }}
                  transition={{ duration: 0.16 }}
                  role="alert"
                  className="text-[13px] text-[var(--danger)] px-1 leading-snug"
                >
                  {fieldError}
                </motion.p>
              )}
            </AnimatePresence>

            <button
              type="submit"
              disabled={submitting}
              className="w-full h-[54px] mt-1 rounded-[12px] bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)] active:scale-[0.99] font-semibold text-[15px] flex items-center justify-center gap-2 transition-all disabled:opacity-65 cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-[18px] h-[18px] animate-spin" />
                  <span>{mode === 'login' ? t.auth.loggingIn : locale === 'ru' ? 'Создание...' : 'Creating...'}</span>
                </>
              ) : (
                <span>
                  {mode === 'login'
                    ? t.auth.loginButton
                    : locale === 'ru'
                      ? 'Создать аккаунт'
                      : 'Sign up'}
                </span>
              )}
            </button>
          </form>

          <div className="mt-4 flex items-center justify-between text-[13.5px] px-1">
            <button
              type="button"
              onClick={() => {
                setMode((m) => (m === 'login' ? 'signup' : 'login'));
                setFieldError(null);
              }}
              className="text-[var(--foreground)] font-medium hover:underline cursor-pointer"
            >
              {mode === 'login'
                ? locale === 'ru'
                  ? 'Создать аккаунт'
                  : 'Create account'
                : locale === 'ru'
                  ? 'Уже есть аккаунт? Войти'
                  : 'Already have an account? Sign in'}
            </button>

            {mode === 'login' && (
              <Link
                to="/reset_password"
                className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors"
              >
                {t.auth.forgotPassword}
              </Link>
            )}
          </div>

          <AppInstallQrCard className="flex lg:hidden mt-8" />
        </motion.div>
      </main>

      <AppInstallQrCard className="hidden lg:flex fixed right-7 bottom-7 z-20" />

      <footer className="relative z-10 pb-5 pt-2 px-4 pb-safe text-center text-[12px] text-[var(--muted)]">
        <div className="flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1">
          <span>© 2026</span>
          <span>{t.sidebar.termsThreads}</span>
          <span>{t.sidebar.privacy}</span>
          <span>{t.sidebar.cookiesPolicy}</span>
          <button
            type="button"
            onClick={() => setReportProblemOpen(true)}
            className="hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {t.moreMenu.reportProblem}
          </button>
          <button
            type="button"
            onClick={() => setLocale(locale === 'ru' ? 'en' : 'ru')}
            className="hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {locale === 'ru' ? 'English' : 'Русский'}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-[var(--muted)]/80">
          {t.brand.disclaimer}
        </p>
      </footer>

      <AuthAlertModal
        open={Boolean(alertModal)}
        title={alertModal?.title ?? ''}
        description={alertModal?.description ?? ''}
        confirmLabel={
          isResendModal
            ? locale === 'ru'
              ? 'Отправить снова'
              : 'Resend email'
            : t.auth.modalOk
        }
        cancelLabel={isResendModal ? t.auth.modalOk : undefined}
        loading={resending}
        onConfirm={() => {
          if (isResendModal && alertModal?.resendEmail) {
            void handleResendConfirmation(alertModal.resendEmail);
            return;
          }
          setAlertModal(null);
        }}
        onClose={() => setAlertModal(null)}
      />
    </div>
  );
};
