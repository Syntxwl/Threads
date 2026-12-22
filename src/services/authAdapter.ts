import type { Session } from '@supabase/supabase-js';
import {
  formatSupabaseError,
  getSupabase,
  isSupabaseConfigured,
  readPersistedSupabaseSession,
} from './supabaseClient';

export type LoginIdentifierKind = 'email' | 'phone' | 'username' | 'empty';

export interface AuthUserSession {
  id: string;
  email?: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  accessToken: string;
  emailConfirmed?: boolean;
}

export type AuthErrorCode =
  | 'backend_not_configured'
  | 'invalid_credentials'
  | 'invalid_email'
  | 'username_not_supported'
  | 'phone_not_supported'
  | 'user_not_found'
  | 'email_exists'
  | 'email_not_confirmed'
  | 'weak_password'
  | 'rate_limited'
  | 'network_error'
  | 'server_error'
  | 'request_failed';

export interface AuthActionResult<T = undefined> {
  ok: boolean;
  data?: T;
  code?: AuthErrorCode;
  message?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[\d\s().-]{7,20}$/;

/**
 * Classifies user login input so we never blindly pass a username or phone
 * number to supabase.auth.signInWithPassword({ email }).
 */
export function classifyLoginIdentifier(raw: string): LoginIdentifierKind {
  const trimmed = raw.trim();
  if (!trimmed) return 'empty';
  if (EMAIL_RE.test(trimmed)) return 'email';
  if (PHONE_RE.test(trimmed) && (trimmed.match(/\d/g)?.length ?? 0) >= 7) return 'phone';
  return 'username';
}

export function normalizeAuthEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isSupabaseAuthConfigured(): boolean {
  return isSupabaseConfigured();
}

/**
 * Reads Supabase auth errors returned in redirect URL (hash or query string),
 * e.g. expired email confirmation or recovery links.
 */
export function readAuthRedirectError(search: string, hash: string): AuthErrorCode | null {
  const queryParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const hashRaw = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(hashRaw);

  const errorCode = (hashParams.get('error_code') || queryParams.get('error_code') || '').toLowerCase();
  const errorDesc = (
    hashParams.get('error_description') ||
    queryParams.get('error_description') ||
    ''
  ).toLowerCase();
  const error = (hashParams.get('error') || queryParams.get('error') || '').toLowerCase();

  if (!error && !errorCode && !errorDesc) return null;
  if (errorCode === 'otp_expired' || /expired|invalid/.test(errorDesc)) return 'invalid_credentials';
  if (/email_not_confirmed|not confirmed/.test(errorCode + ' ' + errorDesc)) {
    return 'email_not_confirmed';
  }
  if (/rate|over_email_send_rate_limit/.test(errorCode + ' ' + errorDesc)) return 'rate_limited';
  return 'request_failed';
}

export function isPasswordRecoveryUrl(search: string, hash: string): boolean {
  const queryParams = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const hashRaw = hash.startsWith('#') ? hash.slice(1) : hash;
  const hashParams = new URLSearchParams(hashRaw);
  return hashParams.get('type') === 'recovery' || queryParams.get('type') === 'recovery';
}

function mapSession(session: Session): AuthUserSession {
  const user = session.user;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const email = user.email;
  const fallbackHandle = email ? email.split('@')[0] : user.id.slice(0, 8) || 'user';
  return {
    id: user.id,
    email,
    username: String(meta.username || fallbackHandle),
    displayName: String(meta.full_name || meta.name || fallbackHandle),
    avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
    accessToken: session.access_token,
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}

function mapAuthError(err: unknown): { code: AuthErrorCode; message: string } {
  const raw = err && typeof err === 'object' ? (err as { code?: string; status?: number; message?: string }) : {};
  const mapped = formatSupabaseError(err, 'Authentication failed');
  const msg = mapped.message.toLowerCase();
  const authCode = typeof raw.code === 'string' ? raw.code.toLowerCase() : '';
  const status = typeof raw.status === 'number' ? raw.status : undefined;

  if (mapped.code === 'rate_limited' || authCode === 'over_email_send_rate_limit' || authCode === 'over_request_rate_limit') {
    return { code: 'rate_limited', message: mapped.message };
  }
  if (mapped.code === 'network_error') {
    return { code: 'network_error', message: mapped.message };
  }
  if ((status !== undefined && status >= 500) || /database error|internal server error|service unavailable/.test(msg)) {
    return { code: 'server_error', message: mapped.message };
  }
  if (
    authCode === 'email_not_confirmed' ||
    /email not confirmed|confirm your email/.test(msg)
  ) {
    return { code: 'email_not_confirmed', message: mapped.message };
  }
  if (
    authCode === 'user_already_exists' ||
    authCode === 'email_exists' ||
    /already registered|already exists|duplicate/.test(msg)
  ) {
    return { code: 'email_exists', message: mapped.message };
  }
  if (
    authCode === 'weak_password' ||
    /weak password|at least \d+ characters|password should/.test(msg)
  ) {
    return { code: 'weak_password', message: mapped.message };
  }
  if (authCode === 'user_not_found' || /user not found/.test(msg)) {
    return { code: 'user_not_found', message: mapped.message };
  }
  if (
    authCode === 'invalid_credentials' ||
    /invalid login|invalid credentials|wrong password/.test(msg)
  ) {
    return { code: 'invalid_credentials', message: mapped.message };
  }
  if (authCode === 'validation_failed' && /email/.test(msg)) {
    return { code: 'invalid_email', message: mapped.message };
  }
  return { code: 'request_failed', message: mapped.message };
}

/**
 * Returns user-friendly localized text without exposing raw Supabase error strings.
 */
export function getLocalizedAuthErrorMessage(
  code: AuthErrorCode | undefined,
  locale: 'ru' | 'en',
  context: 'login' | 'signup' | 'reset' | 'resend' = 'login'
): { title: string; description: string } {
  const isRu = locale === 'ru';

  switch (code) {
    case 'backend_not_configured':
      return {
        title: isRu ? 'Требуется подключение Supabase Auth' : 'Supabase Auth connection required',
        description: isRu
          ? 'Укажите VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY для реальной авторизации.'
          : 'Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable live authentication.',
      };
    case 'invalid_credentials':
      return {
        title: isRu ? 'Неверный логин или пароль' : 'Incorrect email or password',
        description: isRu
          ? 'Проверьте правильность email и пароля. Если аккаунт ещё не создан, перейдите к регистрации или воспользуйтесь сбросом пароля.'
          : 'Check your email and password. If you do not have an account yet, sign up or reset your password.',
      };
    case 'user_not_found':
      return {
        title: isRu ? 'Пользователь не найден' : 'Account not found',
        description: isRu
          ? 'Аккаунт с таким email не найден. Проверьте адрес или создайте новый аккаунт.'
          : 'No account was found with this email address. Double-check it or create a new account.',
      };
    case 'email_not_confirmed':
      return {
        title: isRu ? 'Подтвердите email' : 'Email not confirmed',
        description: isRu
          ? 'Этот аккаунт ещё не подтверждён. Откройте письмо со ссылкой подтверждения (проверьте папку «Спам») или отправьте письмо повторно.'
          : 'This account has not been verified yet. Open the confirmation email (check spam) or resend it below.',
      };
    case 'username_not_supported':
      return {
        title: isRu ? 'Укажите email для входа' : 'Use your email to sign in',
        description: isRu
          ? 'Текущая конфигурация Supabase Auth поддерживает вход только по адресу электронной почты. Введите email, указанный при регистрации.'
          : 'Supabase Auth is configured for email sign-in only. Please enter the email address used when registering.',
      };
    case 'phone_not_supported':
      return {
        title: isRu ? 'Вход по телефону не подключён' : 'Phone sign-in is not enabled',
        description: isRu
          ? 'Вход по номеру телефона не настроен в Supabase Auth. Используйте адрес электронной почты.'
          : 'Phone authentication is not configured in Supabase Auth. Please sign in with your email address.',
      };
    case 'invalid_email':
      return {
        title: isRu ? 'Некорректный email' : 'Invalid email address',
        description: isRu
          ? 'Введите корректный адрес электронной почты в формате name@example.com.'
          : 'Please enter a valid email address (for example, name@example.com).',
      };
    case 'email_exists':
      return {
        title: isRu ? 'Аккаунт уже существует' : 'Account already exists',
        description: isRu
          ? 'Пользователь с таким email уже зарегистрирован. Войдите в аккаунт или восстановите пароль.'
          : 'An account with this email already exists. Please sign in or reset your password.',
      };
    case 'weak_password':
      return {
        title: isRu ? 'Слишком простой пароль' : 'Weak password',
        description: isRu
          ? 'Выберите более надёжный пароль (минимум 6 символов).'
          : 'Please choose a stronger password (at least 6 characters).',
      };
    case 'rate_limited':
      return {
        title: isRu ? 'Слишком много попыток' : 'Too many attempts',
        description: isRu
          ? 'Подождите немного перед следующей попыткой для защиты аккаунта.'
          : 'Please wait a moment before trying again to protect your account.',
      };
    case 'network_error':
      return {
        title: isRu ? 'Проблема подключения' : 'Connection problem',
        description: isRu
          ? 'Не удалось связаться с сервером авторизации. Проверьте интернет-соединение и попробуйте снова.'
          : 'Could not reach the authentication server. Check your internet connection and try again.',
      };
    case 'server_error':
      return {
        title: isRu ? 'Временная ошибка сервера' : 'Temporary server error',
        description: isRu
          ? 'Сервер временно недоступен или не удалось завершить обработку запроса. Попробуйте чуть позже.'
          : 'The authentication service is temporarily unavailable. Please try again shortly.',
      };
    default: {
      if (context === 'signup') {
        return {
          title: isRu ? 'Не удалось создать аккаунт' : 'Could not create account',
          description: isRu
            ? 'Проверьте введённые данные (email, имя пользователя и пароль) и попробуйте снова.'
            : 'Please check your email, username, and password and try again.',
        };
      }
      if (context === 'reset') {
        return {
          title: isRu ? 'Не удалось отправить письмо' : 'Could not send reset email',
          description: isRu
            ? 'Проверьте адрес электронной почты и повторите попытку.'
            : 'Check the email address and try again.',
        };
      }
      if (context === 'resend') {
        return {
          title: isRu ? 'Не удалось отправить письмо' : 'Could not resend email',
          description: isRu
            ? 'Попробуйте отправить письмо подтверждения ещё раз через несколько минут.'
            : 'Please try resending the confirmation email again in a few minutes.',
        };
      }
      return {
        title: isRu ? 'Не удалось войти' : 'Unable to log in',
        description: isRu
          ? 'Проверьте правильность email и пароля и попробуйте снова.'
          : 'Check your email and password and try again.',
      };
    }
  }
}

export interface SessionCheckResult {
  session: AuthUserSession | null;
  errorKind: 'none' | 'network' | 'auth_invalid' | 'not_configured';
  errorMessage?: string;
}

function classifySessionRestoreError(err: unknown): 'network' | 'auth_invalid' {
  if (!err || typeof err !== 'object') return 'network';
  const e = err as {
    name?: string;
    code?: string;
    status?: number;
    message?: string;
    __isAuthError?: boolean;
  };
  const name = typeof e.name === 'string' ? e.name : '';
  const code = typeof e.code === 'string' ? e.code.toLowerCase() : '';
  const msg = typeof e.message === 'string' ? e.message.toLowerCase() : '';
  const status = typeof e.status === 'number' ? e.status : undefined;

  if (
    name === 'AuthRetryableFetchError' ||
    name === 'AbortError' ||
    status === 0 ||
    (status !== undefined && status >= 500) ||
    /failed to fetch|networkerror|network request failed|load failed|timeout|timed out|offline/i.test(msg)
  ) {
    return 'network';
  }

  if (
    code === 'refresh_token_not_found' ||
    code === 'refresh_token_already_used' ||
    code === 'session_not_found' ||
    code === 'session_expired' ||
    code === 'bad_jwt' ||
    /invalid refresh token|refresh token not found|already used|invalid_grant/i.test(msg) ||
    status === 400 ||
    status === 401
  ) {
    return 'auth_invalid';
  }

  return 'network';
}

export function readPersistedSessionUser(): AuthUserSession | null {
  const persisted = readPersistedSupabaseSession();
  const user = persisted?.user;
  const userId = user?.id;
  if (!persisted || !user || !userId) return null;
  const meta = user.user_metadata ?? {};
  const email = user.email;
  const fallbackHandle = email ? email.split('@')[0] : userId.slice(0, 8) || 'user';
  return {
    id: userId,
    email,
    username: String(meta.username || fallbackHandle),
    displayName: String(meta.full_name || meta.name || fallbackHandle),
    avatarUrl: typeof meta.avatar_url === 'string' ? meta.avatar_url : undefined,
    accessToken: persisted.access_token || '',
    emailConfirmed: Boolean(user.email_confirmed_at),
  };
}

/**
 * Real Supabase Auth adapter powered by @supabase/supabase-js.
 * Supports sign-in, sign-up, resend confirmation email, password reset/update,
 * session restoration, and sign-out. Zero mock users or synthetic tokens.
 */
export const authAdapter = {
  isConfigured: isSupabaseAuthConfigured,

  async getSessionWithStatus(): Promise<SessionCheckResult> {
    const supabase = getSupabase();
    if (!supabase) return { session: null, errorKind: 'not_configured' };
    try {
      const { data, error } = await supabase.auth.getSession();
      if (data.session) {
        return { session: mapSession(data.session), errorKind: 'none' };
      }
      if (error) {
        const errorKind = classifySessionRestoreError(error);
        console.warn('[authAdapter.getSessionWithStatus] getSession error:', {
          errorKind,
          name: error.name,
          status: error.status,
          message: error.message,
        });
        return { session: null, errorKind, errorMessage: error.message };
      }
      return { session: null, errorKind: 'none' };
    } catch (err) {
      const errorKind = classifySessionRestoreError(err);
      console.warn('[authAdapter.getSessionWithStatus] unexpected getSession exception:', err);
      return {
        session: null,
        errorKind,
        errorMessage: err instanceof Error ? err.message : 'Session check failed',
      };
    }
  },

  async getCurrentSession(): Promise<AuthUserSession | null> {
    const result = await this.getSessionWithStatus();
    return result.session;
  },

  onAuthStateChange(cb: (session: AuthUserSession | null, event?: string) => void): () => void {
    const supabase = getSupabase();
    if (!supabase) return () => {};
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      cb(session ? mapSession(session) : null, event);
    });
    return () => data.subscription.unsubscribe();
  },

