import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ThreadsWordmark } from '../icons/ThreadsWordmark';
import { useAppStore } from '../../store/useAppStore';

/**
 * Clean Meta infinity symbol used strictly beneath "from" on the Threads launch screen.
 */
const MetaLoopMark: React.FC<{ className?: string }> = ({ className = '' }) => (
  <svg
    width="24"
    height="16"
    viewBox="0 0 36 22"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`block shrink-0 ${className}`}
  >
    <path
      d="M5.6 18.2C3.5 18.2 2.1 16.6 2.1 13.7C2.1 9.1 5.6 3.8 9.8 3.8C12.4 3.8 14.5 5.4 17.5 10.1L18.1 11.1C19.6 8.6 22.4 3.8 26.2 3.8C30.4 3.8 33.9 9.1 33.9 13.7C33.9 16.6 32.5 18.2 30.4 18.2C27.9 18.2 26.1 16.4 23.4 12.1L21.9 9.7L20.7 7.8C19.8 6.4 18.9 5.5 18 5.5C17.1 5.5 16.2 6.4 15.3 7.8L14.1 9.7L12.6 12.1C9.9 16.4 8.1 18.2 5.6 18.2ZM9.8 5.8C6.8 5.8 4.2 10 4.2 13.7C4.2 15.3 4.8 16.2 5.7 16.2C7 16.2 8.2 14.9 10.9 10.7L13.1 7.2C11.9 6.3 10.9 5.8 9.8 5.8ZM22.9 7.2L25.1 10.7C27.8 14.9 29 16.2 30.3 16.2C31.2 16.2 31.8 15.3 31.8 13.7C31.8 10 29.2 5.8 26.2 5.8C25.1 5.8 24.1 6.3 22.9 7.2Z"
      fill="currentColor"
    />
  </svg>
);

const WIPE_CURTAIN_GRADIENT =
  'linear-gradient(102deg, transparent 0%, rgba(0, 0, 0, 0.92) 12%, #000000 24%, #000000 100%)';

/**
 * Exact iOS Threads Launch / Splash Screen matching ScreenRecording_12-22-2026_16-15-41_1:
 * - Pure deep #000000 black background respecting iOS status bar & Home Indicator safe areas
 * - Centered white horizontal @threads wordmark (no box, no glow, no gradients, no extra text)
 * - Bottom "from" + white Meta loop attribution
 * - Zero artificial delays: visible ONLY while Supabase restores/checks auth session
 *   or during explicit login / account-switch transitions
 * - On exit, performs the signature right-to-left wordmark wipe-out dissolve into the live app shell
 */
export const AuthSplashOverlay: React.FC = () => {
  const authHydrated = useAppStore((s) => s.authHydrated);
  const authSessionState = useAppStore((s) => s.authSessionState);
  const isSplashVisible = useAppStore((s) => s.isSplashVisible);
  const prefersReducedMotion = useReducedMotion();

  const shouldShow = !authHydrated || authSessionState === 'loading' || isSplashVisible;
  const [rendered, setRendered] = useState(shouldShow);
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    if (shouldShow) {
      setRendered(true);
      setIsExiting(false);
      return undefined;
    }

    if (!rendered) return undefined;

    setIsExiting(true);
    const duration = prefersReducedMotion ? 140 : 380;
    const timer = window.setTimeout(() => {
      setRendered(false);
      setIsExiting(false);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [shouldShow, rendered, prefersReducedMotion]);

  return (
    <AnimatePresence>
      {rendered && (
        <motion.div
          key="threads-ios-launch-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: isExiting ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{
            duration: isExiting ? (prefersReducedMotion ? 0.14 : 0.28) : 0.18,
            delay: isExiting && !prefersReducedMotion ? 0.1 : 0,
            ease: [0.22, 1, 0.36, 1],
          }}
          className={`fixed inset-0 z-[120] bg-black text-white flex flex-col items-center justify-center select-none ${
            isExiting ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}
          aria-busy={shouldShow ? 'true' : undefined}
          aria-label="Threads"
        >
          {/* Centered white horizontal @threads wordmark with right-to-left wipe exit */}
          <div className="relative inline-flex items-center justify-center overflow-hidden px-1 py-1 text-white [--foreground:#ffffff]">
            <ThreadsWordmark height={38} className="!text-white" />
            {!prefersReducedMotion && (
              <motion.div
                aria-hidden="true"
                initial={{ x: '102%' }}
                animate={{ x: isExiting ? '-42%' : '102%' }}
                transition={{
                  duration: isExiting ? 0.26 : 0,
                  ease: [0.4, 0, 0.2, 1],
                }}
                className="pointer-events-none absolute inset-y-[-6px] left-0 w-[150%]"
                style={{ background: WIPE_CURTAIN_GRADIENT }}
              />
            )}
          </div>

          {/* Bottom "from Meta" attribution respecting iOS Home Indicator safe area */}
          <motion.div
            initial={{ opacity: 1 }}
            animate={{ opacity: isExiting ? 0 : 1 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="fixed inset-x-0 bottom-[max(26px,env(safe-area-inset-bottom,0px))] flex flex-col items-center gap-[4px] pointer-events-none"
          >
            <span className="text-[13px] font-normal leading-none text-[#8e8e93] tracking-[0.01em]">
              from
            </span>
            <div className="inline-flex items-center gap-[5px] text-white">
              <MetaLoopMark />
              <span
                className="text-[17px] font-medium leading-none tracking-[-0.015em]"
                style={{
                  fontFamily:
                    "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Manrope', 'Segoe UI', sans-serif",
                }}
              >
                Meta
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
