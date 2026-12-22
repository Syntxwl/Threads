import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

/**
 * Unified Supabase Client (Auth, Database/PostgREST, Storage, Realtime).
 * Reads ONLY public Vite variables (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY).
 * Zero hardcoded secrets, zero privileged server keys in client code.
 */

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export type SupabaseRequestErrorCode =
  | 'backend_not_configured'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'payload_too_large'
  | 'rate_limited'
  | 'validation_error'
  | 'network_error'
  | 'request_failed';

export interface SupabaseRequestResult<T> {
  ok: boolean;
  data?: T;
  status?: number;
  code?: SupabaseRequestErrorCode;
  message?: string;
}

export function getSupabaseConfig(): SupabaseConfig | null {
  const env = (import.meta as { env?: Record<string, string | undefined> }).env;
  const url = env?.VITE_SUPABASE_URL?.trim();
  const anonKey = env?.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  if (!/^https?:\/\//i.test(url)) return null;
  return { url: url.replace(/\/+$/, ''), anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export const SUPABASE_AUTH_STORAGE_KEY = 'threads_supabase_auth';

const REALTIME_BACKOFF_STEPS_MS = [1000, 2000, 5000, 10000, 20000, 30000];

interface SupabaseGlobalSingleton {
  client: SupabaseClient<Database>;
  url: string;
  anonKey: string;
}

const memoryFallbackStorage = new Map<string, string>();
let warnedStorageUnavailable = false;

/**
 * Safe browser storage wrapper around window.localStorage.
 * Uses native localStorage for full cross-reload & cross-session Supabase Auth persistence,
 * falling back to memory only if localStorage throws SecurityError in restricted environments.
 */
function createSafeAuthStorage() {
  return {
    getItem(key: string): string | null {
      if (typeof window === 'undefined') return memoryFallbackStorage.get(key) ?? null;
      try {
        return window.localStorage.getItem(key);
      } catch (err) {
        if (!warnedStorageUnavailable) {
          warnedStorageUnavailable = true;
          console.warn('[supabaseClient] localStorage unavailable for getItem; using memory fallback:', err);
        }
        return memoryFallbackStorage.get(key) ?? null;
      }
    },
    setItem(key: string, value: string): void {
      if (typeof window === 'undefined') {
        memoryFallbackStorage.set(key, value);
        return;
      }
      try {
        window.localStorage.setItem(key, value);
      } catch (err) {
        if (!warnedStorageUnavailable) {
          warnedStorageUnavailable = true;
          console.warn('[supabaseClient] localStorage unavailable for setItem; using memory fallback:', err);
        }
        memoryFallbackStorage.set(key, value);
      }
    },
    removeItem(key: string): void {
      memoryFallbackStorage.delete(key);
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.removeItem(key);
      } catch (err) {
        if (!warnedStorageUnavailable) {
          warnedStorageUnavailable = true;
          console.warn('[supabaseClient] localStorage unavailable for removeItem:', err);
        }
      }
    },
  };
}

/**
 * Read-only inspection of Supabase's persisted session entry in storage.
 * Used ONLY to prevent false sign-outs during transient offline/network errors on page reload
 * when Supabase Auth still holds a valid refresh token.
 */
export function readPersistedSupabaseSession(): {
  access_token?: string;
  refresh_token?: string;
  user?: {
    id?: string;
    email?: string;
    email_confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
  };
} | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SUPABASE_AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    // Supabase JS v2 stores session directly at root ({ access_token, refresh_token, user })
    const candidate =
      (parsed.currentSession && typeof parsed.currentSession === 'object'
        ? (parsed.currentSession as Record<string, unknown>)
        : parsed) ?? null;
    if (!candidate) return null;
    const user = candidate.user as Record<string, unknown> | undefined;
    const refreshToken = typeof candidate.refresh_token === 'string' ? candidate.refresh_token : undefined;
    if (!user || typeof user.id !== 'string' || !refreshToken) return null;
    return {
      access_token: typeof candidate.access_token === 'string' ? candidate.access_token : undefined,
      refresh_token: refreshToken,
      user: {
        id: user.id,
        email: typeof user.email === 'string' ? user.email : undefined,
        email_confirmed_at:
          typeof user.email_confirmed_at === 'string' ? user.email_confirmed_at : null,
        user_metadata:
          user.user_metadata && typeof user.user_metadata === 'object'
            ? (user.user_metadata as Record<string, unknown>)
            : undefined,
      },
    };
  } catch (err) {
    console.warn('[supabaseClient] Failed to inspect persisted session:', err);
    return null;
  }
}

