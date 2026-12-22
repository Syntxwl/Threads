import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useReducedMotion } from 'framer-motion';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

const TAB_SLOT_COUNT = 5;
const COMPOSE_SLOT_INDEX = 2;
const DOCK_PAD_X = 4;
const DEFAULT_DOCK_W = 356;
const DEFAULT_DOCK_H = 58;
const SCRUB_THRESHOLD_PX = 8;
const YELLOW_ACCENT = '#c4be45';

const SLOT_ROUTES: Record<number, string> = {
  0: '/',
  1: '/messages',
  3: '/activity',
  4: '/profile',
};

// Exact vector paths reused across the base dock layer and the optical lens layers
const ICON_PATHS = {
  home: 'M10.8 3.25C11.52 2.66 12.48 2.66 13.2 3.25L19.45 8.38C20.11 8.92 20.5 9.73 20.5 10.59V17.4C20.5 19.11 19.11 20.5 17.4 20.5H6.6C4.89 20.5 3.5 19.11 3.5 17.4V10.59C3.5 9.73 3.89 8.92 4.55 8.38L10.8 3.25Z',
  messagesOuter:
    'M3.4 4.85C3.12 4.22 3.74 3.58 4.38 3.86L20.55 10.88C21.25 11.18 21.25 12.18 20.55 12.48L4.38 19.5C3.74 19.78 3.12 19.14 3.4 18.51L6.25 11.68L3.4 4.85Z',
  messagesLine: 'M6.25 11.68H20',
  messagesSlit: 'M6.5 11.68H15.2',
  plus: 'M12 4.4V19.6M4.4 12H19.6',
  heart:
    'M12 20.15C12 20.15 3.3 14.9 3.3 8.65C3.3 5.82 5.52 3.7 8.15 3.7C9.8 3.7 11.24 4.58 12 5.92C12.76 4.58 14.2 3.7 15.85 3.7C18.48 3.7 20.7 5.82 20.7 8.65C20.7 14.9 12 20.15 12 20.15Z',
  profileBody:
    'M5.2 19.6C5.2 16.05 8.15 13.75 12 13.75C15.85 13.75 18.8 16.05 18.8 19.6C18.8 20.15 18.35 20.6 17.8 20.6H6.2C5.65 20.6 5.2 20.15 5.2 19.6Z',
  profileArc: 'M5.1 19.85C5.85 16.25 8.6 14.3 12 14.3C15.4 14.3 18.15 16.25 18.9 19.85',
} as const;

interface DockIconRowSvgProps {
  dockW: number;
  dockH: number;
  activeSlot: number;
  showPlusAccent?: boolean;
  /** Solid monochrome override used strictly inside the edge-masked chromatic dispersion channels */
  chromaColor?: string;
}

/**
 * Shared crisp 24×24 vector icon row rendered inside both:
 * 1) Base dock SVG (cutout-masked beneath the lens so zero double-ghost icons ever appear)
 * 2) Magnified optical lens SVG (core white + yellow accent + edge-masked RGB dispersion copies)
 */
