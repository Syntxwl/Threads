import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useAnimationControls } from 'framer-motion';
import { Bookmark, Heart, MessageCircle, Repeat2, Send } from 'lucide-react';
import { PostItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { feedAdapter } from '../../services/feedAdapter';

interface PostActionsProps {
  post: PostItem;
  onReplyClick?: () => void;
}

function formatActionCount(count: number, locale: 'ru' | 'en'): string {
  const safe = Math.max(0, Number(count) || 0);
  if (safe >= 1_000_000) {
    const val = (safe / 1_000_000).toFixed(1).replace(/\.0$/, '');
    return locale === 'ru' ? `${val} млн` : `${val}M`;
  }
  if (safe >= 100_000) {
    const val = Math.round(safe / 1_000);
    return locale === 'ru' ? `${val} тыс.` : `${val}K`;
  }
  return safe.toLocaleString(locale === 'ru' ? 'ru-RU' : 'en-US');
}

const REEL_CELL_HEIGHT = 22;
const ROLL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface RollingDigitSlotProps {
  prevChar: string;
  currChar: string;
  direction: number;
  rollId: number;
  staggerIndex: number;
}

/**
 * Single vertical mechanical odometer digit wheel:
 * - Increment (+1): old digit rolls UP out of frame while new digit rises from below
 * - Decrement (-1): old digit rolls DOWN out of frame while new digit drops from above
 * - Soft vertical edge mask creates the exact Threads cylindrical fade
 */
const RollingDigitSlot: React.FC<RollingDigitSlotProps> = ({
  prevChar,
  currChar,
  direction,
  rollId,
  staggerIndex,
}) => {
  const shouldRoll = direction !== 0 && prevChar !== currChar && rollId > 0;
  const delay = staggerIndex * 0.032;

  return (
    <span
      className="threads-counter-mask relative inline-flex flex-col items-center overflow-hidden tabular-nums w-[1ch]"
      style={{ height: `${REEL_CELL_HEIGHT}px` }}
    >
      {shouldRoll ? (
        direction > 0 ? (
          <motion.span
            key={`up-${rollId}-${prevChar}-${currChar}`}
            initial={{ y: 0 }}
            animate={{ y: -REEL_CELL_HEIGHT }}
            transition={{ duration: 0.26, delay, ease: ROLL_EASE }}
            className="flex flex-col items-center will-change-transform"
          >
            <motion.span
              initial={{ opacity: 1 }}
              animate={{ opacity: 0.12 }}
              transition={{ duration: 0.22, delay, ease: ROLL_EASE }}
              className="flex items-center justify-center shrink-0"
              style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
            >
              {prevChar}
            </motion.span>
            <motion.span
              initial={{ opacity: 0.2 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.24, delay, ease: ROLL_EASE }}
              className="flex items-center justify-center shrink-0"
              style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
            >
              {currChar}
            </motion.span>
          </motion.span>
        ) : (
          <motion.span
            key={`down-${rollId}-${prevChar}-${currChar}`}
            initial={{ y: -REEL_CELL_HEIGHT }}
            animate={{ y: 0 }}
            transition={{ duration: 0.26, delay, ease: ROLL_EASE }}
            className="flex flex-col items-center will-change-transform"
          >
            <motion.span
              initial={{ opacity: 0.2 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.24, delay, ease: ROLL_EASE }}
              className="flex items-center justify-center shrink-0"
              style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
            >
              {currChar}
            </motion.span>
            <motion.span
              initial={{ opacity: 1 }}
              animate={{ opacity: 0.12 }}
              transition={{ duration: 0.22, delay, ease: ROLL_EASE }}
              className="flex items-center justify-center shrink-0"
              style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
            >
              {prevChar}
            </motion.span>
          </motion.span>
        )
      ) : (
        <span
          className="flex items-center justify-center shrink-0"
          style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
        >
          {currChar}
        </span>
      )}
    </span>
  );
};

interface RollingLikeCountProps {
  count: number;
  locale: 'ru' | 'en';
}

interface CountTransitionState {
  prevCount: number;
  prevFormatted: string;
  currFormatted: string;
  direction: number;
  rollId: number;
}

/**
 * Exact Threads rolling like counter:
 * - Aligns digits from the right so unchanged prefix digits (e.g. "2 2" in "2 279 -> 2 280") never move
 * - Rolls only changed digits vertically with natural left-to-right cascade stagger (32ms)
 * - Smoothly interpolates outer width on digit-count changes (9 -> 10, 0 -> 1) without layout jumps
 */
const RollingLikeCount: React.FC<RollingLikeCountProps> = ({ count, locale }) => {
  const safeCount = Math.max(0, Number(count) || 0);
  const formatted = safeCount > 0 ? formatActionCount(safeCount, locale) : '';

  const transitionRef = useRef<CountTransitionState>({
    prevCount: safeCount,
    prevFormatted: formatted,
    currFormatted: formatted,
    direction: 0,
    rollId: 0,
  });

  if (safeCount !== transitionRef.current.prevCount) {
    const prev = transitionRef.current;
    transitionRef.current = {
      prevCount: safeCount,
      prevFormatted: prev.currFormatted,
      currFormatted: formatted,
      direction: safeCount > prev.prevCount ? 1 : -1,
      rollId: prev.rollId + 1,
    };
  } else if (formatted !== transitionRef.current.currFormatted) {
    // Locale changed without count change — update statically without rolling
    transitionRef.current = {
      ...transitionRef.current,
      prevFormatted: formatted,
      currFormatted: formatted,
      direction: 0,
    };
  }

  const { prevFormatted, currFormatted, direction, rollId } = transitionRef.current;

  const measureRef = useRef<HTMLSpanElement | null>(null);
  const hasMeasuredInitialRef = useRef(false);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);
  const [animateWidth, setAnimateWidth] = useState(false);

  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el) return;
    const nextWidth = safeCount > 0 ? Math.ceil(el.getBoundingClientRect().width) : 0;
    setMeasuredWidth(nextWidth);
    if (!hasMeasuredInitialRef.current) {
      hasMeasuredInitialRef.current = true;
    } else {
      setAnimateWidth(true);
    }
  }, [currFormatted, safeCount]);

  // Build right-aligned character comparison so unchanged prefix digits never move.
  // When transitioning 1 -> 0, keep the departing digit rolling smoothly downward as width collapses.
  const isExitingToZero = safeCount === 0 && prevFormatted.length > 0 && direction < 0 && rollId > 0;
  const currChars = isExitingToZero ? Array.from(prevFormatted) : Array.from(currFormatted);
  const prevChars = Array.from(prevFormatted);

  let changedDigitCounter = 0;
  const slots = currChars.map((char, idx) => {
    const posFromRight = currChars.length - 1 - idx;
    if (isExitingToZero) {
      const isDigit = char >= '0' && char <= '9';
      const staggerIndex = isDigit ? changedDigitCounter++ : 0;
      return {
        key: `pos-${posFromRight}`,
        currChar: '',
        prevChar: char,
        isDigit,
        staggerIndex,
      };
    }
    const prevIdx = prevChars.length - 1 - posFromRight;
    const prevChar = prevIdx >= 0 ? prevChars[prevIdx] : '';
    const isDigit = char >= '0' && char <= '9';
    const didChange = isDigit && direction !== 0 && prevChar !== char && rollId > 0;
    const staggerIndex = didChange ? changedDigitCounter++ : 0;
    return {
      key: `pos-${posFromRight}`,
      currChar: char,
      prevChar,
      isDigit,
      staggerIndex,
    };
  });

  const isVisible = safeCount > 0;

  return (
    <span className="relative inline-flex items-center">
      {/* Hidden sizer using exact same typography & tabular-nums for zero-jitter width transitions */}
      <span
        ref={measureRef}
        aria-hidden="true"
        className="invisible absolute pointer-events-none whitespace-pre tabular-nums font-normal"
      >
        {currFormatted}
      </span>

      <span
        aria-live="polite"
        style={{
          width: measuredWidth === null ? (isVisible ? 'auto' : '0px') : `${measuredWidth}px`,
          opacity: isVisible ? 1 : 0,
          marginLeft: isVisible ? '6px' : '0px',
          transition: animateWidth
            ? 'width 220ms cubic-bezier(0.22, 1, 0.36, 1), margin-left 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease'
            : 'none',
        }}
        className="inline-flex items-center overflow-hidden tabular-nums font-normal whitespace-pre"
      >
        {slots.map((slot) =>
          slot.isDigit ? (
            <RollingDigitSlot
              key={slot.key}
              prevChar={slot.prevChar}
              currChar={slot.currChar}
              direction={direction}
              rollId={rollId}
              staggerIndex={slot.staggerIndex}
            />
          ) : (
            <span
              key={`${slot.key}-${slot.currChar}`}
              className="inline-flex items-center whitespace-pre"
              style={{ height: `${REEL_CELL_HEIGHT}px`, lineHeight: `${REEL_CELL_HEIGHT}px` }}
            >
              {slot.currChar}
            </span>
          )
        )}
      </span>
    </span>
  );
};