let cachedClient: SupabaseClient<Database> | null = null;
let cachedUrl = '';
let cachedAnonKey = '';

/**
 * Returns the single shared typed Supabase JS client across the entire app,
 * cached on both module scope and globalThis so re-renders or HMR never spawn
 * competing GoTrueClient instances or duplicate auth listeners.
 */
export function getSupabase(): SupabaseClient<Database> | null {
  const config = getSupabaseConfig();
  if (!config) return null;

  const g = globalThis as typeof globalThis & { __threadsSupabase?: SupabaseGlobalSingleton };
  if (g.__threadsSupabase && g.__threadsSupabase.url === config.url && g.__threadsSupabase.anonKey === config.anonKey) {
    cachedClient = g.__threadsSupabase.client;
    cachedUrl = config.url;
    cachedAnonKey = config.anonKey;
    return cachedClient;
  }

  if (!cachedClient || cachedUrl !== config.url || cachedAnonKey !== config.anonKey) {
    cachedClient = createClient<Database>(config.url, config.anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: SUPABASE_AUTH_STORAGE_KEY,
        storage: createSafeAuthStorage(),
      },
      realtime: {
        heartbeatIntervalMs: 25000,
        timeout: 20000,
        reconnectAfterMs: (tries: number) =>
          REALTIME_BACKOFF_STEPS_MS[Math.min(Math.max(0, tries - 1), REALTIME_BACKOFF_STEPS_MS.length - 1)] ?? 30000,
        params: {
          eventsPerSecond: 10,
        },
      },
    });
    cachedUrl = config.url;
    cachedAnonKey = config.anonKey;
    g.__threadsSupabase = {
      client: cachedClient,
      url: config.url,
      anonKey: config.anonKey,
    };
  }

  return cachedClient;
}

/**
 * Synchronizes the current user's JWT with the Supabase Realtime WebSocket client
 * so postgres_changes subscriptions pass RLS checks instead of failing with 1006 / CHANNEL_ERROR.
 */
export function syncRealtimeAuth(accessToken?: string | null): void {
  const supabase = getSupabase();
  if (!supabase) return;
  try {
    const token = accessToken?.trim();
    if (token) {
      void supabase.realtime.setAuth(token);
    } else {
      void supabase.realtime.setAuth();
    }
  } catch (err) {
    console.warn('[supabaseClient] realtime.setAuth failed:', err);
  }
}

export function mapHttpStatusToCode(status?: number): SupabaseRequestErrorCode {
  switch (status) {
    case 400:
      return 'validation_error';
    case 401:
      return 'unauthorized';
    case 403:
      return 'forbidden';
    case 404:
      return 'not_found';
    case 409:
      return 'conflict';
    case 413:
      return 'payload_too_large';
    case 429:
      return 'rate_limited';
    default:
      return 'request_failed';
  }
}

