import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { PostMediaItem } from '../../types';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import {
  claimVideoForViewer,
  returnVideoFromViewer,
} from '../../services/videoElementRegistry';

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

interface FullscreenVideoStageProps {
  item: PostMediaItem;
  videoKey?: string;
  onClose: () => void;
  hasMultipleSlides: boolean;
}

const FullscreenVideoStage: React.FC<FullscreenVideoStageProps> = ({
  item,
  videoKey,
  onClose,
  hasMultipleSlides,
}) => {
  const { locale } = useTranslation();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const videoSlotRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const isScrubbingRef = useRef(false);
  const pointerOverControlsRef = useRef(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(item.durationSec ?? 0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [hasError, setHasError] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    clearHideTimer();
    const video = videoRef.current;
    if (!video || video.paused || isScrubbingRef.current || pointerOverControlsRef.current) {
      return;
    }
    hideTimerRef.current = window.setTimeout(() => {
      if (!isScrubbingRef.current && !pointerOverControlsRef.current) {
        setControlsVisible(false);
      }
    }, 2800);
  }, [clearHideTimer]);

  const wakeControls = useCallback(() => {
    setControlsVisible(true);
    scheduleAutoHide();
  }, [scheduleAutoHide]);

  // Attach shared HTMLVideoElement (or create a managed standalone one if opened without videoKey)
  useLayoutEffect(() => {
    const slot = videoSlotRef.current;
    if (!slot) return undefined;

    let borrowedKey: string | null = null;
    let video: HTMLVideoElement | null = null;

    if (videoKey) {
      video = claimVideoForViewer(videoKey, slot);
      if (video) {
        borrowedKey = videoKey;
      }
    }

    let createdLocally = false;
    if (!video) {
      createdLocally = true;
      video = document.createElement('video');
      video.src = item.url;
      video.controls = false;
      video.playsInline = true;
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      video.preload = 'auto';
      video.className = 'w-full h-full object-contain block bg-black select-none';
      slot.replaceChildren(video);
    }

    videoRef.current = video;
    setHasError(false);

    const syncFromVideo = () => {
      if (!video) return;
      setIsPlaying(!video.paused && !video.ended);
      setCurrentTime(video.currentTime || 0);
      if (Number.isFinite(video.duration) && video.duration > 0) {
        setDuration(video.duration);
      }
      setIsMuted(video.muted || video.volume === 0);
      setVolume(video.muted ? 0 : video.volume);
      if (video.buffered.length > 0) {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1));
      }
    };

    const handleLoadedMetadata = () => syncFromVideo();
    const handleTimeUpdate = () => {
      if (!isScrubbingRef.current && video) {
        setCurrentTime(video.currentTime || 0);
      }
    };
    const handleProgress = () => {
      if (video && video.buffered.length > 0) {
        setBufferedEnd(video.buffered.end(video.buffered.length - 1));
      }
    };
    const handlePlay = () => {
      setIsPlaying(true);
      scheduleAutoHide();
    };
    const handlePause = () => {
      setIsPlaying(false);
      clearHideTimer();
      setControlsVisible(true);
    };
    const handleEnded = () => {
      setIsPlaying(false);
      clearHideTimer();
      setControlsVisible(true);
    };
    const handleVolumeChange = () => {
      if (!video) return;
      setIsMuted(video.muted || video.volume === 0);
      setVolume(video.muted ? 0 : video.volume);
    };
    const handleError = () => {
      console.warn('[MediaLightbox] video playback error:', item.url, video?.error);
      setHasError(true);
      setIsPlaying(false);
      setControlsVisible(true);
    };

    video.addEventListener('loadedmetadata', handleLoadedMetadata);
    video.addEventListener('durationchange', handleLoadedMetadata);
    video.addEventListener('timeupdate', handleTimeUpdate);
    video.addEventListener('progress', handleProgress);
    video.addEventListener('play', handlePlay);
    video.addEventListener('pause', handlePause);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('volumechange', handleVolumeChange);
    video.addEventListener('error', handleError);

    syncFromVideo();

    // Start playback cleanly with sound on direct user open; fall back to muted only if browser blocks audio
    if (video.volume === 0) {
      video.volume = 1;
    }
    video.muted = false;
    void video
      .play()
      .then(() => {
        syncFromVideo();
        scheduleAutoHide();
      })
      .catch(() => {
        if (!video) return;
        video.muted = true;
        setIsMuted(true);
        void video.play().catch((err) => {
          console.warn('[MediaLightbox] autoplay fallback failed:', err);
          setControlsVisible(true);
        });
      });

    return () => {
      clearHideTimer();
      video?.removeEventListener('loadedmetadata', handleLoadedMetadata);
      video?.removeEventListener('durationchange', handleLoadedMetadata);
      video?.removeEventListener('timeupdate', handleTimeUpdate);
      video?.removeEventListener('progress', handleProgress);
      video?.removeEventListener('play', handlePlay);
      video?.removeEventListener('pause', handlePause);
      video?.removeEventListener('ended', handleEnded);
      video?.removeEventListener('volumechange', handleVolumeChange);
      video?.removeEventListener('error', handleError);

      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }

      if (borrowedKey) {
        returnVideoFromViewer(borrowedKey);
      } else if (createdLocally && video) {
        video.pause();
        video.muted = true;
        video.removeAttribute('src');
        video.load();
        if (video.parentElement === slot) {
          slot.removeChild(video);
        }
      }
      videoRef.current = null;
    };
  }, [item.url, videoKey, reloadNonce, clearHideTimer, scheduleAutoHide]);

  // Track native fullscreen changes
  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || hasError) return;
    if (video.paused || video.ended) {
      if (video.ended) {
        video.currentTime = 0;
      }
      void video.play().catch((err) => {
        console.warn('[MediaLightbox] play failed:', err);
      });
    } else {
      video.pause();
    }
    wakeControls();
  }, [hasError, wakeControls]);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.muted || video.volume === 0) {
      video.muted = false;
      if (video.volume === 0) {
        video.volume = 1;
      }
    } else {
      video.muted = true;
    }
    wakeControls();
  }, [wakeControls]);

  const handleVolumeSlider = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const nextVol = Number(e.target.value);
    if (!video || !Number.isFinite(nextVol)) return;
    video.volume = Math.min(1, Math.max(0, nextVol));
    video.muted = nextVol === 0;
    wakeControls();
  };

  const handleSeekChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const video = videoRef.current;
    const nextTime = Number(e.target.value);
    if (!video || !Number.isFinite(nextTime)) return;
    video.currentTime = nextTime;
    setCurrentTime(nextTime);
    wakeControls();
  };

  const toggleFullscreen = useCallback(() => {
    const stage = stageRef.current;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!stage) return;

    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    } else if (typeof stage.requestFullscreen === 'function') {
      void stage.requestFullscreen().catch(() => {
        if (video && typeof video.webkitEnterFullscreen === 'function') {
          video.webkitEnterFullscreen();
        }
      });
    } else if (video && typeof video.webkitEnterFullscreen === 'function') {
      video.webkitEnterFullscreen();
    }
    wakeControls();
  }, [wakeControls]);

  // Video keyboard shortcuts (Escape stop+close, Space/K play-pause, M mute, F fullscreen, Left/Right seek on single video)
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        const video = videoRef.current;
        if (video) {
          video.pause();
          video.muted = true;
        }
        return;
      }
      if (e.key === ' ' || e.key.toLowerCase() === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        toggleMute();
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (!hasMultipleSlides && e.key === 'ArrowLeft') {
        e.preventDefault();
        const video = videoRef.current;
        if (video) {
          video.currentTime = Math.max(0, video.currentTime - 5);
          wakeControls();
        }
      } else if (!hasMultipleSlides && e.key === 'ArrowRight') {
        e.preventDefault();
        const video = videoRef.current;
        if (video) {
          video.currentTime = Math.min(video.duration || duration || 0, video.currentTime + 5);
          wakeControls();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [togglePlay, toggleMute, toggleFullscreen, hasMultipleSlides, duration, wakeControls]);

  const handleVideoSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    togglePlay();
  };

  const handleRetry = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setHasError(false);
    const video = videoRef.current;
    if (video) {
      video.load();
      void video.play().catch(() => {});
    } else {
      setReloadNonce((n) => n + 1);
    }
  };

  const handleImmediateClose = useCallback(() => {
    const video = videoRef.current;
    if (video) {
      video.pause();
      video.muted = true;
    }
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => {});
    }
    onClose();
  }, [onClose]);

  const safeDuration = duration > 0 ? duration : 0;
  const progressPct = safeDuration > 0 ? Math.min(100, (currentTime / safeDuration) * 100) : 0;
  const bufferedPct = safeDuration > 0 ? Math.min(100, (bufferedEnd / safeDuration) * 100) : 0;

  return (
    <div
      ref={stageRef}
      onMouseMove={wakeControls}
      onTouchStart={wakeControls}
      onClick={(e) => e.stopPropagation()}
      className="relative w-full h-full flex items-center justify-center bg-black select-none overflow-hidden"
    >
      {/* Top-left Close button (matching original Threads Fullscreen Viewer) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          handleImmediateClose();
        }}
        aria-label={locale === 'ru' ? 'Закрыть' : 'Close'}
        className={`fixed top-[max(1rem,env(safe-area-inset-top))] left-4 z-30 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 backdrop-blur-md text-white flex items-center justify-center transition-opacity duration-200 cursor-pointer ${
          controlsVisible ? 'opacity-100' : 'opacity-65 hover:opacity-100'
        }`}
      >
        <X className="w-5 h-5" />
      </button>

      {/* Centered aspect-preserving video canvas (letterbox/pillarbox in black, never stretched or rotated) */}
      <div
        onClick={handleVideoSurfaceClick}
        className="w-full h-full flex items-center justify-center cursor-pointer"
      >
        {hasError ? (
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex flex-col items-center justify-center gap-3 px-6 py-8 text-center text-white/80"
          >
            <p className="text-[14px]">
              {locale === 'ru' ? 'Не удалось воспроизвести видео' : 'Could not play video'}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full bg-white/15 hover:bg-white/25 text-white text-[13px] font-medium cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>{locale === 'ru' ? 'Повторить' : 'Retry'}</span>
            </button>
          </div>
        ) : (
          <div
            ref={videoSlotRef}
            className="w-full h-full max-w-[100vw] max-h-[100dvh] flex items-center justify-center"
          />
        )}
      </div>

      {/* Sleek, unobtrusive bottom playback bar with smooth auto-hide */}
      {!hasError && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseEnter={() => {
            pointerOverControlsRef.current = true;
            clearHideTimer();
            setControlsVisible(true);
          }}
          onMouseLeave={() => {
            pointerOverControlsRef.current = false;
            scheduleAutoHide();
          }}
          className={`absolute inset-x-0 bottom-0 z-20 pt-14 pb-[max(1rem,env(safe-area-inset-bottom))] px-4 sm:px-6 bg-gradient-to-t from-black/85 via-black/45 to-transparent transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <div className="mx-auto w-full max-w-[820px] flex flex-col gap-2">
            {/* Interactive Timeline Scrubber */}
            <div className="group/scrub relative w-full h-5 flex items-center">
              <div className="relative w-full h-[3.5px] group-hover/scrub:h-[5px] transition-all rounded-full bg-white/25 overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-white/35 rounded-full"
                  style={{ width: `${bufferedPct}%` }}
                />
                <div
                  className="absolute inset-y-0 left-0 bg-white rounded-full"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              {/* Tactile thumb indicator */}
              <div
                className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white shadow-sm opacity-95 group-hover/scrub:scale-110 transition-transform"
                style={{ left: `${progressPct}%` }}
              />
              <input
                type="range"
                min={0}
                max={safeDuration || 1}
                step={0.05}
                value={Math.min(currentTime, safeDuration || 1)}
                onPointerDown={() => {
                  isScrubbingRef.current = true;
                  clearHideTimer();
                }}
                onPointerUp={() => {
                  isScrubbingRef.current = false;
                  scheduleAutoHide();
                }}
                onChange={handleSeekChange}
                aria-label={locale === 'ru' ? 'Временная шкала видео' : 'Video timeline'}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
            </div>

            {/* Bottom Controls Row: Play/Pause, Current/Total Time, Volume, Fullscreen */}
            <div className="flex items-center justify-between gap-3 text-white">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={
                    isPlaying
                      ? locale === 'ru'
                        ? 'Пауза'
                        : 'Pause'
                      : locale === 'ru'
                        ? 'Воспроизвести'
                        : 'Play'
                  }
                  className="w-9 h-9 rounded-full hover:bg-white/12 flex items-center justify-center text-white transition-colors active:scale-95 cursor-pointer shrink-0"
                >
                  {isPlaying ? (
                    <Pause className="w-[19px] h-[19px]" fill="currentColor" />
                  ) : (
                    <Play className="w-[19px] h-[19px] ml-0.5" fill="currentColor" />
                  )}
                </button>

                <span className="text-[13px] font-medium text-white/90 tabular-nums whitespace-nowrap">
                  {formatTime(currentTime)}
                  <span className="text-white/50 mx-1">/</span>
                  <span className="text-white/70">{formatTime(safeDuration)}</span>
                </span>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {/* Volume button + subtle desktop slider */}
                <div className="group/vol flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={
                      isMuted
                        ? locale === 'ru'
                          ? 'Включить звук'
                          : 'Unmute'
                        : locale === 'ru'
                          ? 'Выключить звук'
                          : 'Mute'
                    }
                    className="w-9 h-9 rounded-full hover:bg-white/12 flex items-center justify-center text-white transition-colors active:scale-95 cursor-pointer"
                  >
                    {isMuted || volume === 0 ? (
                      <VolumeX className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    ) : volume < 0.5 ? (
                      <Volume1 className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    ) : (
                      <Volume2 className="w-[19px] h-[19px]" strokeWidth={1.9} />
                    )}
                  </button>

                  <div className="hidden sm:flex items-center w-[72px] h-5 relative">
                    <div className="w-full h-[3px] rounded-full bg-white/25 overflow-hidden">
                      <div
                        className="h-full bg-white rounded-full"
                        style={{ width: `${Math.round((isMuted ? 0 : volume) * 100)}%` }}
                      />
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={isMuted ? 0 : volume}
                      onChange={handleVolumeSlider}
                      aria-label={locale === 'ru' ? 'Громкость' : 'Volume'}
                      className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Native Fullscreen Toggle */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label={
                    isFullscreen
                      ? locale === 'ru'
                        ? 'Выйти из полноэкранного режима'
                        : 'Exit fullscreen'
                      : locale === 'ru'
                        ? 'Полноэкранный режим'
                        : 'Enter fullscreen'
                  }
                  className="w-9 h-9 rounded-full hover:bg-white/12 flex items-center justify-center text-white transition-colors active:scale-95 cursor-pointer"
                >
                  {isFullscreen ? (
                    <Minimize className="w-[18px] h-[18px]" strokeWidth={1.9} />
                  ) : (
                    <Maximize className="w-[18px] h-[18px]" strokeWidth={1.9} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const MediaLightbox: React.FC = () => {
  const lightbox = useAppStore((s) => s.lightbox);
  const setLightboxIndex = useAppStore((s) => s.setLightboxIndex);
  const closeLightbox = useAppStore((s) => s.closeLightbox);
  const { t } = useTranslation();

  useEffect(() => {
    if (!lightbox) return;
    const hasMulti = lightbox.items.length > 1;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeLightbox();
      }
      if (hasMulti && e.key === 'ArrowLeft' && lightbox.index > 0) {
        setLightboxIndex(lightbox.index - 1);
      }
      if (hasMulti && e.key === 'ArrowRight' && lightbox.index < lightbox.items.length - 1) {
        setLightboxIndex(lightbox.index + 1);
      }
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [lightbox, closeLightbox, setLightboxIndex]);

  const current = lightbox ? lightbox.items[lightbox.index] : null;
  const hasPrev = Boolean(lightbox && lightbox.index > 0);
  const hasNext = Boolean(lightbox && lightbox.index < lightbox.items.length - 1);
  const isVideo = current?.type === 'video';
  // Only borrow the feed videoKey if it matches the currently displayed item
  const activeVideoKey =
    isVideo && lightbox?.videoKey && lightbox.videoKey.startsWith(`${current.id}::`)
      ? lightbox.videoKey
      : undefined;

  return (
    <AnimatePresence>
      {lightbox && current && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={closeLightbox}
          role="dialog"
          aria-modal="true"
          aria-label={current.alt || 'Media viewer'}
          className={`fixed inset-0 z-[70] flex items-center justify-center ${
            isVideo ? 'bg-black p-0' : 'bg-black/95 p-4 sm:p-10'
          }`}
        >
          {/* Close button for images (video stage renders its own coordinated close button) */}
          {!isVideo && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                closeLightbox();
              }}
              aria-label={t.common.close}
              className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 z-30 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}

          {/* Left arrow for multi-media carousels */}
          {hasPrev && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex(lightbox.index - 1);
              }}
              aria-label={t.common.previous}
              className="fixed left-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {/* Media content */}
          {isVideo ? (
            <motion.div
              key={current.id}
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.985 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full h-full flex items-center justify-center"
            >
              <FullscreenVideoStage
                item={current}
                videoKey={activeVideoKey}
                onClose={closeLightbox}
                hasMultipleSlides={lightbox.items.length > 1}
              />
            </motion.div>
          ) : (
            <motion.div
              key={current.id}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="max-w-[92vw] max-h-[88vh] flex items-center justify-center"
            >
              <img
                src={current.url}
                alt={current.alt}
                referrerPolicy="no-referrer"
                className="w-auto h-auto max-w-[92vw] max-h-[88vh] object-contain rounded-[10px] select-none"
              />
            </motion.div>
          )}

          {/* Right arrow for multi-media carousels */}
          {hasNext && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLightboxIndex(lightbox.index + 1);
              }}
              aria-label={t.common.next}
              className="fixed right-4 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {/* Counter indicator for multi-media carousels */}
          {lightbox.items.length > 1 && (
            <div
              className={`fixed left-1/2 -translate-x-1/2 z-30 text-[13px] font-medium text-white/80 tabular-nums pointer-events-none ${
                isVideo ? 'top-[max(1.25rem,env(safe-area-inset-top))]' : 'bottom-5'
              }`}
            >
              {lightbox.index + 1} / {lightbox.items.length}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
