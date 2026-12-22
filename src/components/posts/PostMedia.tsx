import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { PostMediaItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import {
  acquireInlineVideo,
  muteOtherInlineVideos,
  pauseAllInlineVideos,
  releaseInlineHost,
  reloadInlineVideo,
} from '../../services/videoElementRegistry';

interface PostMediaProps {
  media: PostMediaItem[];
}

const MIN_ASPECT_RATIO = 0.45;
const MAX_ASPECT_RATIO = 2.2;

function getFallbackAspectRatio(item: PostMediaItem): number {
  if (
    typeof item.width === 'number' &&
    typeof item.height === 'number' &&
    item.width > 0 &&
    item.height > 0
  ) {
    return item.width / item.height;
  }
  if (item.aspectRatio === 'portrait') return 0.75;
  if (item.aspectRatio === 'landscape') return 16 / 9;
  return item.type === 'video' ? 16 / 9 : 1;
}

function clampAspectRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 1;
  return Math.min(MAX_ASPECT_RATIO, Math.max(MIN_ASPECT_RATIO, ratio));
}

interface FeedVideoPlayerProps {
  item: PostMediaItem;
  isMulti: boolean;
  onExpand: (videoKey: string, isMuted: boolean) => void;
}

/**
 * Threads-faithful Inline Video Preview:
 * - Zero center Play button, zero bottom bar, zero timeline, zero browser controls
 * - Only the clean video frame + small circular Mute/Unmute toggle in bottom-right corner
 * - Click video body -> opens Fullscreen Video Viewer reusing the exact same HTMLVideoElement
 * - Click Mute/Unmute -> toggles audio independently without opening the viewer
 */