const DockIconRowSvg: React.FC<DockIconRowSvgProps> = React.memo(
  ({ dockW, dockH, activeSlot, showPlusAccent = false, chromaColor }) => {
    const trackW = Math.max(1, dockW - DOCK_PAD_X * 2);
    const slotW = trackW / TAB_SLOT_COUNT;
    const iconSize = 25;
    const scale = iconSize / 24;
    const ty = (dockH - iconSize) / 2;
    const isChroma = Boolean(chromaColor);

    const slotTransform = (index: number) => {
      const cx = DOCK_PAD_X + (index + 0.5) * slotW;
      return `translate(${cx - iconSize / 2}, ${ty}) scale(${scale})`;
    };

    const strokeClass = isChroma ? undefined : 'dock-svg-stroke';
    const fillClass = isChroma ? undefined : 'dock-svg-fill';
    const accentFill = chromaColor ?? YELLOW_ACCENT;
    const strokeColor = chromaColor;
    const fillColor = chromaColor;

    return (
      <g>
        {/* Slot 0 — Home */}
        <g transform={slotTransform(0)}>
          {activeSlot === 0 ? (
            <>
              <path d={ICON_PATHS.home} fill={accentFill} transform="translate(1.85, 1.85)" />
              <path d={ICON_PATHS.home} fill={fillColor} className={fillClass} />
            </>
          ) : (
            <path
              d={ICON_PATHS.home}
              fill="none"
              stroke={strokeColor}
              className={strokeClass}
              strokeWidth="1.95"
              strokeLinejoin="round"
            />
          )}
        </g>

        {/* Slot 1 — Messages */}
        <g transform={slotTransform(1)}>
          {activeSlot === 1 ? (
            <>
              <path
                d={ICON_PATHS.messagesOuter}
                fill={accentFill}
                transform="translate(1.75, 1.75)"
              />
              <path d={ICON_PATHS.messagesOuter} fill={fillColor} className={fillClass} />
              <path
                d={ICON_PATHS.messagesSlit}
                fill="none"
                stroke={accentFill}
                strokeWidth="1.55"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <path
                d={ICON_PATHS.messagesOuter}
                fill="none"
                stroke={strokeColor}
                className={strokeClass}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
              <path
                d={ICON_PATHS.messagesLine}
                fill="none"
                stroke={strokeColor}
                className={strokeClass}
                strokeWidth="1.9"
                strokeLinecap="round"
              />
            </>
          )}
        </g>

        {/* Slot 2 — Create (+) */}
        <g transform={slotTransform(2)}>
          {(showPlusAccent && activeSlot === COMPOSE_SLOT_INDEX) || (isChroma && activeSlot === COMPOSE_SLOT_INDEX) ? (
            <path
              d={ICON_PATHS.plus}
              fill="none"
              stroke={accentFill}
              strokeWidth="2.15"
              strokeLinecap="round"
              transform="translate(1.7, 1.7)"
            />
          ) : null}
          <path
            d={ICON_PATHS.plus}
            fill="none"
            stroke={strokeColor}
            className={strokeClass}
            strokeWidth="2.05"
            strokeLinecap="round"
          />
        </g>

        {/* Slot 3 — Activity */}
        <g transform={slotTransform(3)}>
          {activeSlot === 3 ? (
            <>
              <path d={ICON_PATHS.heart} fill={accentFill} transform="translate(1.85, 1.85)" />
              <path d={ICON_PATHS.heart} fill={fillColor} className={fillClass} />
            </>
          ) : (
            <path
              d={ICON_PATHS.heart}
              fill="none"
              stroke={strokeColor}
              className={strokeClass}
              strokeWidth="1.95"
              strokeLinejoin="round"
            />
          )}
        </g>

        {/* Slot 4 — Profile */}
        <g transform={slotTransform(4)}>
          {activeSlot === 4 ? (
            <>
              <g transform="translate(1.85, 1.85)">
                <circle cx="12" cy="7.6" r="3.65" fill={accentFill} />
                <path d={ICON_PATHS.profileBody} fill={accentFill} />
              </g>
              <circle cx="12" cy="7.6" r="3.65" fill={fillColor} className={fillClass} />
              <path d={ICON_PATHS.profileBody} fill={fillColor} className={fillClass} />
            </>
          ) : (
            <>
              <circle
                cx="12"
                cy="7.6"
                r="3.5"
                fill="none"
                stroke={strokeColor}
                className={strokeClass}
                strokeWidth="1.95"
              />
              <path
                d={ICON_PATHS.profileArc}
                fill="none"
                stroke={strokeColor}
                className={strokeClass}
                strokeWidth="1.95"
                strokeLinecap="round"
              />
            </>
          )}
        </g>
      </g>
    );
  }
);

DockIconRowSvg.displayName = 'DockIconRowSvg';

/**
 * Fixed mobile Liquid Glass bottom navigation matching ScreenRecording_12-21-2026_11-37-24_1:
 *
 * Layer architecture:
 * 1. Outer Glass Capsule (.liquid-glass-dock-surface, z-0, stationary)
 * 2. Base Icon Row SVG (z-[2], cutout-masked via exact synced pill <mask> so zero double-icons occur)
 * 3. Single Animated Optical Lens (.liquid-glass-lens-host, z-[5], GPU rAF spring physics):
 *    - State A / C (Resting, morph = 0): sleek, wide translucent smoked pill nestled inside the capsule.
 *    - State B (Transit/Scrub, morph → 1): enlarged crystal-clear overhanging optical glass bubble
 *      with real counter-translated icon magnification + edge-only prismatic chromatic dispersion
 *      (cyan / blue / magenta / yellow) + crisp specular meniscus rim.
 * 4. Transparent Interactive Hit Targets & Badges (z-20, full a11y + NavLink routing + touch scrub).
 */