  async signUpWithEmail(params: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<AuthActionResult<{ session: AuthUserSession | null; needsEmailConfirmation: boolean }>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const cleanEmail = normalizeAuthEmail(params.email);
    if (!EMAIL_RE.test(cleanEmail)) {
      return { ok: false, code: 'invalid_email' };
    }

    const cleanUsername = params.username
      .trim()
      .toLowerCase()
      .replace(/^@+/, '')
      .replace(/[^a-z0-9._]/g, '')
      .slice(0, 30)
      .replace(/^[._]+|[._]+$/g, '');
    if (cleanUsername.length < 3 || cleanUsername.length > 30) {
      return {
        ok: false,
        code: 'request_failed',
        message: 'Username must be 3–30 characters (a-z, 0-9, ., _) and start/end with letter or digit',
      };
    }

    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password: params.password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            username: cleanUsername,
            full_name: params.displayName.trim() || cleanUsername,
          },
        },
      });

      if (error) {
        return { ok: false, ...mapAuthError(error) };
      }

      // Supabase anti-enumeration: when email confirmation is ON and the email
      // already exists, signUp returns user with empty identities[] and no session.
      if (
        !data.session &&
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        return { ok: false, code: 'email_exists' };
      }

      if (data.session) {
        return {
          ok: true,
          data: {
            session: mapSession(data.session),
            needsEmailConfirmation: false,
          },
        };
      }

      return {
        ok: true,
        data: {
          session: null,
          needsEmailConfirmation: true,
        },
      };
    } catch (err) {
      return { ok: false, ...mapAuthError(err) };
    }
  },

  async signInWithPassword(
    identifier: string,
    password: string
  ): Promise<AuthActionResult<AuthUserSession>> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const kind = classifyLoginIdentifier(identifier);
    if (kind === 'empty') {
      return { ok: false, code: 'invalid_email' };
    }
    if (kind === 'phone') {
      return { ok: false, code: 'phone_not_supported' };
    }
    if (kind === 'username') {
      return { ok: false, code: 'username_not_supported' };
    }

    const email = normalizeAuthEmail(identifier);

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error || !data.session) {
        return { ok: false, ...mapAuthError(error ?? { code: 'invalid_credentials', message: 'Invalid credentials' }) };
      }

      return { ok: true, data: mapSession(data.session) };
    } catch (err) {
      return { ok: false, ...mapAuthError(err) };
    }
  },

  async resendConfirmationEmail(emailInput: string): Promise<AuthActionResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const email = normalizeAuthEmail(emailInput);
    if (!EMAIL_RE.test(email)) {
      return { ok: false, code: 'invalid_email' };
    }

    try {
      const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
        },
      });
      if (error) return { ok: false, ...mapAuthError(error) };
      return { ok: true };
    } catch (err) {
      return { ok: false, ...mapAuthError(err) };
    }
  },

  async resetPasswordForEmail(identifier: string): Promise<AuthActionResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    const kind = classifyLoginIdentifier(identifier);
    if (kind === 'phone') {
      return { ok: false, code: 'phone_not_supported' };
    }
    if (kind !== 'email') {
      return { ok: false, code: 'username_not_supported' };
    }

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(normalizeAuthEmail(identifier), {
        redirectTo: `${window.location.origin}/reset_password`,
      });
      if (error) return { ok: false, ...mapAuthError(error) };
      return { ok: true };
    } catch (err) {
      return { ok: false, ...mapAuthError(err) };
    }
  },

  async updatePassword(newPassword: string): Promise<AuthActionResult> {
    const supabase = getSupabase();
    if (!supabase) return { ok: false, code: 'backend_not_configured' };

    if (newPassword.length < 6) {
      return { ok: false, code: 'weak_password' };
    }

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { ok: false, ...mapAuthError(error) };
      return { ok: true };
    } catch (err) {
      return { ok: false, ...mapAuthError(err) };
    }
  },

  async signOut(_accessToken?: string | null): Promise<void> {
    const supabase = getSupabase();
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.warn('[authAdapter.signOut] Supabase signOut returned error:', error);
      }
    } catch (err) {
      console.warn('[authAdapter.signOut] Supabase signOut failed:', err);
    }
  },
};