const FeedVideoPlayer: React.FC<FeedVideoPlayerProps> = ({ item, isMulti, onExpand }) => {
  const instanceId = useId();
  const videoKey = `${item.id}::${instanceId}`;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoSlotRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const isVisibleRef = useRef(false);
  const suppressAutoplayRef = useRef(false);
  const lastExpandTapRef = useRef(0);

  const isLightboxOpen = useAppStore((s) => Boolean(s.lightbox));
  const isLightboxOpenRef = useRef(isLightboxOpen);
  isLightboxOpenRef.current = isLightboxOpen;

  const { locale } = useTranslation();

  const [intrinsicRatio, setIntrinsicRatio] = useState<number>(() => getFallbackAspectRatio(item));
  const [isMuted, setIsMuted] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setIntrinsicRatio(getFallbackAspectRatio(item));
    setHasError(false);
  }, [item.id, item.width, item.height, item.aspectRatio, item.type]);

  // Mount & bind the single shared HTMLVideoElement cleanly outside React's reconciler
  useLayoutEffect(() => {
    const slot = videoSlotRef.current;
    if (!slot) return undefined;

    const handleReturnFromViewer = () => {
      // After closing the fullscreen viewer, stay paused & muted (zero background playback/audio)
      // until the user scrolls away & back or interacts again.
      suppressAutoplayRef.current = true;
      setIsMuted(true);
    };

    const video = acquireInlineVideo(videoKey, item.url, slot, handleReturnFromViewer);
    videoRef.current = video;
    setIsMuted(video.muted);

    const syncDimensions = () => {
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setIntrinsicRatio(video.videoWidth / video.videoHeight);
      }
    };

    const handleLoadedMetadata = () => {
      syncDimensions();
      setHasError(false);
    };

    const handleResize = () => {
      syncDimensions();
    };

    const handleVolumeChange = () => {
      setIsMuted(video.muted || video.volume === 0);
    };

    const handleError = () => {
      console.warn('[PostMedia] inline video error:', item.url, video.error);
      setHasError(true);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('resize', handleResize);
    video.addEventListener('volumechange', handleVolumeChange);
    video.addEventListener('error', handleError);

    if (video.readyState >= 1) {
      syncDimensions();
    }

    return () => {
      video.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video.removeEventListener('resize', handleResize);
      video.removeEventListener('volumechange', handleVolumeChange);
      video.removeEventListener('error', handleError);
      releaseInlineHost(videoKey, slot);
      videoRef.current = null;
    };
  }, [videoKey, item.url]);

  // Pause inline video immediately whenever any fullscreen viewer opens
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (isLightboxOpen && video.parentElement === videoSlotRef.current && !video.paused) {
      video.pause();
    }
  }, [isLightboxOpen]);

  // Muted autoplay when scrolled into view, auto-pause when scrolled out (original Threads behavior)
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        const video = videoRef.current;
        if (!entry || !video) return;

        const isOwnedInline = video.parentElement === videoSlotRef.current;
        isVisibleRef.current = entry.isIntersecting;

        if (!isOwnedInline) return;

        if (entry.isIntersecting) {
          if (!isLightboxOpenRef.current && !suppressAutoplayRef.current && !hasError) {
            void video.play().catch(() => {
              // Autoplay can be blocked before first user gesture; stay cleanly on first frame
            });
          }
        } else {
          suppressAutoplayRef.current = false;
          if (!video.paused) {
            video.pause();
          }
        }
      },
      { threshold: 0.45 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [hasError]);

  const displayRatio = clampAspectRatio(intrinsicRatio);

  const handleMuteToggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const video = videoRef.current;
    if (!video || hasError) return;

    const nextMuted = !video.muted;
    if (!nextMuted) {
      muteOtherInlineVideos(videoKey);
      if (video.volume === 0) {
        video.volume = 1;
      }
    }
    video.muted = nextMuted;
    setIsMuted(nextMuted);

    // If the user explicitly unmutes a paused inline video, start playing inline
    if (!nextMuted && video.paused) {
      suppressAutoplayRef.current = false;
      void video.play().catch(() => {});
    }
  };

  const handleOpenFullscreen = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (hasError) return;

    // Ignore clicks coming from the mute or retry buttons
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-video-control="true"]')) return;

    // Prevent accidental rapid double-tap conflicts
    const now = Date.now();
    if (now - lastExpandTapRef.current < 320) return;
    lastExpandTapRef.current = now;

    pauseAllInlineVideos(videoKey);
    onExpand(videoKey, isMuted);
  };

  const handleRetry = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setHasError(false);
    suppressAutoplayRef.current = false;
    reloadInlineVideo(videoKey, item.url);
  };

  const frameStyle: React.CSSProperties = isMulti
    ? { aspectRatio: `${displayRatio}` }
    : {
        aspectRatio: `${displayRatio}`,
        width: `min(100%, calc(var(--media-max-h) * ${displayRatio}))`,
      };

  return (
    <div
      ref={containerRef}
      style={frameStyle}
      onClick={handleOpenFullscreen}
      role="button"
      tabIndex={0}
      aria-label={locale === 'ru' ? 'Открыть видео на весь экран' : 'Open fullscreen video'}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          if (!hasError) {
            pauseAllInlineVideos(videoKey);
            onExpand(videoKey, isMuted);
          }
        }
      }}
      className={`relative rounded-[12px] overflow-hidden border border-[var(--border)] bg-[var(--surface-elevated)] select-none cursor-pointer ${
        isMulti ? 'h-full w-auto max-w-[85%] shrink-0 snap-start' : 'max-w-full'
      }`}
    >
      {/* Imperative video host (keeps single live HTMLVideoElement without React DOM conflicts) */}
      <div
        ref={videoSlotRef}
        className={`w-full h-full ${hasError ? 'hidden' : 'block'}`}
      />

      {hasError ? (
        <div
          data-video-control="true"
          onClick={(e) => e.stopPropagation()}
          className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2.5 p-4 text-center bg-[var(--surface-elevated)] text-[var(--muted)]"
        >
          <p className="text-[13px]">
            {locale === 'ru' ? 'Не удалось загрузить видео' : 'Could not load video'}
          </p>
          <button
            type="button"
            data-video-control="true"
            onClick={handleRetry}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{locale === 'ru' ? 'Повторить' : 'Retry'}</span>
          </button>
        </div>
      ) : (
        /* ONLY control in inline feed: small circular Mute/Unmute button in bottom-right corner */
        <button
          type="button"
          data-video-control="true"
          onClick={handleMuteToggle}
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={
            isMuted
              ? locale === 'ru'
                ? 'Включить звук'
                : 'Unmute video'
              : locale === 'ru'
                ? 'Выключить звук'
                : 'Mute video'
          }
          className="absolute right-2.5 bottom-2.5 z-10 w-7 h-7 rounded-full bg-black/62 hover:bg-black/80 backdrop-blur-sm text-white flex items-center justify-center transition-transform active:scale-90 cursor-pointer"
        >
          {isMuted ? (
            <VolumeX className="w-3.5 h-3.5" strokeWidth={2} />
          ) : (
            <Volume2 className="w-3.5 h-3.5" strokeWidth={2} />
          )}
        </button>
      )}
    </div>
  );
};