interface ThreadsHeartIconProps {
  isLiked: boolean;
}

/**
 * Continuous Threads spring heart icon (never remounts on click):
 * - Smooth organic spring bounce synchronized with the rolling digits
 * - Layered red fill blooms cleanly from the center without shifting icon position
 * - Gentle reverse transition back to crisp outline on unlike
 */
const ThreadsHeartIcon: React.FC<ThreadsHeartIconProps> = ({ isLiked }) => {
  const prevLikedRef = useRef<boolean>(isLiked);
  const controls = useAnimationControls();

  useEffect(() => {
    if (prevLikedRef.current === isLiked) return;
    prevLikedRef.current = isLiked;

    if (isLiked) {
      void controls.start({
        scale: [1, 0.84, 1.2, 0.96, 1.02, 1],
        transition: {
          duration: 0.34,
          times: [0, 0.15, 0.45, 0.72, 0.88, 1],
          ease: ROLL_EASE,
        },
      });
    } else {
      void controls.start({
        scale: [1, 0.88, 1],
        transition: {
          duration: 0.2,
          ease: ROLL_EASE,
        },
      });
    }
  }, [isLiked, controls]);

  return (
    <motion.span
      animate={controls}
      className="relative inline-flex items-center justify-center w-[19px] h-[19px] shrink-0 will-change-transform"
    >
      {/* Crisp outline heart */}
      <Heart
        className={`w-[19px] h-[19px] transition-colors duration-200 ${
          isLiked ? 'text-[var(--danger)]' : 'text-current'
        }`}
        strokeWidth={1.75}
        fill="none"
      />

      {/* Smoothly blooming red fill layer */}
      <motion.span
        aria-hidden="true"
        initial={false}
        animate={isLiked ? { scale: 1, opacity: 1 } : { scale: 0.45, opacity: 0 }}
        transition={
          isLiked
            ? { type: 'spring', stiffness: 560, damping: 26, mass: 0.6 }
            : { duration: 0.14, ease: 'easeOut' }
        }
        className="absolute inset-0 inline-flex items-center justify-center text-[var(--danger)] pointer-events-none"
      >
        <Heart className="w-[19px] h-[19px]" strokeWidth={1.75} fill="currentColor" />
      </motion.span>
    </motion.span>
  );
};

