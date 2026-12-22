import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Music, Pause, Play, Search, X } from 'lucide-react';
import { MusicTrack } from '../../types';
import { useTranslation } from '../../features/localization/useTranslation';

interface MusicPickerProps {
  selectedTrack: MusicTrack | null;
  onSelectTrack: (track: MusicTrack) => void;
  onBack: () => void;
  tracks?: MusicTrack[];
  onNotify?: (msg: string) => void;
}

/**
 * «Добавление музыки» sub-screen matching Video 4 (00:08–00:11).
 * Contains ZERO hardcoded demo tracks or fake audio playback.
 * Displays brief loading shimmer on open/search, then real tracks if provided by an API,
 * or an honest catalog-not-connected state.
 */
export const MusicPicker: React.FC<MusicPickerProps> = ({
  selectedTrack,
  onSelectTrack,
  onBack,
  tracks = [],
  onNotify,
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const { t } = useTranslation();

  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 260);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const filteredTracks = tracks.filter((track) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      track.title.toLowerCase().includes(q) || track.artist.toLowerCase().includes(q)
    );
  });

  const handleTogglePlay = (e: React.MouseEvent, track: MusicTrack) => {
    e.stopPropagation();
    if (!track.previewUrl) {
      onNotify?.(t.composer.music.noAudioPreview);
      return;
    }
    if (playingId === track.id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(track.previewUrl);
    audioRef.current = audio;
    audio.onended = () => setPlayingId(null);
    audio.play().catch(() => setPlayingId(null));
    setPlayingId(track.id);
  };

  return (
    <div className="flex flex-col h-[540px] max-h-[82vh]">
      {/* Header */}
      <div className="h-[54px] px-4 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.common.back}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
          {t.composer.music.title}
        </h2>
        <span className="w-8" aria-hidden="true" />
      </div>

      {/* Search Bar */}
      <div className="px-4 pt-3.5 pb-2 shrink-0">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.composer.music.searchPlaceholder}
            className="w-full h-[40px] pl-10 pr-9 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t.common.close}
              className="absolute right-2.5 w-5 h-5 rounded-full bg-[var(--surface-active)] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Section Title */}
      <div className="px-5 pt-2 pb-1.5 shrink-0">
        <p className="text-[14px] font-bold text-[var(--foreground)]">
          {t.composer.music.trending}
        </p>
      </div>

      {/* Scrollable Results / Loading Shimmer / Honest Empty State */}
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {loading ? (
          <div className="space-y-3 pt-1" aria-busy="true">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 py-1.5 animate-pulse">
                <div className="w-11 h-11 rounded-[8px] bg-[var(--surface-hover)] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-2/5 rounded bg-[var(--surface-hover)]" />
                  <div className="h-3 w-3/5 rounded bg-[var(--surface-hover)]/70" />
                </div>
                <div className="w-8 h-8 rounded-full bg-[var(--surface-hover)] shrink-0" />
              </div>
            ))}
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10">
            <div className="w-12 h-12 rounded-full border border-[var(--border-strong)] bg-[var(--background)] flex items-center justify-center text-[var(--muted)] mb-3.5">
              <Music className="w-5 h-5" />
            </div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.composer.music.unavailableTitle}
            </p>
            <p className="mt-1.5 text-[13px] text-[var(--muted)] max-w-[300px] leading-relaxed">
              {t.composer.music.unavailableSub}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {filteredTracks.map((track) => {
              const isSelected = selectedTrack?.id === track.id;
              const isPlaying = playingId === track.id;
              return (
                <div
                  key={track.id}
                  onClick={() => {
                    onSelectTrack(track);
                    onBack();
                  }}
                  className={`py-2.5 px-2 rounded-[10px] flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[var(--surface-active)]' : 'hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-[8px] bg-[var(--surface-hover)] border border-[var(--border)] flex items-center justify-center text-[var(--muted)] shrink-0">
                      <Music className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--foreground)] truncate">
                        {track.title}
                      </p>
                      <p className="text-[12.5px] text-[var(--muted)] truncate">
                        {track.artist} · {track.duration}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {track.explicit && (
                      <span className="text-[11px] font-medium text-[var(--muted)] px-1.5 py-0.5 rounded bg-[var(--surface-hover)]">
                        {t.composer.music.explicit}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => handleTogglePlay(e, track)}
                      aria-label={isPlaying ? 'Pause' : 'Play'}
                      className="w-8 h-8 rounded-full border border-[var(--border-strong)] flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
                    >
                      {isPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5 ml-0.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
