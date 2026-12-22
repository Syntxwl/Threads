import React, { useState } from 'react';
import { TextAttachment } from '../../types';
import { useTranslation } from '../../features/localization/useTranslation';

interface TextAttachmentEditorProps {
  initialValue: TextAttachment | null;
  onSave: (attachment: TextAttachment | null) => void;
  onCancel: () => void;
}

/**
 * «Вложение с текстом» sub-screen matching Video 4 (00:15–00:16).
 * Preserves long-form text title and body inside the unified Composer draft.
 */
export const TextAttachmentEditor: React.FC<TextAttachmentEditorProps> = ({
  initialValue,
  onSave,
  onCancel,
}) => {
  const [title, setTitle] = useState(initialValue?.title ?? '');
  const [body, setBody] = useState(initialValue?.body ?? '');
  const { t } = useTranslation();

  const canSave = title.trim().length > 0 || body.trim().length > 0;

  const handleDone = () => {
    if (!canSave) {
      onSave(null);
      return;
    }
    onSave({ title: title.trim(), body });
  };

  return (
    <div className="flex flex-col h-[560px] max-h-[82vh]">
      {/* Header matching 00:16: Отмена left, Вложение с текстом center, Готово right */}
      <div className="h-[54px] px-5 border-b border-[var(--border)] flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={onCancel}
          className="text-[15px] text-[var(--foreground)] hover:opacity-75 transition-opacity cursor-pointer"
        >
          {t.composer.cancel}
        </button>
        <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
          {t.composer.textAttachment.title}
        </h2>
        <button
          type="button"
          onClick={handleDone}
          disabled={!canSave}
          className="text-[15px] font-semibold text-[var(--foreground)] disabled:text-[var(--muted)] disabled:opacity-50 hover:opacity-80 transition-opacity cursor-pointer disabled:cursor-not-allowed"
        >
          {t.composer.done}
        </button>
      </div>

      {/* Large Editorial Surface */}
      <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col">
        <input
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t.composer.textAttachment.titlePlaceholder}
          className="w-full bg-transparent text-[19px] font-bold tracking-[-0.015em] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none"
        />

        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={t.composer.textAttachment.bodyPlaceholder}
          className="w-full flex-1 mt-3 bg-transparent text-[16px] md:text-[15px] leading-[1.6] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none resize-none min-h-[340px]"
        />
      </div>

      {/* Subtle footer counter */}
      <div className="px-6 py-2.5 border-t border-[var(--border)] flex items-center justify-between text-[12px] text-[var(--muted)] shrink-0">
        <span className="tabular-nums">
          {body.length} {t.composer.textAttachment.characters}
        </span>
        {initialValue && (
          <button
            type="button"
            onClick={() => onSave(null)}
            className="text-[var(--danger)] hover:underline cursor-pointer font-medium"
          >
            {t.composer.textAttachment.remove}
          </button>
        )}
      </div>
    </div>
  );
};
