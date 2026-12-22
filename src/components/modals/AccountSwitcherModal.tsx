import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  Check,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Settings2,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Avatar } from '../ui/Avatar';
import { VerifiedBadge } from '../icons/VerifiedBadge';
import {
  authAdapter,
  classifyLoginIdentifier,
  getLocalizedAuthErrorMessage,
  normalizeAuthEmail,
} from '../../services/authAdapter';
import {
  listKnownAccounts,
  rememberAccount,
  removeKnownAccount,
  type SavedAccountMeta,
} from '../../services/savedAccounts';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

type SwitcherView = 'list' | 'reauth' | 'add' | 'manage';

function formatSavedUserAsProfile(account: SavedAccountMeta) {
  return {
    id: account.id,
    username: account.username,
    displayName: account.displayName,
    bio: '',
    avatarImage: account.avatarImage,
    verified: Boolean(account.verified),
    followersCount: 0,
    followingCount: 0,
    isFollowing: false,
    topics: [],
    joinedDate: '',
  };
}

export const AccountSwitcherModal: React.FC = () => {
  const open = useAppStore((s) => s.isAccountSwitcherOpen);
  const setOpen = useAppStore((s) => s.setAccountSwitcherOpen);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const users = useAppStore((s) => s.users);
  const isSuperAdmin = useAppStore((s) => s.isSuperAdmin);
  const hydrateForSession = useAppStore((s) => s.hydrateForSession);
  const setLogoutConfirmOpen = useAppStore((s) => s.setLogoutConfirmOpen);
  const setSplashVisible = useAppStore((s) => s.setSplashVisible);
  const pushToast = useAppStore((s) => s.pushToast);

  const navigate = useNavigate();
  const { locale, t } = useTranslation();
  const isRu = locale === 'ru';

  const [view, setView] = useState<SwitcherView>('list');
  const [accounts, setAccounts] = useState<SavedAccountMeta[]>([]);
  const [activeEmail, setActiveEmail] = useState<string>('');
  const [targetAccount, setTargetAccount] = useState<SavedAccountMeta | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const currentUser = useMemo(
    () => (currentUserId ? users.find((u) => u.id === currentUserId) ?? null : null),
    [users, currentUserId]
  );

  // Refresh safe saved accounts metadata whenever the modal opens
  useEffect(() => {
    if (!open) return;
    setView('list');
    setTargetAccount(null);
    setEmailInput('');
    setPasswordInput('');
    setShowPassword(false);
    setErrorText(null);
    setSubmitting(false);

    const existing = listKnownAccounts();
    setAccounts(existing);

    let active = true;
    void authAdapter.getCurrentSession().then((session) => {
      if (!active || !session) return;
      const normalized = session.email?.trim().toLowerCase() ?? '';
      setActiveEmail(normalized);
      if (normalized) {
        const currentProfile = useAppStore
          .getState()
          .users.find((u) => u.id === session.id);
        const updated = rememberAccount({
          id: session.id,
          email: normalized,
          username: currentProfile?.username || session.username,
          displayName: currentProfile?.displayName || session.displayName,
          avatarImage: currentProfile?.avatarImage ?? session.avatarUrl,
          verified: Boolean(currentProfile?.verified),
        });
        setAccounts(updated);
      }
    });

    return () => {
      active = false;
    };
  }, [open, currentUserId]);

  const otherAccounts = useMemo(
    () => accounts.filter((acc) => acc.id !== currentUserId),
    [accounts, currentUserId]
  );

  const activeAccountMeta: SavedAccountMeta | null = useMemo(() => {
    if (!currentUserId) return null;
    const saved = accounts.find((acc) => acc.id === currentUserId);
    if (saved) {
      return {
        ...saved,
        username: currentUser?.username || saved.username,
        displayName: currentUser?.displayName || saved.displayName,
        avatarImage: currentUser?.avatarImage ?? saved.avatarImage,
        verified: Boolean(currentUser?.verified ?? saved.verified),
        email: activeEmail || saved.email,
      };
    }
    if (!currentUser) return null;
    return {
      id: currentUser.id,
      email: activeEmail,
      username: currentUser.username,
      displayName: currentUser.displayName,
      avatarImage: currentUser.avatarImage,
      verified: Boolean(currentUser.verified),
      lastActiveAt: new Date().toISOString(),
    };
  }, [accounts, currentUserId, currentUser, activeEmail]);

  const closeModal = () => {
    if (submitting) return;
    setOpen(false);
  };

  const completeSwitchNavigation = (switchedUsername: string) => {
    setOpen(false);
    setSplashVisible(true);
    window.setTimeout(() => {
      navigate('/', { replace: true });
      pushToast(
        isRu
          ? `Вы вошли в @${switchedUsername}`
          : `Signed in as @${switchedUsername}`
      );
      window.setTimeout(() => {
        setSplashVisible(false);
      }, 320);
    }, 260);
  };

  const performAuthSwitch = async (rawEmail: string, rawPassword: string, expectedUserId?: string) => {
    const email = normalizeAuthEmail(rawEmail);
    if (classifyLoginIdentifier(email) !== 'email') {
      setErrorText(
        isRu
          ? 'Введите корректный email аккаунта.'
          : 'Please enter a valid account email.'
      );
      return;
    }
    if (!rawPassword) {
      setErrorText(t.auth.errorEmptyPassword);
      return;
    }

    setErrorText(null);
    setSubmitting(true);
    const result = await authAdapter.signInWithPassword(email, rawPassword);
    if (!result.ok || !result.data) {
      setSubmitting(false);
      const localized = getLocalizedAuthErrorMessage(result.code, locale, 'login');
      setErrorText(localized.description || localized.title);
      return;
    }

    const session = result.data;
    try {
      await hydrateForSession(session);
    } catch {
      // Session itself succeeded; hydrateForSession handles partial errors
    }

    const hydratedUser = useAppStore.getState().users.find((u) => u.id === session.id);
    rememberAccount({
      id: session.id,
      email: session.email || email,
      username: hydratedUser?.username || session.username,
      displayName: hydratedUser?.displayName || session.displayName,
      avatarImage: hydratedUser?.avatarImage ?? session.avatarUrl,
      verified: Boolean(hydratedUser?.verified),
    });

    setSubmitting(false);
    setPasswordInput('');

    if (expectedUserId && session.id !== expectedUserId) {
      pushToast(
        isRu
          ? 'Выполнен вход в другой подтверждённый аккаунт для этого email.'
          : 'Signed in to a different verified account for this email.'
      );
    }

    completeSwitchNavigation(hydratedUser?.username || session.username);
  };

  const handleSelectSavedAccount = (account: SavedAccountMeta) => {
    if (account.id === currentUserId) {
      closeModal();
      return;
    }
    setTargetAccount(account);
    setEmailInput(account.email);
    setPasswordInput('');
    setShowPassword(false);
    setErrorText(null);
    setView('reauth');
  };

  const handleOpenAddForm = () => {
    setTargetAccount(null);
    setEmailInput('');
    setPasswordInput('');
    setShowPassword(false);
    setErrorText(null);
    setView('add');
  };

  const handleRemoveSaved = (userId: string) => {
    const updated = removeKnownAccount(userId);
    setAccounts(updated);
    pushToast(
      isRu
        ? 'Аккаунт удалён из списка на этом устройстве'
        : 'Account removed from this device list'
    );
  };

  const headerTitle =
    view === 'reauth'
      ? isRu
        ? 'Подтвердите вход'
        : 'Confirm sign in'
      : view === 'add'
        ? isRu
          ? 'Добавить аккаунт'
          : 'Add account'
        : view === 'manage'
          ? isRu
            ? 'Управление аккаунтами'
            : 'Manage accounts'
          : isRu
            ? 'Аккаунты'
            : 'Accounts';

  return (
    <Modal
      open={open}
      onClose={closeModal}
      maxWidthClass="max-w-[420px]"
      mobileSheet
      ariaLabel={headerTitle}
    >
      <div className="flex flex-col max-h-[86dvh] sm:max-h-[82dvh] bg-[var(--surface-elevated)]">
        {/* Sheet Header */}
        <div className="px-4 pt-3 pb-3 flex items-center justify-between border-b border-[var(--border)] shrink-0">
          {view !== 'list' ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setView('list');
                setErrorText(null);
                setPasswordInput('');
              }}
              aria-label={t.common.back}
              className="w-9 h-9 -ml-1 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-92 transition-all cursor-pointer disabled:opacity-50"
            >
              <ArrowLeft className="w-[19px] h-[19px]" />
            </button>
          ) : (
            <div className="w-9" aria-hidden="true" />
          )}

          <h2 className="text-[16px] font-bold text-[var(--foreground)] text-center truncate px-2">
            {headerTitle}
          </h2>

          <button
            type="button"
            disabled={submitting}
            onClick={closeModal}
            aria-label={t.common.close}
            className="w-9 h-9 -mr-1 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] active:scale-92 transition-all cursor-pointer disabled:opacity-50"
          >
            <X className="w-[19px] h-[19px]" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+18px)]">
          <AnimatePresence mode="wait" initial={false}>
            {view === 'list' && (
              <motion.div
                key="list"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-3"
              >
                {/* Current Active Account */}
                {activeAccountMeta && (
                  <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <Avatar user={formatSavedUserAsProfile(activeAccountMeta)} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[15px] font-bold text-[var(--foreground)] truncate">
                            {activeAccountMeta.displayName}
                          </span>
                          {activeAccountMeta.verified && <VerifiedBadge size={14} />}
                        </div>
                        <p className="text-[13.5px] text-[var(--muted)] truncate">
                          @{activeAccountMeta.username}
                          {activeAccountMeta.email ? ` · ${activeAccountMeta.email}` : ''}
                        </p>
                      </div>
                      <span
                        aria-label={isRu ? 'Активный аккаунт' : 'Active account'}
                        className="w-6 h-6 rounded-full bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] flex items-center justify-center shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" strokeWidth={2.8} />
                      </span>
                    </div>

                    {isSuperAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          closeModal();
                          navigate('/admin');
                        }}
                        className="w-full min-h-[46px] px-3.5 py-2.5 border-t border-[var(--border)] flex items-center justify-between gap-2 text-left hover:bg-[var(--surface-hover)]/70 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5 text-[14.5px] font-semibold text-[var(--foreground)]">
                          <ShieldCheck className="w-[18px] h-[18px] text-[var(--accent)] shrink-0" />
                          <span>{isRu ? 'Админ-панель' : 'Admin Panel'}</span>
                        </span>
                        <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                      </button>
                    )}
                  </div>
                )}

                {/* Other Added Accounts */}
                {otherAccounts.length > 0 && (
                  <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                    {otherAccounts.map((acc) => (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => handleSelectSavedAccount(acc)}
                        className="w-full min-h-[60px] px-3.5 py-2.5 flex items-center gap-3 text-left hover:bg-[var(--surface-hover)]/70 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                      >
                        <Avatar user={formatSavedUserAsProfile(acc)} size="md" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[14.5px] font-semibold text-[var(--foreground)] truncate">
                              {acc.displayName}
                            </span>
                            {acc.verified && <VerifiedBadge size={14} />}
                          </div>
                          <p className="text-[13px] text-[var(--muted)] truncate">
                            @{acc.username} · {acc.email}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* Account Management Actions */}
                <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                  <button
                    type="button"
                    onClick={handleOpenAddForm}
                    className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center gap-3 text-left text-[15px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]/70 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[var(--surface-hover)] flex items-center justify-center shrink-0">
                      <UserPlus className="w-[18px] h-[18px]" strokeWidth={1.9} />
                    </span>
                    <span className="flex-1 min-w-0 truncate">
                      {isRu ? 'Добавить аккаунт' : 'Add account'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      closeModal();
                      navigate('/login?mode=add');
                    }}
                    className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center gap-3 text-left text-[15px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]/70 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[var(--surface-hover)] flex items-center justify-center shrink-0">
                      <LogOut className="w-[17px] h-[17px]" strokeWidth={1.9} />
                    </span>
                    <span className="flex-1 min-w-0 truncate">
                      {isRu ? 'Войти в другой аккаунт' : 'Sign in to another account'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setView('manage')}
                    className="w-full min-h-[50px] px-3.5 py-2.5 flex items-center gap-3 text-left text-[15px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)]/70 active:bg-[var(--surface-active)] transition-colors cursor-pointer"
                  >
                    <span className="w-9 h-9 rounded-full bg-[var(--surface-hover)] flex items-center justify-center shrink-0">
                      <Settings2 className="w-[18px] h-[18px]" strokeWidth={1.9} />
                    </span>
                    <span className="flex-1 min-w-0 truncate">
                      {isRu ? 'Управление аккаунтами' : 'Manage accounts'}
                    </span>
                    <ChevronRight className="w-4 h-4 text-[var(--muted)] shrink-0" />
                  </button>
                </div>

                <p className="px-2 pt-1 text-[12px] leading-relaxed text-[var(--muted)] text-center">
                  {isRu
                    ? 'Пароли и токены доступа не сохраняются в браузере. При переключении выполняется реальный вход через Supabase Auth.'
                    : 'Passwords and tokens are never stored in browser storage. Switching always verifies via Supabase Auth.'}
                </p>
              </motion.div>
            )}

            {view === 'reauth' && targetAccount && (
              <motion.form
                key="reauth"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void performAuthSwitch(targetAccount.email, passwordInput, targetAccount.id);
                }}
                className="space-y-4"
                noValidate
              >
                <div className="flex flex-col items-center text-center pt-1 pb-1 space-y-2">
                  <Avatar user={formatSavedUserAsProfile(targetAccount)} size="lg" />
                  <div className="min-w-0 max-w-full">
                    <div className="flex items-center justify-center gap-1.5">
                      <p className="text-[16px] font-bold text-[var(--foreground)] truncate">
                        {targetAccount.displayName}
                      </p>
                      {targetAccount.verified && <VerifiedBadge size={15} />}
                    </div>
                    <p className="text-[13.5px] text-[var(--muted)] truncate">
                      @{targetAccount.username} · {targetAccount.email}
                    </p>
                  </div>
                </div>

                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoFocus
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      if (errorText) setErrorText(null);
                    }}
                    placeholder={t.auth.passwordPlaceholder}
                    disabled={submitting}
                    className="w-full h-[50px] pl-4 pr-11 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                  />
                  {passwordInput.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                      className="absolute right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                    </button>
                  )}
                </div>

                {errorText && (
                  <p role="alert" className="text-[13px] text-[var(--danger)] px-1 leading-snug">
                    {errorText}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[48px] rounded-[12px] bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)] active:scale-[0.99] text-[15px] font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-65 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-[18px] h-[18px] animate-spin" />
                      <span>{isRu ? 'Переключение...' : 'Switching...'}</span>
                    </>
                  ) : (
                    <span>{isRu ? 'Переключиться' : 'Switch account'}</span>
                  )}
                </button>

                <p className="text-[12px] text-[var(--muted)] text-center leading-relaxed px-2">
                  {isRu
                    ? 'Для защиты сессии введите пароль. После подтверждения старая сессия и подписки будут безопасно сброшены.'
                    : 'Enter your password to verify securely. Previous session state and live subscriptions will be cleared automatically.'}
                </p>
              </motion.form>
            )}

            {view === 'add' && (
              <motion.form
                key="add"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void performAuthSwitch(emailInput, passwordInput);
                }}
                className="space-y-3"
                noValidate
              >
                <p className="text-[13.5px] text-[var(--muted)] leading-snug px-0.5">
                  {isRu
                    ? 'Войдите в существующий аккаунт через Supabase Auth. Текущий аккаунт останется в списке для быстрого возврата.'
                    : 'Sign in with another account via Supabase Auth. Your current account remains in the device list for quick return.'}
                </p>

                <input
                  type="email"
                  autoComplete="email"
                  autoFocus
                  value={emailInput}
                  onChange={(e) => {
                    setEmailInput(e.target.value);
                    if (errorText) setErrorText(null);
                  }}
                  placeholder={t.auth.identifierPlaceholder}
                  disabled={submitting}
                  className="w-full h-[50px] px-4 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                />

                <div className="relative flex items-center">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => {
                      setPasswordInput(e.target.value);
                      if (errorText) setErrorText(null);
                    }}
                    placeholder={t.auth.passwordPlaceholder}
                    disabled={submitting}
                    className="w-full h-[50px] pl-4 pr-11 rounded-[12px] bg-[var(--surface)] border border-[var(--border)] focus:border-[var(--border-strong)] text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none transition-colors disabled:opacity-60"
                  />
                  {passwordInput.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? t.auth.hidePassword : t.auth.showPassword}
                      className="absolute right-2.5 w-8 h-8 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-[18px] h-[18px]" /> : <Eye className="w-[18px] h-[18px]" />}
                    </button>
                  )}
                </div>

                {errorText && (
                  <p role="alert" className="text-[13px] text-[var(--danger)] px-1 leading-snug">
                    {errorText}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-[48px] rounded-[12px] bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)] active:scale-[0.99] text-[15px] font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-65 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-[18px] h-[18px] animate-spin" />
                      <span>{t.auth.loggingIn}</span>
                    </>
                  ) : (
                    <span>{t.auth.loginButton}</span>
                  )}
                </button>

                <div className="pt-1 flex items-center justify-between text-[13px] px-1">
                  <button
                    type="button"
                    onClick={() => {
                      closeModal();
                      navigate('/login?mode=add&tab=signup');
                    }}
                    className="text-[var(--foreground)] font-medium hover:underline cursor-pointer"
                  >
                    {isRu ? 'Создать новый аккаунт' : 'Create new account'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      closeModal();
                      navigate('/reset_password');
                    }}
                    className="text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
                  >
                    {t.auth.forgotPassword}
                  </button>
                </div>
              </motion.form>
            )}

            {view === 'manage' && (
              <motion.div
                key="manage"
                initial={{ opacity: 0, x: 10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-3"
              >
                <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
                  {activeAccountMeta && (
                    <div className="px-3.5 py-3 flex items-center gap-3">
                      <Avatar user={formatSavedUserAsProfile(activeAccountMeta)} size="md" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[14.5px] font-bold text-[var(--foreground)] truncate">
                          @{activeAccountMeta.username}
                        </p>
                        <p className="text-[12.5px] text-[var(--muted)] truncate">
                          {isRu ? 'Текущий активный вход' : 'Currently active'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          closeModal();
                          setLogoutConfirmOpen(true);
                        }}
                        className="h-8 px-3 rounded-[9px] border border-[var(--danger)]/35 text-[var(--danger)] text-[13px] font-semibold hover:bg-[var(--danger)]/10 transition-colors cursor-pointer shrink-0"
                      >
                        {t.moreMenu.logOut}
                      </button>
                    </div>
                  )}

                  {otherAccounts.length === 0 ? (
                    <div className="px-4 py-6 text-center text-[13.5px] text-[var(--muted)]">
                      {isRu
                        ? 'Других сохранённых аккаунтов на этом устройстве нет.'
                        : 'No other saved accounts on this device.'}
                    </div>
                  ) : (
                    otherAccounts.map((acc) => (
                      <div key={acc.id} className="px-3.5 py-3 flex items-center gap-3">
                        <Avatar user={formatSavedUserAsProfile(acc)} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[14.5px] font-semibold text-[var(--foreground)] truncate">
                            @{acc.username}
                          </p>
                          <p className="text-[12.5px] text-[var(--muted)] truncate">{acc.email}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveSaved(acc.id)}
                          aria-label={
                            isRu
                              ? `Удалить @${acc.username} с устройства`
                              : `Remove @${acc.username} from device`
                          }
                          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--danger)] hover:bg-[var(--danger)]/10 transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-[17px] h-[17px]" />
                        </button>
                      </div>
                    ))
                  )}
                </div>

                <p className="px-2 text-[12px] text-[var(--muted)] text-center leading-relaxed">
                  {isRu
                    ? 'Удаление из списка убирает только запись на этом устройстве и не удаляет аккаунт из Threads.'
                    : 'Removing from this list only clears it on this device and never deletes your account.'}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </Modal>
  );
};
