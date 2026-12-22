import { useCallback, useEffect, useRef, useState } from 'react';
import { FeedRefreshState } from '../store/useAppStore';

interface UsePullToRefreshOptions {
  /** Enable gesture detection (e.g. only on Home route when no modal/drawer is open) */
  enabled: boolean;
  /** Currently executing refresh promise */
  isRefreshing: boolean;
  /** Called synchronously while dragging down at scroll top */
  onPullStateChange: (state: FeedRefreshState, progress: number) => void;
  /** Called once on release past threshold */
  onRefresh: () => Promise<void> | void;
}

const DEADZONE_PX = 10;
const PULL_THRESHOLD_PX = 52;
const MAX_PULL_PX = 74;
const RUBBER_BAND_FACTOR = 135;

function isInteractiveOrMediaTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest(
      'input, textarea, select, [contenteditable="true"], video, audio, [role="dialog"], [data-no-pull-refresh]'
    )
  );
}

function getWindowScrollTop(): number {
  if (typeof window === 'undefined') return 0;
  return Math.max(
    0,
    window.scrollY ||
      document.documentElement.scrollTop ||
      document.body.scrollTop ||
      0
  );
}

/**
 * Mobile touch Pull-to-Refresh gesture tailored for iOS Safari & mobile WebView:
 * - Strict scroll-top check and vertical dominance check so normal scrolling,
 *   horizontal tab swipes, and edge-swipe drawer gestures never accidentally trigger.
 * - Ignores touches originating inside inputs, videos, audio players, or dialogs.
 * - Smooth exponential rubber-band resistance with GPU translate3d offset.
 */
export function usePullToRefresh({
  enabled,
  isRefreshing,
  onPullStateChange,
  onRefresh,
}: UsePullToRefreshOptions) {
  const [pullOffset, setPullOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const trackingRef = useRef(false);
  const pullingRef = useRef(false);
  const armedRef = useRef(false);
  const pullOffsetRef = useRef(0);
  const isRefreshingRef = useRef(isRefreshing);
  const onPullStateChangeRef = useRef(onPullStateChange);
  const onRefreshRef = useRef(onRefresh);

  useEffect(() => {
    isRefreshingRef.current = isRefreshing;
  }, [isRefreshing]);

  useEffect(() => {
    onPullStateChangeRef.current = onPullStateChange;
  }, [onPullStateChange]);

  useEffect(() => {
    onRefreshRef.current = onRefresh;
  }, [onRefresh]);

  const resetPull = useCallback((notifyIdle: boolean) => {
    trackingRef.current = false;
    pullingRef.current = false;
    armedRef.current = false;
    pullOffsetRef.current = 0;
    setIsDragging(false);
    setPullOffset(0);
    if (notifyIdle && !isRefreshingRef.current) {
      onPullStateChangeRef.current('idle', 0);
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !enabled) {
      resetPull(false);
      return;
    }

    const isMobileViewport = () => window.innerWidth < 768;

    const handleTouchStart = (e: TouchEvent) => {
      if (!isMobileViewport() || isRefreshingRef.current) return;
      if (e.touches.length !== 1) return;
      if (getWindowScrollTop() > 1) return;

      const touch = e.touches[0];
      if (!touch) return;
      // Leave left-edge Home swipe strictly to MobileFeedsDrawer
      if (touch.clientX <= 32) return;
      if (isInteractiveOrMediaTarget(e.target)) return;

      startXRef.current = touch.clientX;
      startYRef.current = touch.clientY;
      trackingRef.current = true;
      pullingRef.current = false;
      armedRef.current = false;
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (!trackingRef.current || isRefreshingRef.current) return;
      if (e.touches.length !== 1) {
        resetPull(true);
        return;
      }

      const touch = e.touches[0];
      if (!touch) return;

      const dx = touch.clientX - startXRef.current;
      const dy = touch.clientY - startYRef.current;

      if (!pullingRef.current) {
        // User scrolled away or swiped horizontally / upward — abort immediately
        if (getWindowScrollTop() > 1 || dy < -4) {
          trackingRef.current = false;
          return;
        }
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 0.9) {
          trackingRef.current = false;
          return;
        }
        if (dy < DEADZONE_PX) return;
        if (dy <= Math.abs(dx) * 1.35) {
          trackingRef.current = false;
          return;
        }
        pullingRef.current = true;
        setIsDragging(true);
      }

      if (dy <= 0) {
        pullOffsetRef.current = 0;
        armedRef.current = false;
        setPullOffset(0);
        onPullStateChangeRef.current('idle', 0);
        return;
      }

      if (e.cancelable) {
        e.preventDefault();
      }

      const effectiveDy = Math.max(0, dy - DEADZONE_PX);
      const damped = MAX_PULL_PX * (1 - Math.exp(-effectiveDy / RUBBER_BAND_FACTOR));
      const progress = Math.max(0, Math.min(1, damped / PULL_THRESHOLD_PX));
      const nextArmed = damped >= PULL_THRESHOLD_PX;

      pullOffsetRef.current = damped;
      armedRef.current = nextArmed;
      setPullOffset(damped);
      onPullStateChangeRef.current(nextArmed ? 'armed' : 'pulling', progress);
    };

    const handleTouchEnd = () => {
      if (!trackingRef.current && !pullingRef.current) return;

      const shouldRefresh = pullingRef.current && armedRef.current && !isRefreshingRef.current;
      trackingRef.current = false;
      pullingRef.current = false;
      armedRef.current = false;
      pullOffsetRef.current = 0;
      setIsDragging(false);
      setPullOffset(0);

      if (shouldRefresh) {
        void onRefreshRef.current();
      } else if (!isRefreshingRef.current) {
        onPullStateChangeRef.current('idle', 0);
      }
    };

    const handleTouchCancel = () => {
      resetPull(true);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetPull(true);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: false });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    window.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
      window.removeEventListener('touchcancel', handleTouchCancel);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [enabled, resetPull]);

  return {
    pullOffset,
    isDragging,
  };
}