export const MobileBottomNav: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const openComposer = useAppStore((s) => s.openComposer);
  const triggerFeedRefresh = useAppStore((s) => s.triggerFeedRefresh);
  const unreadActivityCount = useAppStore(
    (s) => s.activities.filter((a) => !a.isRead).length
  );
  const unreadMessagesCount = useAppStore((s) =>
    s.conversations.reduce((sum, c) => sum + c.unreadCount, 0)
  );
  const { t } = useTranslation();

  const rawId = useId().replace(/:/g, '');
  const baseCutoutMaskId = `lg-cutout-${rawId}`;
  const edgeMaskId = `lg-edge-${rawId}`;
  const edgeGradId = `lg-edge-grad-${rawId}`;

  const dockRef = useRef<HTMLElement>(null);
  const lensShellRef = useRef<HTMLDivElement>(null);
  const lensRimRef = useRef<HTMLDivElement>(null);
  const lensSheenRef = useRef<HTMLDivElement>(null);
  const lensTrackRef = useRef<SVGGElement>(null);
  const chromaWrapRef = useRef<SVGGElement>(null);
  const chromaRedRef = useRef<SVGGElement>(null);
  const chromaGreenRef = useRef<SVGGElement>(null);
  const chromaCyanRef = useRef<SVGGElement>(null);
  const chromaMagentaRef = useRef<SVGGElement>(null);
  const maskCutoutRectRef = useRef<SVGRectElement>(null);
  const edgeGradRectRef = useRef<SVGRectElement>(null);

  const [dockSize, setDockSize] = useState({ w: DEFAULT_DOCK_W, h: DEFAULT_DOCK_H });
  const dockSizeRef = useRef(dockSize);

  const activeIndex = useMemo(() => {
    const path = location.pathname;
    if (path === '/') return 0;
    if (path.startsWith('/messages')) return 1;
    if (path.startsWith('/activity')) return 3;
    if (
      path === '/profile' ||
      path.startsWith('/settings') ||
      path.startsWith('/insights')
    ) {
      return 4;
    }
    return -1;
  }, [location.pathname]);

  // Keep discrete highlighted icon index in React state (only updates when crossing a slot midpoint)
  const [highlightedSlot, setHighlightedSlot] = useState<number>(activeIndex);
  const [showPlusAccent, setShowPlusAccent] = useState(false);

  // Continuous physics state (zero React re-renders per frame)
  const physRef = useRef({
    pos: activeIndex >= 0 ? activeIndex : 0,
    vel: 0,
    targetPos: activeIndex >= 0 ? activeIndex : 0,
    morph: 0,
    morphDwellUntil: 0,
    visible: activeIndex >= 0 ? 1 : 0,
    scrubbing: false,
    lastHighlighted: activeIndex,
    lastShowPlus: false,
  });

  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);

  // Pointer scrubbing refs
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<number | null>(null);
  const detachScrubRef = useRef<(() => void) | null>(null);

  const isThreadDetail = location.pathname.startsWith('/post/');
  const isAdminRoute = location.pathname.startsWith('/admin');
  const isActiveChat =
    location.pathname.startsWith('/messages') &&
    new URLSearchParams(location.search).has('chat');
  const isHidden = isThreadDetail || isActiveChat || isAdminRoute;

  /**
   * Synchronously pushes exact lens geometry, cutout mask, counter-translated magnification,
   * and edge-masked chromatic dispersion straight to the DOM in a single animation frame.
   */
  const applyGeometryToDom = useCallback(() => {
    const p = physRef.current;
    const { w: dockW, h: dockH } = dockSizeRef.current;
    const trackW = Math.max(1, dockW - DOCK_PAD_X * 2);
    const slotW = trackW / TAB_SLOT_COUNT;
    const trackH = dockH - DOCK_PAD_X * 2;

    const morph = Math.max(0, Math.min(1, p.morph));
    const easedMorph = morph * morph * (3 - 2 * morph); // smoothstep

    // Balanced State A/C (resting pill with ~3px uniform inset) -> State B (expanded overhanging optical lens)
    const restW = slotW * 1.04;
    const restH = trackH + 2; // 52px inside 58px capsule -> 3px glass margin top/bottom
    const expW = slotW * 1.6;
    const expH = dockH + 12; // 70px -> 6px optical overhang top/bottom during transit

    const lensW = restW + (expW - restW) * easedMorph;
    const lensH = restH + (expH - restH) * easedMorph;

    // Optical focus tracks the true icon coordinate; lens outer box softly clamps overhang at ends
    const focusX = DOCK_PAD_X + (p.pos + 0.5) * slotW;
    const cy = dockH / 2;

    const edgePad = 6 * easedMorph - 2.6 * (1 - easedMorph);
    const minCx = lensW / 2 - edgePad;
    const maxCx = dockW - lensW / 2 + edgePad;
    const clampedCx = minCx <= maxCx ? Math.min(maxCx, Math.max(minCx, focusX)) : dockW / 2;

    const lx = clampedCx - lensW / 2;
    const ly = cy - lensH / 2;

    // Subtle magnification inside the lens (1.0 at rest -> 1.16 in expanded optical bubble)
    const magScale = 1 + 0.16 * easedMorph;

    // Velocity-reactive reflection tilt & subtle resting chromatic shimmer
    const velClamp = Math.max(-1, Math.min(1, p.vel / 7));
    // Keep a whisper of prismatic edge refraction at rest (0.18), blooming to full (0.95) in transit
    const chromaOpacity = 0.18 + 0.77 * Math.max(0, Math.min(1, (easedMorph - 0.02) / 0.36));

    // 1. Update lens outer glass shell & viewport clip box
    const shell = lensShellRef.current;
    if (shell) {
      shell.style.width = `${lensW.toFixed(2)}px`;
      shell.style.height = `${lensH.toFixed(2)}px`;
      shell.style.transform = `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, 0)`;
      shell.style.opacity = `${p.visible}`;
      shell.style.setProperty('--lens-morph', easedMorph.toFixed(3));
      shell.style.setProperty('--lens-shift', velClamp.toFixed(3));
    }

    // 2. Update optical specular & prismatic rim overlay (strictly matched coordinates)
    const rim = lensRimRef.current;
    if (rim) {
      rim.style.width = `${lensW.toFixed(2)}px`;
      rim.style.height = `${lensH.toFixed(2)}px`;
      rim.style.transform = `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, 0)`;
      rim.style.opacity = `${p.visible}`;
      rim.style.setProperty('--lens-morph', easedMorph.toFixed(3));
      rim.style.setProperty('--lens-shift', velClamp.toFixed(3));
    }

    // 2b. GPU-translated internal specular sheen responding directly to lens motion direction
    const sheen = lensSheenRef.current;
    if (sheen) {
      const sheenShift = velClamp * 11;
      const sheenScale = 1 + 0.08 * easedMorph;
      sheen.style.transform = `translate3d(${sheenShift.toFixed(2)}px, 0, 0) scale(${sheenScale.toFixed(3)})`;
      sheen.style.opacity = `${(0.55 + 0.45 * easedMorph).toFixed(3)}`;
    }

    // 3. Update base dock SVG cutout mask so unmagnified icons never ghost behind the lens
    const cutoutRect = maskCutoutRectRef.current;
    if (cutoutRect) {
      if (p.visible > 0.01) {
        cutoutRect.setAttribute('x', lx.toFixed(2));
        cutoutRect.setAttribute('y', ly.toFixed(2));
        cutoutRect.setAttribute('width', lensW.toFixed(2));
        cutoutRect.setAttribute('height', lensH.toFixed(2));
        cutoutRect.setAttribute('rx', (lensH / 2).toFixed(2));
        cutoutRect.setAttribute('ry', (lensH / 2).toFixed(2));
      } else {
        cutoutRect.setAttribute('width', '0');
        cutoutRect.setAttribute('height', '0');
      }
    }

    // 4. Counter-translate & magnify the SVG icon row inside the lens viewport around focusX
    const buildSvgTransform = (sx: number, sy: number, txOffset = 0, tyOffset = 0) => {
      const tx = -lx + txOffset;
      const ty = -ly + tyOffset;
      return `translate(${tx.toFixed(2)}, ${ty.toFixed(2)}) translate(${focusX.toFixed(2)}, ${cy.toFixed(2)}) scale(${sx.toFixed(4)}, ${sy.toFixed(4)}) translate(${(-focusX).toFixed(2)}, ${(-cy).toFixed(2)})`;
    };

    const lensTrack = lensTrackRef.current;
    if (lensTrack) {
      lensTrack.setAttribute('transform', buildSvgTransform(magScale, magScale));
    }

    // 5. Update edge-only chromatic dispersion mask rect in lens-local coordinates (0..lensW, 0..lensH)
    const edgeRect = edgeGradRectRef.current;
    if (edgeRect) {
      edgeRect.setAttribute('x', '0');
      edgeRect.setAttribute('y', '0');
      edgeRect.setAttribute('width', lensW.toFixed(2));
      edgeRect.setAttribute('height', lensH.toFixed(2));
    }

    const chromaWrap = chromaWrapRef.current;
    if (chromaWrap) {
      chromaWrap.setAttribute('opacity', (chromaOpacity * 0.9).toFixed(3));
    }

    // Differential horizontal barrel stretch + split creates genuine Snell prismatic edges
    // Scales smoothly from whisper-subtle resting shimmer (morph=0) to rich refraction (morph=1)
    const restingBase = 0.2;
    const activeFactor = restingBase + (1 - restingBase) * easedMorph;
    const spread = 3.5 * activeFactor;
    const bias = velClamp * 1.45;
    const stretchX = magScale * (1 + 0.072 * easedMorph);
    const stretchY = magScale * (1 + 0.022 * easedMorph);

    chromaRedRef.current?.setAttribute(
      'transform',
      buildSvgTransform(stretchX, stretchY, -spread + bias, -0.35 * activeFactor)
    );
    chromaGreenRef.current?.setAttribute(
      'transform',
      buildSvgTransform(
        magScale * (1 + 0.048 * easedMorph),
        stretchY,
        -spread * 0.45 + bias * 0.5,
        0.25 * activeFactor
      )
    );
    chromaCyanRef.current?.setAttribute(
      'transform',
      buildSvgTransform(stretchX, stretchY, spread + bias, 0.3 * activeFactor)
    );
    chromaMagentaRef.current?.setAttribute(
      'transform',
      buildSvgTransform(
        magScale * (1 + 0.092 * easedMorph),
        magScale * (1 + 0.032 * easedMorph),
        spread * 1.15 - bias * 0.4,
        -0.42 * activeFactor
      )
    );

    // 6. Sync highlighted slot icon (outline -> filled + yellow accent) with lens center
    const nextHighlighted = p.scrubbing
      ? Math.min(TAB_SLOT_COUNT - 1, Math.max(0, Math.round(p.pos)))
      : p.visible > 0.5
        ? Math.min(TAB_SLOT_COUNT - 1, Math.max(0, Math.round(p.pos)))
        : -1;
    const nextShowPlus = easedMorph > 0.12;

    if (nextHighlighted !== p.lastHighlighted) {
      p.lastHighlighted = nextHighlighted;
      setHighlightedSlot(nextHighlighted);
    }
    if (nextShowPlus !== p.lastShowPlus) {
      p.lastShowPlus = nextShowPlus;
      setShowPlusAccent(nextShowPlus);
    }
  }, []);

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    lastTimeRef.current = 0;
  }, []);

  const startLoop = useCallback(() => {
    if (rafRef.current !== null) return;

    const tick = (now: number) => {
      if (lastTimeRef.current === 0) lastTimeRef.current = now;
      const dt = Math.min(0.032, Math.max(0.001, (now - lastTimeRef.current) / 1000));
      lastTimeRef.current = now;

      const p = physRef.current;

      if (prefersReducedMotion) {
        p.pos = p.targetPos;
        p.vel = 0;
        p.morph = 0;
        applyGeometryToDom();
        rafRef.current = null;
        lastTimeRef.current = 0;
        return;
      }

      // Critically-near spring glide for smooth, weighty iOS Liquid Glass motion
      if (p.scrubbing) {
        const follow = 1 - Math.exp(-34 * dt);
        const prev = p.pos;
        p.pos += (p.targetPos - p.pos) * follow;
        p.vel = (p.pos - prev) / dt;
      } else {
        const stiffness = 240;
        const damping = 26;
        const force = (p.targetPos - p.pos) * stiffness;
        const accel = force - p.vel * damping;
        p.vel += accel * dt;
        p.pos += p.vel * dt;
      }

      const dist = Math.abs(p.targetPos - p.pos);
      const speed = Math.abs(p.vel);
      const shouldSwell =
        p.scrubbing || now < p.morphDwellUntil || dist > 0.055 || speed > 0.55;
      const morphTarget = shouldSwell ? 1 : 0;

      // Fast swell open, smooth unhurried settle back to compact resting pill
      const morphRate = morphTarget > p.morph ? 22 : 12.5;
      p.morph += (morphTarget - p.morph) * (1 - Math.exp(-morphRate * dt));

      applyGeometryToDom();

      const settled =
        !p.scrubbing &&
        now >= p.morphDwellUntil &&
        dist < 0.003 &&
        speed < 0.015 &&
        p.morph < 0.005;

      if (settled) {
        p.pos = p.targetPos;
        p.vel = 0;
        p.morph = 0;
        applyGeometryToDom();
        rafRef.current = null;
        lastTimeRef.current = 0;
        return;
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [applyGeometryToDom, prefersReducedMotion]);

  // Measure dock size reactively so lens geometry stays exact across all mobile viewports
  useEffect(() => {
    if (isHidden) return;
    const node = dockRef.current;
    if (!node) return;

    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const next = { w: rect.width, h: rect.height };
        dockSizeRef.current = next;
        setDockSize(next);
        applyGeometryToDom();
      }
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [applyGeometryToDom, isHidden]);

  // Drive single lens transition whenever route tab changes
  useEffect(() => {
    const p = physRef.current;

    if (activeIndex < 0) {
      p.visible = 0;
      p.morph = 0;
      p.lastHighlighted = -1;
      setHighlightedSlot(-1);
      applyGeometryToDom();
      stopLoop();
      return;
    }

    const wasHidden = p.visible === 0;
    p.visible = 1;

    if (wasHidden || prefersReducedMotion) {
      p.pos = activeIndex;
      p.vel = 0;
      p.targetPos = activeIndex;
      p.morph = 0;
      p.morphDwellUntil = 0;
      p.lastHighlighted = activeIndex;
      setHighlightedSlot(activeIndex);
      applyGeometryToDom();
      return;
    }

    if (Math.abs(p.targetPos - activeIndex) > 0.01) {
      p.targetPos = activeIndex;
      // Guarantee visible optical lens bloom even on quick 1-slot hops
      const hopSlots = Math.abs(activeIndex - p.pos);
      const dwellMs = Math.min(240, 145 + hopSlots * 22);
      p.morphDwellUntil = performance.now() + dwellMs;
      startLoop();
    } else {
      applyGeometryToDom();
    }
  }, [activeIndex, applyGeometryToDom, prefersReducedMotion, startLoop, stopLoop]);

  // Re-apply geometry cleanly whenever dock dimensions state updates
  useEffect(() => {
    applyGeometryToDom();
  }, [dockSize, applyGeometryToDom]);

  const clearSuppressTimer = useCallback(() => {
    if (suppressTimerRef.current !== null) {
      window.clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopLoop();
      clearSuppressTimer();
      if (detachScrubRef.current) {
        detachScrubRef.current();
        detachScrubRef.current = null;
      }
    };
  }, [clearSuppressTimer, stopLoop]);

  const computeSlotFloat = useCallback((clientX: number): number => {
    const dock = dockRef.current;
    if (!dock) return Math.max(0, physRef.current.targetPos);
    const rect = dock.getBoundingClientRect();
    const trackW = Math.max(1, rect.width - DOCK_PAD_X * 2);
    const slotW = trackW / TAB_SLOT_COUNT;
    const raw = (clientX - rect.left - DOCK_PAD_X - slotW / 2) / slotW;
    return Math.min(TAB_SLOT_COUNT - 1, Math.max(0, raw));
  }, []);

  const finishScrub = useCallback(() => {
    if (detachScrubRef.current) {
      detachScrubRef.current();
      detachScrubRef.current = null;
    }
    const p = physRef.current;
    const wasScrubbing = p.scrubbing;
    const finalSlotFloat = p.targetPos;

    p.scrubbing = false;
    pointerIdRef.current = null;

    if (!wasScrubbing) return;

    suppressClickRef.current = true;
    clearSuppressTimer();
    suppressTimerRef.current = window.setTimeout(() => {
      suppressClickRef.current = false;
      suppressTimerRef.current = null;
    }, 320);

    const targetSlot = Math.min(
      TAB_SLOT_COUNT - 1,
      Math.max(0, Math.round(finalSlotFloat))
    );

    if (targetSlot === COMPOSE_SLOT_INDEX) {
      // Return lens smoothly to the active route tab and open Composer
      p.targetPos = activeIndex >= 0 ? activeIndex : 0;
      p.morphDwellUntil = performance.now() + 90;
      startLoop();
      openComposer();
      return;
    }

    const route = SLOT_ROUTES[targetSlot];
    p.targetPos = targetSlot;
    p.morphDwellUntil = performance.now() + 70;
    startLoop();

    if (route) {
      if (targetSlot === 0) {
        window.scrollTo({
          top: 0,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });
        if (targetSlot !== activeIndex) {
          navigate(route);
        }
        void triggerFeedRefresh({
          errorMessage: t.backend.unavailableAction,
          notifyWhenUnconfigured: targetSlot === activeIndex,
        });
      } else if (targetSlot === activeIndex) {
        window.scrollTo({
          top: 0,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });
      } else {
        navigate(route);
      }
    }
  }, [activeIndex, clearSuppressTimer, navigate, openComposer, prefersReducedMotion, startLoop, t.backend.unavailableAction, triggerFeedRefresh]);

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (pointerIdRef.current !== null) return;

    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    startYRef.current = e.clientY;

    const onMove = (ev: PointerEvent) => {
      if (pointerIdRef.current === null || ev.pointerId !== pointerIdRef.current) {
        return;
      }
      const dx = ev.clientX - startXRef.current;
      const dy = ev.clientY - startYRef.current;
      const p = physRef.current;

      if (!p.scrubbing) {
        if (Math.abs(dy) > Math.abs(dx) + 8 && Math.abs(dy) > 10) {
          finishScrub();
          return;
        }
        if (Math.abs(dx) < SCRUB_THRESHOLD_PX) {
          return;
        }
        p.scrubbing = true;
        p.visible = 1;
      }

      if (ev.cancelable) ev.preventDefault();
      p.targetPos = computeSlotFloat(ev.clientX);
      startLoop();
    };

    const onUpOrCancel = (ev: PointerEvent) => {
      if (pointerIdRef.current === null || ev.pointerId !== pointerIdRef.current) {
        return;
      }
      finishScrub();
    };

    const onBlur = () => finishScrub();

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUpOrCancel);
    window.addEventListener('pointercancel', onUpOrCancel);
    window.addEventListener('blur', onBlur);

    detachScrubRef.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUpOrCancel);
      window.removeEventListener('pointercancel', onUpOrCancel);
      window.removeEventListener('blur', onBlur);
    };
  };

  const handleClickCapture = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickRef.current = false;
      clearSuppressTimer();
    }
  };

  if (isHidden) {
    return null;
  }

  const handleTabTap = (slotIndex: number, isCurrent: boolean) => {
    if (slotIndex === 0) {
      window.scrollTo({
        top: 0,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
      void triggerFeedRefresh({
        errorMessage: t.backend.unavailableAction,
        notifyWhenUnconfigured: isCurrent,
      });
      return;
    }
    if (!isCurrent) return;
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  };

  const navItems = [
    { id: 'home', slotIndex: 0, to: '/', end: true, label: t.nav.home, badge: 0 },
    {
      id: 'messages',
      slotIndex: 1,
      to: '/messages',
      end: false,
      label: t.nav.messages,
      badge: unreadMessagesCount,
    },
    {
      id: 'compose',
      slotIndex: COMPOSE_SLOT_INDEX,
      to: null,
      end: false,
      label: t.nav.newPost,
      badge: 0,
    },
    {
      id: 'activity',
      slotIndex: 3,
      to: '/activity',
      end: false,
      label: t.nav.activity,
      badge: unreadActivityCount,
    },
    { id: 'profile', slotIndex: 4, to: '/profile', end: false, label: t.nav.profile, badge: 0 },
  ] as const;

  const { w: dockW, h: dockH } = dockSize;

  return (
    <div
      data-no-tab-swipe="true"
      className="md:hidden fixed inset-x-0 z-40 pointer-events-none flex justify-center px-4"
      style={{
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 10px)',
      }}
    >
      <nav
        ref={dockRef}
        aria-label="Mobile navigation"
        className="liquid-glass-dock pointer-events-auto relative w-full max-w-[356px] h-[58px] rounded-full select-none"
      >
        {/* LAYER 1 — Stationary Outer Glass Capsule */}
        <div aria-hidden="true" className="liquid-glass-dock-surface" />

        {/* LAYER 2 — Base Dock Icons SVG (cutout-masked beneath the lens, zero double-ghosting) */}
        <svg
          aria-hidden="true"
          width={dockW}
          height={dockH}
          viewBox={`0 0 ${dockW} ${dockH}`}
          className="pointer-events-none absolute inset-0 z-[2] overflow-visible"
        >
          <defs>
            <mask
              id={baseCutoutMaskId}
              maskUnits="userSpaceOnUse"
              x={-40}
              y={-40}
              width={dockW + 80}
              height={dockH + 80}
            >
              <rect
                x={-40}
                y={-40}
                width={dockW + 80}
                height={dockH + 80}
                fill="white"
              />
              <rect ref={maskCutoutRectRef} x="0" y="0" width="0" height="0" rx="25" ry="25" fill="black" />
            </mask>
          </defs>
          <g mask={`url(#${baseCutoutMaskId})`}>
            <DockIconRowSvg
              dockW={dockW}
              dockH={dockH}
              activeSlot={highlightedSlot}
              showPlusAccent={false}
            />
          </g>
        </svg>

        {/* LAYER 3 — Single Animated Optical Liquid Glass Lens (morphs State A/C ↔ State B) */}
        <div
          ref={lensShellRef}
          aria-hidden="true"
          className="liquid-glass-lens-shell pointer-events-none absolute left-0 top-0 z-[5] rounded-full overflow-hidden"
        >
          {/* Velocity-reactive internal optical sheen (pure GPU transform, behind icons) */}
          <div ref={lensSheenRef} className="liquid-glass-lens-sheen" />

          <svg
            width={dockW}
            height={dockH}
            viewBox={`0 0 ${dockW} ${dockH}`}
            className="pointer-events-none relative z-[2] overflow-visible"
          >
            <defs>
              {/* Smooth edge-only visibility mask: crystal-clear center, chromatic dispersion strictly near rim */}
              <linearGradient id={edgeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="white" stopOpacity="1" />
                <stop offset="16%" stopColor="white" stopOpacity="0.88" />
                <stop offset="28%" stopColor="black" stopOpacity="0" />
                <stop offset="72%" stopColor="black" stopOpacity="0" />
                <stop offset="84%" stopColor="white" stopOpacity="0.88" />
                <stop offset="100%" stopColor="white" stopOpacity="1" />
              </linearGradient>
              <mask
                id={edgeMaskId}
                maskUnits="userSpaceOnUse"
                x={-60}
                y={-60}
                width={dockW + 120}
                height={dockH + 120}
              >
                <rect
                  ref={edgeGradRectRef}
                  x="0"
                  y="0"
                  width="0"
                  height="0"
                  fill={`url(#${edgeGradId})`}
                />
              </mask>
            </defs>

            {/* Optical edge-refracted RGB chromatic dispersion channels */}
            <g ref={chromaWrapRef} opacity="0.18" mask={`url(#${edgeMaskId})`} className="dock-chroma-blend">
              <g ref={chromaRedRef}>
                <DockIconRowSvg
                  dockW={dockW}
                  dockH={dockH}
                  activeSlot={highlightedSlot}
                  showPlusAccent={showPlusAccent}
                  chromaColor="#ff8a1f"
                />
              </g>
              <g ref={chromaGreenRef}>
                <DockIconRowSvg
                  dockW={dockW}
                  dockH={dockH}
                  activeSlot={highlightedSlot}
                  showPlusAccent={showPlusAccent}
                  chromaColor="#49f27a"
                />
              </g>
              <g ref={chromaCyanRef}>
                <DockIconRowSvg
                  dockW={dockW}
                  dockH={dockH}
                  activeSlot={highlightedSlot}
                  showPlusAccent={showPlusAccent}
                  chromaColor="#18dbff"
                />
              </g>
              <g ref={chromaMagentaRef}>
                <DockIconRowSvg
                  dockW={dockW}
                  dockH={dockH}
                  activeSlot={highlightedSlot}
                  showPlusAccent={showPlusAccent}
                  chromaColor="#c65cff"
                />
              </g>
            </g>

            {/* Razor-sharp magnified core icons (zero blur, clean white + warm yellow offset accent) */}
            <g ref={lensTrackRef}>
              <DockIconRowSvg
                dockW={dockW}
                dockH={dockH}
                activeSlot={highlightedSlot}
                showPlusAccent={showPlusAccent}
              />
            </g>
          </svg>
        </div>

        {/* LAYER 3b — Specular Meniscus & Prismatic Edge Reflection Overlay */}
        <div
          ref={lensRimRef}
          aria-hidden="true"
          className="liquid-glass-lens-rim pointer-events-none absolute left-0 top-0 z-[7] rounded-full"
        />

        {/* LAYER 4 — Transparent Accessible Hit Targets & Unread Badges */}
        <div
          onPointerDown={handleTrackPointerDown}
          onClickCapture={handleClickCapture}
          onDragStart={(e) => e.preventDefault()}
          className="relative z-20 w-full h-full grid grid-cols-5 items-center p-[4px] rounded-full"
        >
          {navItems.map((item) => {
            if (item.to === null) {
              return (
                <button
                  key={item.id}
                  type="button"
                  draggable={false}
                  onDragStart={(e) => e.preventDefault()}
                  onClick={() => openComposer()}
                  aria-label={item.label}
                  className="liquid-glass-tab h-full w-full flex items-center justify-center rounded-full cursor-pointer"
                />
              );
            }

            const isRouteActive = activeIndex === item.slotIndex;

            return (
              <NavLink
                key={item.id}
                to={item.to}
                end={item.end}
                draggable={false}
                onDragStart={(e) => e.preventDefault()}
                onClick={() => handleTabTap(item.slotIndex, isRouteActive)}
                aria-label={item.label}
                aria-current={isRouteActive ? 'page' : undefined}
                className="liquid-glass-tab relative h-full w-full flex items-center justify-center rounded-full"
              >
                {item.badge > 0 && (
                  <span className="absolute top-[9px] right-[14px] min-w-[16px] h-[16px] px-1 rounded-full bg-[var(--danger)] text-white text-[9.5px] font-bold flex items-center justify-center tabular-nums pointer-events-none">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
