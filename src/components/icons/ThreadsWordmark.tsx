import React, { useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import { FeedRefreshState } from '../../store/useAppStore';

interface ThreadsWordmarkProps {
  /** Height of the Threads spiral symbol in pixels */
  height?: number;
  /** Render only the transparent spiral symbol (no square box) when collapsed */
  iconOnly?: boolean;
  className?: string;
  /** Optional refresh animation state matching original Threads pull-to-refresh video */
  refreshState?: FeedRefreshState;
  /** Pull progress 0..1 while user drags downward at top of feed */
  pullProgress?: number;
  /** Increments on each refresh trigger so the trace sequence starts cleanly from frame 0 */
  refreshCycle?: number;
}

const THREADS_SPIRAL_PATH =
  'M17.2 12.1C17.1 12.05 17 12 16.9 11.96C16.7 8.48 14.82 6.5 11.75 6.48H11.68C9.85 6.48 8.33 7.26 7.42 8.64L9.28 9.91C10.05 8.74 11.24 8.5 11.7 8.5C11.73 8.5 11.75 8.5 11.77 8.5C12.82 8.51 13.62 8.82 14.12 9.42C14.48 9.86 14.72 10.46 14.84 11.21C13.94 11.06 12.96 11.02 11.92 11.08C8.96 11.25 7.05 12.97 7.18 15.38C7.25 16.61 7.86 17.67 8.9 18.37C9.78 18.96 10.92 19.25 12.1 19.18C13.66 19.09 14.88 18.5 15.73 17.43C16.37 16.62 16.77 15.57 16.95 14.27C17.69 14.72 18.23 15.32 18.53 16.05C19.04 17.27 19.07 19.27 17.46 20.88C16.05 22.29 14.34 22.9 11.78 22.92C8.93 22.9 6.76 21.98 5.34 20.19C4.01 18.51 3.32 16.09 3.29 13C3.32 9.91 4.01 7.49 5.34 5.81C6.76 4.02 8.93 3.1 11.78 3.08C14.65 3.1 16.85 4.03 18.32 5.84C19.05 6.74 19.6 7.86 19.96 9.15L22.14 8.57C21.7 6.97 21.01 5.58 20.06 4.41C18.14 2.04 15.36 0.82 11.79 0.8H11.77C8.21 0.82 5.47 2.04 3.6 4.4C1.94 6.49 1.07 9.38 1.04 12.99V13.01C1.07 16.62 1.94 19.51 3.6 21.6C5.47 23.96 8.21 25.18 11.77 25.2H11.79C14.95 25.18 17.21 24.34 19.06 22.5C21.48 20.08 21.41 17.07 20.61 15.19C20.04 13.84 18.93 12.75 17.2 12.1ZM12.01 16.95C10.7 17.02 9.34 16.43 9.27 15.27C9.22 14.41 9.89 13.45 11.88 13.34C12.14 13.32 12.4 13.31 12.66 13.31C13.45 13.31 14.19 13.39 14.87 13.54C14.62 16.68 13.15 16.88 12.01 16.95Z';

// Single continuous centerline tracing inner loop (counter-clockwise) -> outer loop -> upper-right tail
// Matches ScreenRecording_12-21-2026_12-48-42_1 frames 60..71 (2.00s..2.37s)
const SPIRAL_MASK_STROKE_PATH =
  'M 14.8 11.8 C 14.4 8.9 13.3 7.5 11.7 7.5 C 9.8 7.5 8.5 8.4 7.9 9.7 M 15.6 12.4 C 14.0 12.0 11.2 11.9 9.5 12.7 C 7.9 13.5 7.9 16.2 9.5 17.4 C 11.1 18.5 13.6 18.2 14.9 16.7 C 15.9 15.6 16.1 13.8 15.7 12.2 C 17.8 13.1 19.6 14.8 19.7 17.4 C 19.8 20.8 16.8 24.0 11.8 24.05 C 6.2 24.05 2.15 20.2 2.15 13.0 C 2.15 5.8 6.2 1.95 11.8 1.95 C 16.7 1.95 19.7 4.7 21.1 8.9';

// Exact continuous timeline derived from reference video (30fps):
// Dim/bounce settle: 0..160ms, Spiral draw: 160..530ms (370ms), Wordmark sweep: 530..1430ms (900ms)
const DIM_OPACITY = 0.24;
const PRE_HOLD_MS = 160;
const SPIRAL_DURATION_MS = 370;
const TEXT_DURATION_MS = 900;
const TRACE_END_MS = PRE_HOLD_MS + SPIRAL_DURATION_MS + TEXT_DURATION_MS; // 1430ms
const LOOP_HOLD_MS = 150;
const LOOP_FADE_MS = 170;
const FULL_LOOP_MS = TRACE_END_MS + LOOP_HOLD_MS + LOOP_FADE_MS; // 1750ms

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/**
 * Exact frame-matched letter pacing for italic "threads" sweep (frames 72..99):
 * smooth continuous left-to-right flow mirroring t -> h -> r -> e -> a -> d -> s timing.
 */
function sampleWordmarkSweep(rawProgress: number): number {
  const p = Math.max(0, Math.min(1, rawProgress));
  const quad = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
  return quad * 0.52 + p * 0.48;
}

/**
 * Official horizontal Threads header logo matching IMAGE 2 and pull-to-refresh video:
 * - Pure vector Threads spiral symbol + italic "threads" wordmark.
 * - Strictly transparent background with zero square container, border, shadow, or glow.
 * - Automatically adapts to Dark (#FFFFFF) and Light (#0A0A0A) themes via currentColor.
 * - When refreshing, dims cleanly to 0.24, draws the exact @ spiral via SVG stroke mask,
 *   then sweeps the italic "threads" wordmark left-to-right in pure crisp currentColor.
 */
export const ThreadsWordmark: React.FC<ThreadsWordmarkProps> = ({
  height = 24,
  iconOnly = false,
  className = '',
  refreshState = 'idle',
  pullProgress = 0,
  refreshCycle = 0,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const maskId = `threads-spiral-mask-${useId().replace(/:/g, '')}`;

  const rootRef = useRef<HTMLSpanElement>(null);
  const baseOpacityRef = useRef<SVGPathElement>(null);
  const maskPathRef = useRef<SVGPathElement>(null);
  const brightSpiralRef = useRef<SVGSVGElement>(null);
  const baseTextRef = useRef<HTMLSpanElement>(null);
  const brightTextRef = useRef<HTMLSpanElement>(null);
  const refreshStateRef = useRef<FeedRefreshState>(refreshState);

  useEffect(() => {
    refreshStateRef.current = refreshState;
  }, [refreshState]);

  const iconWidth = Math.round(height * (23 / 25));
  const fontSize = Math.round(height * 0.94);
  const gap = Math.max(5, Math.round(height * 0.25));

  const isPulling = refreshState === 'pulling' || refreshState === 'armed';
  const isRefreshing = refreshState === 'refreshing';
  const [holdingTrace, setHoldingTrace] = useState(isRefreshing);

  useEffect(() => {
    if (isRefreshing) {
      setHoldingTrace(true);
    }
  }, [isRefreshing, refreshCycle]);

  const showTrace = isRefreshing || holdingTrace;
  const showAnimatedLayers = isPulling || showTrace;

  // Effect 1: smooth dim progression while user drags downward (inactive while trace plays)
  useEffect(() => {
    if (showTrace) return;
    const root = rootRef.current;
    const baseSpiral = baseOpacityRef.current;
    const maskPath = maskPathRef.current;
    const brightText = brightTextRef.current;
    const baseText = baseTextRef.current;
    if (!root || !baseSpiral || !maskPath) return;

    root.style.transform = '';
    if (isPulling) {
      const clamped = Math.max(0, Math.min(1, pullProgress));
      const dimVal = 1 - clamped * (1 - DIM_OPACITY);
      baseSpiral.style.opacity = `${dimVal.toFixed(3)}`;
      if (baseText) baseText.style.opacity = `${dimVal.toFixed(3)}`;
      maskPath.style.strokeDashoffset = '100';
      if (brightText) {
        brightText.style.webkitMaskImage = 'none';
        brightText.style.maskImage = 'none';
        brightText.style.opacity = '0';
      }
    } else {
      baseSpiral.style.opacity = '1';
      if (baseText) baseText.style.opacity = '1';
      maskPath.style.strokeDashoffset = '0';
      if (brightText) {
        brightText.style.webkitMaskImage = 'none';
        brightText.style.maskImage = 'none';
        brightText.style.opacity = '1';
      }
    }
  }, [showTrace, isPulling, pullProgress]);

  // Effect 2: rAF trace timeline keyed strictly on showTrace + refreshCycle (never restarts mid-cycle)
  useEffect(() => {
    if (!showTrace) return;
    const root = rootRef.current;
    const baseSpiral = baseOpacityRef.current;
    const maskPath = maskPathRef.current;
    const brightText = brightTextRef.current;
    const baseText = baseTextRef.current;

    if (!root || !baseSpiral || !maskPath) return;

    // Reduced-motion calm fallback: gentle opacity transition without SVG drawing or bounce
    if (prefersReducedMotion) {
      let raf = 0;
      const start = performance.now();
      baseSpiral.style.opacity = `${DIM_OPACITY}`;
      if (baseText) baseText.style.opacity = `${DIM_OPACITY}`;
      maskPath.style.strokeDashoffset = '0';
      if (brightText) {
        brightText.style.webkitMaskImage = 'none';
        brightText.style.maskImage = 'none';
        brightText.style.opacity = '0.55';
      }

      const tickReduced = (now: number) => {
        if (refreshStateRef.current !== 'refreshing') {
          baseSpiral.style.opacity = '1';
          if (baseText) baseText.style.opacity = '1';
          if (brightText) brightText.style.opacity = '1';
          setHoldingTrace(false);
          return;
        }
        const phase = ((now - start) % 1200) / 1200;
        const pulse = 0.45 + 0.55 * (0.5 - 0.5 * Math.cos(phase * Math.PI * 2));
        baseSpiral.style.opacity = `${pulse.toFixed(3)}`;
        if (baseText) baseText.style.opacity = `${pulse.toFixed(3)}`;
        raf = window.requestAnimationFrame(tickReduced);
      };

      raf = window.requestAnimationFrame(tickReduced);
      return () => window.cancelAnimationFrame(raf);
    }

    // Full reference animation: subtle release bounce -> exact spiral stroke -> italic left-to-right wordmark reveal
    let rafId = 0;
    const cycleStartRef = { t: performance.now() };
    let firstCycle = true;

    const applyFrame = (elapsed: number, activeStillRefreshing: boolean) => {
      // Subtle release scale bounce strictly on first entry (matches video frames 49..54)
      if (firstCycle && elapsed < 240) {
        const bp = elapsed / 240;
        const scale = 1 + 0.055 * Math.sin(bp * Math.PI);
        root.style.transform = `scale(${scale.toFixed(4)})`;
      } else {
        root.style.transform = '';
      }

      // Loop fade phase on slow connections (1580..1750ms)
      if (elapsed > TRACE_END_MS + LOOP_HOLD_MS) {
        if (!activeStillRefreshing) {
          baseSpiral.style.opacity = '1';
          if (baseText) baseText.style.opacity = '1';
          maskPath.style.strokeDashoffset = '0';
          if (brightText) {
            brightText.style.webkitMaskImage = 'none';
            brightText.style.maskImage = 'none';
            brightText.style.opacity = '1';
          }
          return true;
        }
        const fadeT = (elapsed - (TRACE_END_MS + LOOP_HOLD_MS)) / LOOP_FADE_MS;
        const op = 1 - easeInOutCubic(fadeT) * (1 - DIM_OPACITY);
        baseSpiral.style.opacity = `${DIM_OPACITY}`;
        if (baseText) baseText.style.opacity = `${DIM_OPACITY}`;
        maskPath.style.strokeDashoffset = '0';
        if (brightSpiralRef.current) brightSpiralRef.current.style.opacity = `${op.toFixed(3)}`;
        if (brightText) {
          brightText.style.webkitMaskImage = 'none';
          brightText.style.maskImage = 'none';
          brightText.style.opacity = `${op.toFixed(3)}`;
        }
        return false;
      }

      baseSpiral.style.opacity = `${DIM_OPACITY}`;
      if (baseText) baseText.style.opacity = `${DIM_OPACITY}`;
      if (brightSpiralRef.current) brightSpiralRef.current.style.opacity = '1';

      // Phase 1: @ spiral stroke trace (inner arch -> outer loop -> tail)
      if (elapsed < PRE_HOLD_MS) {
        maskPath.style.strokeDashoffset = '100';
        if (brightText) brightText.style.opacity = '0';
        return false;
      }

      const spiralRaw = (elapsed - PRE_HOLD_MS) / SPIRAL_DURATION_MS;
      const spiralP = Math.max(0, Math.min(1, spiralRaw));
      const spiralEased = easeInOutCubic(spiralP * 0.92 + 0.08 * spiralP);
      maskPath.style.strokeDashoffset = `${((1 - spiralEased) * 100).toFixed(2)}`;

      // Phase 2: italic "threads" skewed left-to-right wipe directly following spiral completion
      if (brightText) {
        if (elapsed < PRE_HOLD_MS + SPIRAL_DURATION_MS) {
          brightText.style.opacity = '0';
        } else if (elapsed < TRACE_END_MS) {
          const textRaw = (elapsed - (PRE_HOLD_MS + SPIRAL_DURATION_MS)) / TEXT_DURATION_MS;
          const sweep = sampleWordmarkSweep(textRaw);
          const lead = sweep * 116; // extends cleanly past 100% due to 102deg italic tilt
          const feather = 11;
          const grad = `linear-gradient(102deg, #000 ${Math.max(0, lead - feather).toFixed(2)}%, transparent ${lead.toFixed(2)}%)`;
          brightText.style.opacity = '1';
          brightText.style.webkitMaskImage = grad;
          brightText.style.maskImage = grad;
        } else {
          brightText.style.opacity = '1';
          brightText.style.webkitMaskImage = 'none';
          brightText.style.maskImage = 'none';
        }
      }

      return elapsed >= TRACE_END_MS && !activeStillRefreshing;
    };

    const tick = (now: number) => {
      const elapsed = now - cycleStartRef.t;
      const active = refreshStateRef.current === 'refreshing';

      if (elapsed >= FULL_LOOP_MS) {
        if (!active) {
          applyFrame(TRACE_END_MS, false);
          setHoldingTrace(false);
          return;
        }
        firstCycle = false;
        cycleStartRef.t = now;
        applyFrame(0, true);
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const done = applyFrame(elapsed, active);
      if (done) {
        setHoldingTrace(false);
        return;
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      root.style.transform = '';
      if (brightSpiralRef.current) brightSpiralRef.current.style.opacity = '1';
    };
  }, [showTrace, refreshCycle, prefersReducedMotion]);

  // Keep static markup ultra-light when idle (LeftSidebar & default resting state)
  if (!showAnimatedLayers) {
    return (
      <span
        className={`inline-flex items-center select-none text-[var(--foreground)] ${className}`}
        style={{ gap }}
      >
        <svg
          width={iconWidth}
          height={height}
          viewBox="0 0 24 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="shrink-0 block"
          aria-hidden="true"
        >
          <path d={THREADS_SPIRAL_PATH} fill="currentColor" />
        </svg>
        {!iconOnly && (
          <span
            className="font-bold italic leading-none tracking-[-0.038em] whitespace-nowrap"
            style={{
              fontSize: `${fontSize}px`,
              fontFamily:
                "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Manrope', 'Segoe UI', sans-serif",
              transform: 'translateY(-0.5px)',
            }}
          >
            threads
          </span>
        )}
      </span>
    );
  }

  return (
    <span
      ref={rootRef}
      className={`inline-flex items-center select-none text-[var(--foreground)] will-change-transform ${className}`}
      style={{ gap }}
    >
      {/* Spiral symbol: dimmed base + crisp masked single-stroke bright overlay */}
      <span
        className="relative inline-block shrink-0"
        style={{ width: iconWidth, height }}
      >
        <svg
          width={iconWidth}
          height={height}
          viewBox="0 0 24 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="block"
          aria-hidden="true"
        >
          <path
            ref={baseOpacityRef}
            d={THREADS_SPIRAL_PATH}
            fill="currentColor"
            style={{ opacity: isPulling ? 1 - pullProgress * (1 - DIM_OPACITY) : DIM_OPACITY }}
          />
        </svg>

        <svg
          ref={brightSpiralRef}
          width={iconWidth}
          height={height}
          viewBox="0 0 24 26"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="pointer-events-none absolute inset-0 block"
          aria-hidden="true"
        >
          <defs>
            <mask
              id={maskId}
              maskUnits="userSpaceOnUse"
              x="0"
              y="0"
              width="24"
              height="26"
            >
              <path
                ref={maskPathRef}
                d={SPIRAL_MASK_STROKE_PATH}
                fill="none"
                stroke="white"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={100}
                strokeDasharray="100 100"
                strokeDashoffset={100}
              />
            </mask>
          </defs>
          <path
            d={THREADS_SPIRAL_PATH}
            fill="currentColor"
            mask={`url(#${maskId})`}
          />
        </svg>
      </span>

      {/* Italic "threads" wordmark: dimmed base + crisp skewed left-to-right bright overlay */}
      {!iconOnly && (
        <span
          className="relative inline-block font-bold italic leading-none tracking-[-0.038em] whitespace-nowrap"
          style={{
            fontSize: `${fontSize}px`,
            fontFamily:
              "-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Manrope', 'Segoe UI', sans-serif",
            transform: 'translateY(-0.5px)',
          }}
        >
          <span
            ref={baseTextRef}
            className="block"
            style={{ opacity: isPulling ? 1 - pullProgress * (1 - DIM_OPACITY) : DIM_OPACITY }}
          >
            threads
          </span>
          <span
            ref={brightTextRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 block"
            style={{ opacity: 0 }}
          >
            threads
          </span>
        </span>
      )}
    </span>
  );
};