interface FeedImageItemProps {
  item: PostMediaItem;
  isMulti: boolean;
  onExpand: () => void;
}

const FeedImageItem: React.FC<FeedImageItemProps> = ({ item, isMulti, onExpand }) => {
  const { locale } = useTranslation();
  const [intrinsicRatio, setIntrinsicRatio] = useState<number>(() => getFallbackAspectRatio(item));
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setIntrinsicRatio(getFallbackAspectRatio(item));
    setHasError(false);
  }, [item.id, item.width, item.height, item.aspectRatio, item.type]);

  const displayRatio = clampAspectRatio(intrinsicRatio);

  const frameStyle: React.CSSProperties = isMulti
    ? { aspectRatio: `${displayRatio}` }
    : {
        aspectRatio: `${displayRatio}`,
        width: `min(100%, calc(var(--media-max-h) * ${displayRatio}))`,
      };

  return (
    <div
      style={frameStyle}
      onClick={(e) => {
        e.stopPropagation();
        if (!hasError) onExpand();
      }}
      className={`relative rounded-[12px] overflow-hidden border border-[var(--border)] bg-[var(--surface-elevated)] cursor-pointer ${
        isMulti ? 'h-full w-auto max-w-[85%] shrink-0 snap-start' : 'max-w-full'
      }`}
    >
      {hasError ? (
        <div className="w-full h-full min-h-[160px] flex items-center justify-center p-4 text-center text-[13px] text-[var(--muted)]">
          {locale === 'ru' ? 'Изображение недоступно' : 'Image unavailable'}
        </div>
      ) : (
        <img
          src={item.url}
          alt={item.alt || ''}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0 && img.naturalHeight > 0) {
              setIntrinsicRatio(img.naturalWidth / img.naturalHeight);
            }
          }}
          onError={() => {
            console.warn('[PostMedia] image failed to load:', item.url);
            setHasError(true);
          }}
          className="w-full h-full object-cover block"
        />
      )}
    </div>
  );
};

/**
 * Threads-faithful media renderer:
 * - Preserves true intrinsic video/image orientation & aspect ratio
 * - Inline videos show ONLY the video + bottom-right Mute/Unmute button
 * - Tapping video opens Fullscreen Video Viewer reusing the live HTMLVideoElement
 */
export const PostMedia: React.FC<PostMediaProps> = ({ media }) => {
  const openLightbox = useAppStore((s) => s.openLightbox);

  if (!media || media.length === 0) return null;

  const isMulti = media.length > 1;

  return (
    <div
      data-no-tab-swipe={isMulti ? 'true' : undefined}
      className={`mt-2.5 ${
        isMulti
          ? 'flex items-stretch gap-2 h-[260px] sm:h-[320px] overflow-x-auto no-scrollbar snap-x snap-mandatory'
          : 'flex flex-col items-start gap-2'
      }`}
    >
      {media.map((item, idx) =>
        item.type === 'video' ? (
          <FeedVideoPlayer
            key={item.id}
            item={item}
            isMulti={isMulti}
            onExpand={(videoKey, initialMuted) =>
              openLightbox({ items: media, index: idx, videoKey, initialMuted })
            }
          />
        ) : (
          <FeedImageItem
            key={item.id}
            item={item}
            isMulti={isMulti}
            onExpand={() => openLightbox({ items: media, index: idx })}
          />
        )
      )}
    </div>
  );
};
