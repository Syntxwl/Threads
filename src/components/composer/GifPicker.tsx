import React, { useEffect, useState } from 'react';
import { ChevronLeft, Search, Sparkles, X } from 'lucide-react';
import { GifItem } from '../../types';
import { useTranslation } from '../../features/localization/useTranslation';

interface GifPickerProps {
  onSelectGif: (gif: GifItem) => void;
  onBack: () => void;
  gifs?: GifItem[];
}

/**
 * «Выберите GIF» sub-screen matching Video 4 (00:28–00:30).
 * Zero fabricated GIFs — displays search bar, brief loading state, and honest GIPHY API integration point.
 */
export const GifPicker: React.FC<GifPickerProps> = ({
  onSelectGif,
  onBack,
  gifs = [],
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const { t } = useTranslation();

  useEffect(() => {
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 240);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filtered = gifs.filter((g) =>
    !query.trim() ? true : g.title.toLowerCase().includes(query.toLowerCase())
  );

  return (
    <div className="flex flex-col h-[560px] max-h-[82vh]">
      {/* Header matching 00:29: < back left, centered «Выберите GIF» */}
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
          {t.composer.gif.title}
        </h2>
        <span className="w-8" aria-hidden="true" />
      </div>

      {/* GIPHY Search Input */}
      <div className="px-4 py-3 border-b border-[var(--border)] shrink-0">
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.composer.gif.searchPlaceholder}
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

      {/* Results Area */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="grid grid-cols-2 gap-2.5 animate-pulse">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-[116px] rounded-[12px] bg-[var(--surface-hover)]" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-full border border-[var(--border-strong)] bg-[var(--background)] flex items-center justify-center text-[var(--muted)] mb-3.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.composer.gif.unavailableTitle}
            </p>
            <p className="mt-1.5 text-[13px] text-[var(--muted)] max-w-[300px] leading-relaxed">
              {t.composer.gif.unavailableSub}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {filtered.map((gif) => (
              <button
                key={gif.id}
                type="button"
                onClick={() => {
                  onSelectGif(gif);
                  onBack();
                }}
                className="rounded-[12px] overflow-hidden border border-[var(--border)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                <img src={gif.url} alt={gif.title} className="w-full h-[120px] object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
