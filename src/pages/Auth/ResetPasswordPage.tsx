import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Loader2 } from 'lucide-react';
import { AuthAlertModal } from '../../components/auth/AuthAlertModal';
import { BrandLogo } from '../../components/icons/BrandLogo';
import {
  authAdapter,
  classifyLoginIdentifier,
  getLocalizedAuthErrorMessage,
  isPasswordRecoveryUrl,
} from '../../services/authAdapter';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

interface AlertState {
  title: string;
  description: string;
  returnToLogin?: boolean;
}

/**
 * Dedicated Password Reset / Account Recovery screen matching VIDEO 1 (00:11–00:13).
 * Uses real Supabase Auth resetPasswordForEmail and updateUser({ password }) on
 * PASSWORD_RECOVERY callback links.
 */
export const ResetPasswordPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const setReportProblemOpen = useAppStore((s) => s.setReportProblemOpen);
  const isPasswordRecovery = useAppStore((s) => s.isPasswordRecovery);
  const setPasswordRecovery = useAppStore((s) => s.setPasswordRecovery);
  const { t, locale, setLocale } = useTranslation();

  const [recoveryMode, setRecoveryMode] = useState<boolean>(
    () => isPasswordRecovery || isPasswordRecoveryUrl(location.search, location.hash)
  );
  const [identifier, setIdentifier] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [alertModal, setAlertModal] = useState<AlertState | null>(null);

  useEffect(() => {
    if (isPasswordRecovery || isPasswordRecoveryUrl(location.search, location.hash)) {
      setRecoveryMode(true);
    }
    return () => {
      setPasswordRecovery(false);
    };
  }, [isPasswordRecovery, location.hash, location.search, setPasswordRecovery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    if (recoveryMode) {
      if (newPassword.length < 6) {
        setError(
          locale === 'ru'
            ? 'Пароль должен содержать минимум 6 символов.'
            : 'Password must be at least 6 characters.'
        );
        return;
      }
      if (newPassword !== confirmPassword) {
        setError(
          locale === 'ru' ? 'Пароли не совпадают.' : 'Passwords do not match.'
        );
        return;
      }

      setError(null);
      setSubmitting(true);
      const res = await authAdapter.updatePassword(newPassword);
      setSubmitting(false);

      if (res.ok) {
        setAlertModal({
          title: locale === 'ru' ? 'Пароль обновлён' : 'Password updated',
          description:
            locale === 'ru'
              ? 'Новый пароль сохранён. Теперь вы можете войти с новым паролем.'
              : 'Your new password has been saved. You can now sign in.',
          returnToLogin: true,
        });
        return;
      }

      const localized = getLocalizedAuthErrorMessage(res.code, locale, 'reset');
      setAlertModal({
        title: localized.title,
        description: localized.description,
      });
      return;
    }

    const trimmed = identifier.trim();
    if (!trimmed) {
      setError(t.auth.errorEmptyIdentifier);
      return;
    }

    const idKind = classifyLoginIdentifier(trimmed);
    if (idKind === 'phone' || idKind === 'username') {
      const msg = getLocalizedAuthErrorMessage(
        idKind === 'phone' ? 'phone_not_supported' : 'username_not_supported',
        locale,
        'reset'
      );
      setError(msg.description);
      return;
    }

    setError(null);
    setSubmitting(true);
    const result = await authAdapter.resetPasswordForEmail(trimmed);
    setSubmitting(false);

    if (result.ok) {
      setAlertModal({
        title: t.auth.resetSentTitle,
        description: t.auth.resetSentBody,
        returnToLogin: true,
      });
      return;
    }

    const localized = getLocalizedAuthErrorMessage(result.code, locale, 'reset');
    setAlertModal({
      title: localized.title,
      description: localized.description,
    });
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--background)] text-[var(--foreground)] flex flex-col justify-between">
      <main className="flex-1 w-full max-w-[540px] mx-auto px-5 pt-10 sm:pt-14 pb-12">
        <motion.div
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* Top-left Back Chevron & BrandLogo */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate('/login')}
              aria-label={t.common.back}
              className="w-9 h-9 -ml-2 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-95 transition-all cursor-pointer"
            >
              <ChevronLeft className="w-6 h-6" strokeWidth={1.9} />
            </button>
            <BrandLogo size={32} />
          </div>

          <h1 className="mt-4 text-[24px] font-bold tracking-[-0.02em] text-[var(--foreground)] leading-tight">
            {recoveryMode
              ? locale === 'ru'
                ? 'Задайте новый пароль'
                : 'Set a new password'
              : t.auth.resetTitle}
          </h1>

          <p className="mt-2 text-[14.5px] text-[var(--foreground-secondary)] leading-[1.48]">
            {recoveryMode
              ? locale === 'ru'
                ? 'Введите новый пароль для вашего аккаунта (минимум 6 символов).'
                : 'Enter a new password for your account (at least 6 characters).'
              : t.auth.resetSubtitle}
          </p>

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5" noValidate>
            {recoveryMode ? (
              <>
                <div>
                  <input
                    type="password"
                    autoFocus
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={locale === 'ru' ? 'Новый пароль' : 'New password'}
                    disabled={submitting}
                    className="w-full h-[56px] px-4 rounded-[14px] bg-[var(--surface-elevated)] border border-[var(--border-strong)] focus:border-[var(--foreground)]/50 text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                  />
                </div>
                <div>
                  <input
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => {
                      setConfirmPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={locale === 'ru' ? 'Повторите пароль' : 'Confirm password'}
                    disabled={submitting}
                    className="w-full h-[56px] px-4 rounded-[14px] bg-[var(--surface-elevated)] border border-[var(--border-strong)] focus:border-[var(--foreground)]/50 text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                  />
                </div>
              </>
            ) : (
              <div>
                <input
                  type="email"
                  autoFocus
                  autoComplete="email"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder={t.auth.resetPlaceholder}
                  disabled={submitting}
                  className="w-full h-[56px] px-4 rounded-[14px] bg-[var(--surface-elevated)] border border-[var(--border-strong)] focus:border-[var(--foreground)]/50 text-[16px] md:text-[15px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                />
              </div>
            )}

            <AnimatePresence initial={false}>
              {error && (
                <motion.p
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  role="alert"
                  className="text-[13px] text-[var(--danger)] px-1"
                >
                  {error}
                </motion.p>
              )}
            </AnimatePresence>

            {/* Blue pill Continue button matching VIDEO 1 (00:12) */}
            <button
              type="submit"
              disabled={submitting}
              className="w-full h-[44px] rounded-full bg-[#0064e0] hover:bg-[#0055c4] active:scale-[0.99] text-white font-semibold text-[15px] flex items-center justify-center gap-2 transition-all disabled:opacity-60 cursor-pointer disabled:cursor-not-allowed"
            >
              {submitting ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin" />
              ) : (
                <span>
                  {recoveryMode
                    ? locale === 'ru'
                      ? 'Сохранить пароль'
                      : 'Save password'
                    : t.auth.resetContinue}
                </span>
              )}
            </button>
          </form>
        </motion.div>
      </main>

      {/* Bottom Legal Footer */}
      <footer className="pb-5 pt-2 px-4 pb-safe text-center text-[12px] text-[var(--muted)]">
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
        confirmLabel={t.auth.modalOk}
        onConfirm={() => {
          const shouldReturn = alertModal?.returnToLogin;
          setAlertModal(null);
          if (shouldReturn) navigate('/login');
        }}
        onClose={() => setAlertModal(null)}
      />
    </div>
  );
};
