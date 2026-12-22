import React, { useEffect, useState } from 'react';
import { MapPin, Navigation, Search, X } from 'lucide-react';
import { LocationItem } from '../../types';
import { useTranslation } from '../../features/localization/useTranslation';

interface LocationPickerProps {
  selectedLocation: LocationItem | null;
  onSelectLocation: (loc: LocationItem) => void;
  onBack: () => void;
  locations?: LocationItem[];
}

/**
 * «Выберите место» sub-screen matching Video 4 (00:13–00:14).
 * Zero fabricated places — ready for a real Places API integration.
 */
export const LocationPicker: React.FC<LocationPickerProps> = ({
  selectedLocation,
  onSelectLocation,
  onBack,
  locations = [],
}) => {
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const { t } = useTranslation();

  useEffect(() => {
    if (!query.trim()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(() => setLoading(false), 220);
    return () => window.clearTimeout(timer);
  }, [query]);

  const filtered = locations.filter((loc) => {
    if (!query.trim()) return true;
    return loc.name.toLowerCase().includes(query.toLowerCase());
  });

  const handleConfirm = () => {
    if (filtered.length > 0) {
      onSelectLocation(filtered[0]);
      onBack();
    }
  };

  return (
    <div className="flex flex-col h-[560px] max-h-[82vh]">
      {/* Header matching 00:14: X close/back left, centered «Выберите место» */}
      <div className="h-[54px] px-4 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onBack}
          aria-label={t.common.back}
          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
        >
          <X className="w-[18px] h-[18px]" />
        </button>
        <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
          {t.composer.location.title}
        </h2>
        <span className="w-8" aria-hidden="true" />
      </div>

      {/* Search Row with right confirm arrow icon (00:14) */}
      <div className="px-4 py-3 border-b border-[var(--border)] flex items-center gap-2 shrink-0">
        <div className="relative flex-1 flex items-center">
          <Search className="w-4 h-4 text-[var(--muted)] absolute left-3 pointer-events-none" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirm();
            }}
            placeholder={t.composer.location.searchPlaceholder}
            className="w-full h-[38px] pl-9 pr-8 rounded-[10px] bg-transparent text-[16px] md:text-[14.5px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t.common.close}
              className="absolute right-2 w-5 h-5 rounded-full bg-[var(--surface-active)] text-[var(--muted)] hover:text-[var(--foreground)] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleConfirm}
          disabled={filtered.length === 0}
          aria-label={t.composer.location.confirm}
          title={t.composer.location.confirm}
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
        >
          <Navigation className="w-[17px] h-[17px]" />
        </button>
      </div>

      {/* Large Scrollable Results Area */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {loading ? (
          <div className="space-y-3 animate-pulse">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 py-2">
                <div className="w-9 h-9 rounded-full bg-[var(--surface-hover)] shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 w-1/2 rounded bg-[var(--surface-hover)]" />
                  <div className="h-3 w-1/3 rounded bg-[var(--surface-hover)]/70" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-full border border-[var(--border-strong)] bg-[var(--background)] flex items-center justify-center text-[var(--muted)] mb-3.5">
              <MapPin className="w-5 h-5" />
            </div>
            <p className="text-[15px] font-semibold text-[var(--foreground)]">
              {t.composer.location.unavailableTitle}
            </p>
            <p className="mt-1.5 text-[13px] text-[var(--muted)] max-w-[300px] leading-relaxed">
              {t.composer.location.unavailableSub}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {filtered.map((loc) => {
              const active = selectedLocation?.id === loc.id;
              return (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => {
                    onSelectLocation(loc);
                    onBack();
                  }}
                  className={`w-full px-3 py-2.5 rounded-[12px] flex items-center gap-3 text-left transition-colors cursor-pointer ${
                    active ? 'bg-[var(--surface-active)]' : 'hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  <span className="w-9 h-9 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--muted)] shrink-0">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold text-[var(--foreground)] truncate">
                      {loc.name}
                    </p>
                    {loc.subtitle && (
                      <p className="text-[12.5px] text-[var(--muted)] truncate">
                        {loc.subtitle}
                      </p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