export const PostActions: React.FC<PostActionsProps> = ({ post, onReplyClick }) => {
  const navigate = useNavigate();
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const toggleLike = useAppStore((s) => s.toggleLike);
  const toggleRepost = useAppStore((s) => s.toggleRepost);
  const toggleSave = useAppStore((s) => s.toggleSave);
  const pushToast = useAppStore((s) => s.pushToast);
  const hideCounts = useAppStore((s) => s.settings.hideCounts);
  const { t, locale } = useTranslation();

  const handleShare = (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = `${window.location.origin}/post/${post.id}`;
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    if (isBackendConnected) {
      void feedAdapter.recordShareRemote(post.id, 'copy_link', currentUserId);
    }
    pushToast(t.post.linkCopied);
  };

  const handleLike = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!toggleLike(post.id)) {
      pushToast(t.backend.unavailableAction);
    }
  };

  const handleRepost = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!toggleRepost(post.id)) {
      pushToast(t.backend.unavailableAction);
    }
  };

  const handleSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!toggleSave(post.id)) {
      pushToast(t.backend.unavailableAction);
    }
  };

  return (
    <div className="mt-2 -ml-2 flex items-center gap-0.5 sm:gap-1.5 select-none">
      <button
        type="button"
        onClick={handleLike}
        aria-label={t.post.like}
        aria-pressed={post.isLiked}
        title={!isBackendConnected ? t.backend.unavailableAction : t.post.like}
        className={`h-[36px] px-2 rounded-full inline-flex items-center text-[13px] transition-colors duration-200 cursor-pointer whitespace-nowrap shrink-0 ${
          post.isLiked
            ? 'text-[var(--danger)] hover:bg-[var(--surface-hover)]'
            : 'text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
        }`}
      >
        <ThreadsHeartIcon isLiked={post.isLiked} />
        {!hideCounts && <RollingLikeCount count={post.likesCount} locale={locale} />}
      </button>

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          if (onReplyClick) {
            onReplyClick();
          } else {
            navigate(`/post/${post.id}`);
          }
        }}
        aria-label={t.post.reply}
        className="h-[36px] px-2 rounded-full inline-flex items-center gap-1.5 text-[13px] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
      >
        <MessageCircle className="w-[19px] h-[19px] shrink-0" strokeWidth={1.75} />
        {post.repliesCount > 0 && (
          <span className="tabular-nums font-normal">
            {formatActionCount(post.repliesCount, locale)}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={handleRepost}
        aria-label={t.post.repost}
        aria-pressed={post.isReposted}
        title={!isBackendConnected ? t.backend.unavailableAction : t.post.repost}
        className={`h-[36px] px-2 rounded-full inline-flex items-center gap-1.5 text-[13px] transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0 ${
          post.isReposted
            ? 'text-[var(--success)] hover:bg-[var(--surface-hover)]'
            : 'text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
        }`}
      >
        <Repeat2 className="w-[19px] h-[19px] shrink-0" strokeWidth={1.8} />
        {!hideCounts && post.repostsCount > 0 && (
          <span className="tabular-nums font-normal">
            {formatActionCount(post.repostsCount, locale)}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={handleShare}
        aria-label={t.post.share}
        className="h-[36px] px-2 rounded-full inline-flex items-center gap-1.5 text-[13px] text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer active:scale-95 whitespace-nowrap shrink-0"
      >
        <Send className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />
        {post.sharesCount > 0 && (
          <span className="tabular-nums font-normal">
            {formatActionCount(post.sharesCount, locale)}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={handleSave}
        aria-label={post.isSaved ? t.post.unsave : t.post.save}
        aria-pressed={post.isSaved}
        title={!isBackendConnected ? t.backend.unavailableAction : t.post.save}
        className={`h-[36px] px-2 rounded-full inline-flex items-center justify-center transition-colors cursor-pointer active:scale-95 shrink-0 ${
          post.isSaved
            ? 'text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
            : 'text-[var(--foreground-secondary)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
        }`}
      >
        <Bookmark
          className="w-[18px] h-[18px] shrink-0"
          strokeWidth={1.75}
          fill={post.isSaved ? 'currentColor' : 'none'}
        />
      </button>
    </div>
  );
};
