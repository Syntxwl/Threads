import React from 'react';
import { ChevronDown, X } from 'lucide-react';
import { ComposerPollDraft } from '../../types';
import { useTranslation } from '../../features/localization/useTranslation';

interface PollEditorProps {
  poll: ComposerPollDraft;
  onChange: (next: ComposerPollDraft) => void;
  onRemove: () => void;
}

const DURATION_OPTIONS: ComposerPollDraft['durationHours'][] = [1, 12, 24, 72, 168];

/**
 * Inline Poll Editor inside Composer matching Video 4 (00:20–00:22).
 * Supports dynamic option creation/removal (2–4+ options), duration selection, and clean removal.
 */
export const PollEditor: React.FC<PollEditorProps> = ({ poll, onChange, onRemove }) => {
  const { t } = useTranslation();

  const durationLabel = (hours: ComposerPollDraft['durationHours']) => {
    if (hours === 1) return t.composer.poll1h;
    if (hours === 12) return t.composer.poll12h;
    if (hours === 24) return t.composer.poll24h;
    if (hours === 72) return t.composer.poll3d;
    return t.composer.poll7d;
  };

  const handleOptionChange = (index: number, value: string) => {
    const nextOptions = poll.options.map((opt, idx) => (idx === index ? value : opt));
    onChange({ ...poll, options: nextOptions });
  };

  const handleAddOption = () => {
    if (poll.options.length >= 6) return;
    onChange({ ...poll, options: [...poll.options, ''] });
  };

  const handleRemoveOption = (index: number) => {
    if (poll.options.length <= 2) return;
    onChange({
      ...poll,
      options: poll.options.filter((_, idx) => idx !== index),
    });
  };

  const cycleDuration = () => {
    const idx = DURATION_OPTIONS.indexOf(poll.durationHours);
    const next = DURATION_OPTIONS[(idx + 1) % DURATION_OPTIONS.length];
    onChange({ ...poll, durationHours: next });
  };

  const placeholderFor = (index: number) => {
    if (index === 0) return t.composer.pollYes;
    if (index === 1) return t.composer.pollNo;
    return `${t.composer.pollOption} ${index + 1}`;
  };

  return (
    <div className="mt-2.5 space-y-2">
      {poll.options.map((opt, idx) => (
        <div key={idx} className="relative flex items-center">
          <input
            type="text"
            value={opt}
            onChange={(e) => handleOptionChange(idx, e.target.value)}
            placeholder={placeholderFor(idx)}
            className="w-full h-[42px] px-3.5 pr-9 rounded-[11px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none transition-colors"
          />
          {poll.options.length > 2 && (
            <button
              type="button"
              onClick={() => handleRemoveOption(idx)}
              aria-label={t.common.close}
              className="absolute right-2.5 w-6 h-6 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}

      {poll.options.length < 6 && (
        <button
          type="button"
          onClick={handleAddOption}
          className="w-full h-[42px] px-3.5 rounded-[11px] bg-transparent border border-dashed border-[var(--border-strong)] text-left text-[14px] text-[var(--muted)] hover:text-[var(--foreground)] hover:border-[var(--muted)] transition-colors cursor-pointer"
        >
          {t.composer.addPollOption}
        </button>
      )}

      <div className="pt-1 flex items-center justify-between gap-2 text-[12.5px] text-[var(--muted)]">
        <button
          type="button"
          onClick={cycleDuration}
          className="inline-flex items-center gap-1 hover:text-[var(--foreground)] transition-colors cursor-pointer"
        >
          <span>
            {t.composer.pollEndsIn} {durationLabel(poll.durationHours)}
          </span>
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onRemove}
          className="hover:text-[var(--foreground)] transition-colors cursor-pointer"
        >
          {t.composer.removePoll}
        </button>
      </div>
    </div>
  );
};