export function formatSupabaseError(
  error: unknown,
  fallback = 'Request failed'
): { code: SupabaseRequestErrorCode; message: string } {
  if (!error || typeof error !== 'object') {
    return { code: 'request_failed', message: fallback };
  }

  const e = error as {
    message?: string;
    code?: string;
    status?: number;
    statusCode?: string | number;
    details?: string;
  };

  const rawMsg = typeof e.message === 'string' && e.message.trim() ? e.message.trim() : fallback;
  const numericStatus =
    typeof e.status === 'number'
      ? e.status
      : typeof e.statusCode === 'number'
        ? e.statusCode
        : typeof e.statusCode === 'string' && /^\d+$/.test(e.statusCode)
          ? Number(e.statusCode)
          : undefined;

  if (e.code === '23505' || numericStatus === 409) {
    return { code: 'conflict', message: rawMsg };
  }
  if (
    e.code === '42501' ||
    numericStatus === 403 ||
    /permission denied|row-level security|insufficient privilege/i.test(rawMsg)
  ) {
    return { code: 'forbidden', message: rawMsg };
  }
  if (e.code === 'PGRST116' || numericStatus === 404) {
    return { code: 'not_found', message: rawMsg };
  }
  if (numericStatus === 401) {
    return { code: 'unauthorized', message: rawMsg };
  }
  if (numericStatus === 413 || /size|too large|exceed/i.test(rawMsg)) {
    return { code: 'payload_too_large', message: rawMsg };
  }
  if (numericStatus === 429 || /rate limit|too many/i.test(rawMsg)) {
    return { code: 'rate_limited', message: rawMsg };
  }
  if (numericStatus === 400 || e.code === '23514' || e.code === '22P02') {
    return { code: 'validation_error', message: rawMsg };
  }
  if (/failed to fetch|network/i.test(rawMsg)) {
    return { code: 'network_error', message: rawMsg };
  }

  return { code: mapHttpStatusToCode(numericStatus), message: rawMsg };
}

export function buildSupabaseHeaders(
  anonKey: string,
  accessToken?: string | null,
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: anonKey,
    Accept: 'application/json',
    ...extra,
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

/**
 * Safe timeout-bounded REST/RPC request against Supabase PostgREST.
 * Preserved for lightweight compatibility & Node/tsx checks.
 */
export async function supabaseRestRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    accessToken?: string | null;
    body?: unknown;
    headers?: Record<string, string>;
    timeoutMs?: number;
  } = {}
): Promise<SupabaseRequestResult<T>> {
  const config = getSupabaseConfig();
  if (!config) {
    return { ok: false, code: 'backend_not_configured' };
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? 12000;
  const controller = new AbortController();
  const setTimer = typeof globalThis.setTimeout === 'function' ? globalThis.setTimeout : undefined;
  const clearTimer = typeof globalThis.clearTimeout === 'function' ? globalThis.clearTimeout : undefined;
  const timerId = setTimer ? setTimer(() => controller.abort(), timeoutMs) : undefined;

  try {
    const extraHeaders: Record<string, string> = { ...options.headers };
    if (options.body !== undefined && !extraHeaders['Content-Type']) {
      extraHeaders['Content-Type'] = 'application/json';
    }

    const response = await fetch(`${config.url}${normalizedPath}`, {
      method,
      headers: buildSupabaseHeaders(config.anonKey, options.accessToken, extraHeaders),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });

    if (!response.ok) {
      const errBody = (await response.json().catch(() => null)) as {
        message?: string;
        hint?: string;
        error_description?: string;
      } | null;
      return {
        ok: false,
        status: response.status,
        code: mapHttpStatusToCode(response.status),
        message: errBody?.message || errBody?.error_description || `HTTP ${response.status}`,
      };
    }

    if (response.status === 204) {
      return { ok: true, status: 204 };
    }

    const text = await response.text();
    if (!text) {
      return { ok: true, status: response.status };
    }

    const parsed = JSON.parse(text) as T;
    return { ok: true, status: response.status, data: parsed };
  } catch {
    return { ok: false, code: 'network_error' };
  } finally {
    if (clearTimer && timerId !== undefined) {
      clearTimer(timerId);
    }
  }
}

export const supabaseClient = {
  getConfig: getSupabaseConfig,
  isConfigured: isSupabaseConfigured,
  getClient: getSupabase,
  request: supabaseRestRequest,

  rpc<T>(fnName: string, args: Record<string, unknown>, accessToken?: string | null) {
    return supabaseRestRequest<T>(`/rest/v1/rpc/${encodeURIComponent(fnName)}`, {
      method: 'POST',
      body: args,
      accessToken,
    });
  },
};
