import React, { useEffect } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { useAppStore } from '../../store/useAppStore';
import { authAdapter, readPersistedSessionUser } from '../../services/authAdapter';
import { isSupabaseConfigured, syncRealtimeAuth } from '../../services/supabaseClient';

interface AppProvidersProps {
  children: React.ReactNode;
}

const SESSION_RETRY_DELAYS_MS = [600, 1400];

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

export const AppProviders: React.FC<AppProvidersProps> = ({ children }) => {
  const theme = useAppStore((s) => s.theme);
  const locale = useAppStore((s) => s.locale);
  const hydrateForSession = useAppStore((s) => s.hydrateForSession);
  const signOutSession = useAppStore((s) => s.signOutSession);
  const setAuthHydrated = useAppStore((s) => s.setAuthHydrated);
  const setPasswordRecovery = useAppStore((s) => s.setPasswordRecovery);
  const markSignedOutUnauthenticated = useAppStore((s) => s.markSignedOutUnauthenticated);
  const setRealtimeStatus = useAppStore((s) => s.setRealtimeStatus);
  const reconnectRealtime = useAppStore((s) => s.reconnectRealtime);

  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const isDark = theme === 'dark' || (theme === 'system' && media.matches);
      root.classList.toggle('dark', isDark);
    };

    applyTheme();

    if (theme === 'system') {
      media.addEventListener('change', applyTheme);
      return () => media.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Single authoritative Supabase Auth bootstrap + listener for the entire application.
  // Guarantees:
  //   1. No premature redirect to /login while Supabase checks persisted session.
  //   2. No competing auth listeners or duplicate hydration storms.
  //   3. Temporary network errors during token refresh NEVER wipe a persisted session.
  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setAuthHydrated(true);
      return undefined;
    }

    let mounted = true;

    // Register the single global onAuthStateChange subscriber first so we never miss
    // an auth event fired during initialization or URL callback processing.
    const unsubscribe = authAdapter.onAuthStateChange((session, event) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setPasswordRecovery(true);
        setAuthHydrated(true);
        return;
      }

      // ONLY an explicit SIGNED_OUT event clears the active session.
      // Never wipe session on INITIAL_SESSION(null) or transient TOKEN_REFRESHED failures.
      if (event === 'SIGNED_OUT') {
        if (useAppStore.getState().currentUserId || useAppStore.getState().authSessionState !== 'signed_out') {
          signOutSession();
        }
        return;
      }

      if (!session) {
        return;
      }

      const state = useAppStore.getState();
      syncRealtimeAuth(session.accessToken);

      if (event === 'TOKEN_REFRESHED' && state.currentUserId === session.id) {
        state.enterSession({ accessToken: session.accessToken, connected: true });
        if (state.realtimeStatus === 'error' || state.realtimeStatus === 'offline') {
          reconnectRealtime({ resetBackoff: true, accessToken: session.accessToken, force: true });
        }
        return;
      }

      if (state.currentUserId !== session.id || !state.isBackendConnected) {
        void hydrateForSession(session);
      } else {
        state.enterSession({ accessToken: session.accessToken, connected: true });
      }
    });

    const initializeAuth = async () => {
      let check = await authAdapter.getSessionWithStatus();

      // Retry transient network errors during F5 token refresh before concluding
      for (let i = 0; i < SESSION_RETRY_DELAYS_MS.length && mounted; i++) {
        if (check.session || check.errorKind !== 'network') break;
        await waitMs(SESSION_RETRY_DELAYS_MS[i]);
        if (!mounted) return;
        check = await authAdapter.getSessionWithStatus();
      }

      if (!mounted) return;

      if (check.session) {
        syncRealtimeAuth(check.session.accessToken);
        void hydrateForSession(check.session);
        return;
      }

      // If Supabase returned a transient network error while a valid persisted session
      // still exists in Supabase's own storage, preserve the user's authenticated route
      // instead of kicking them to /login. Full backend hydration resumes on 'online'.
      if (check.errorKind === 'network') {
        const persisted = readPersistedSessionUser();
        if (persisted) {
          console.warn(
            '[AppProviders] Preserving persisted session during temporary network outage; will resync when online.'
          );
          const state = useAppStore.getState();
          const existingProfile = state.users.find((u) => u.id === persisted.id);
          state.enterSession({
            accessToken: persisted.accessToken || null,
            connected: false,
            userProfile: existingProfile ?? {
              id: persisted.id,
              username: persisted.username,
              displayName: persisted.displayName,
              bio: '',
              avatarImage: persisted.avatarUrl,
              followersCount: 0,
              followingCount: 0,
              isFollowing: false,
              topics: [],
              joinedDate: '',
            },
          });
          setRealtimeStatus('offline');
          return;
        }
      }

      // Confirmed no valid session exists
      if (check.errorKind === 'auth_invalid' && useAppStore.getState().currentUserId) {
        signOutSession();
        return;
      }

      markSignedOutUnauthenticated();
    };

    void initializeAuth();

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [
    hydrateForSession,
    signOutSession,
    setAuthHydrated,
    setPasswordRecovery,
    markSignedOutUnauthenticated,
    setRealtimeStatus,
    reconnectRealtime,
  ]);

  // Session & Realtime recovery on network restore & tab returning from background
  useEffect(() => {
    if (!isSupabaseConfigured()) return undefined;

    const recoverSessionAndRealtime = async () => {
      const state = useAppStore.getState();
      if (!state.currentUserId) return;

      const check = await authAdapter.getSessionWithStatus();
      if (check.session) {
        syncRealtimeAuth(check.session.accessToken);
        const latest = useAppStore.getState();
        if (!latest.isBackendConnected || latest.currentUserId !== check.session.id) {
          void hydrateForSession(check.session, { force: true });
          return;
        }
        latest.enterSession({ accessToken: check.session.accessToken, connected: true });
        if (
          latest.realtimeStatus === 'error' ||
          latest.realtimeStatus === 'reconnecting' ||
          latest.realtimeStatus === 'offline'
        ) {
          reconnectRealtime({
            resetBackoff: true,
            accessToken: check.session.accessToken,
            force: true,
          });
        }
      } else if (check.errorKind === 'auth_invalid') {
        signOutSession();
      }
    };

    const handleOffline = () => {
      if (useAppStore.getState().currentUserId) {
        setRealtimeStatus('offline');
      }
    };

    const handleOnline = () => {
      void recoverSessionAndRealtime();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      void recoverSessionAndRealtime();
    };

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [hydrateForSession, signOutSession, setRealtimeStatus, reconnectRealtime]);

  return <BrowserRouter>{children}</BrowserRouter>;
};
