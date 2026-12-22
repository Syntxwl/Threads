import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Button } from '../buttons/Button';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { searchService } from '../../services/searchService';

export const ReportProblemModal: React.FC = () => {
  const isOpen = useAppStore((s) => s.isReportProblemOpen);
  const setOpen = useAppStore((s) => s.setReportProblemOpen);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const isBackendConnected = useAppStore((s) => s.isBackendConnected);
  const pushToast = useAppStore((s) => s.pushToast);
  const { t, locale } = useTranslation();

  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setDetails('');
    setError(null);
    setSubmitting(false);
    setOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = details.trim();
    if (!trimmed || submitting) return;

    if (!isBackendConnected || !currentUserId) {
      setError(t.backend.unavailableAction);
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await searchService.submitReport({
        reporterId: currentUserId,
        targetType: 'app_problem',
        reason: 'app_problem',
        details: trimmed,
      });
      if (!res.ok) {
        setError(
          res.message ||
            (locale === 'ru' ? 'Не удалось отправить отчёт' : 'Failed to submit report')
        );
        return;
      }
      pushToast(t.auth.reportSentToast);
      handleClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      maxWidthClass="max-w-[440px]"
      ariaLabel={t.auth.reportTitle}
    >
      <form onSubmit={handleSubmit} className="flex flex-col">
        <div className="h-[54px] px-5 border-b border-[var(--border)] flex items-center justify-between">
          <button
            type="button"
            onClick={handleClose}
            className="text-[14.5px] text-[var(--muted)] hover:text-[var(--foreground)] transition-colors cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <h2 className="text-[15.5px] font-bold text-[var(--foreground)]">
            {t.auth.reportTitle}
          </h2>
          <div className="w-[54px]" />
        </div>

        <div className="p-5 space-y-4">
          <textarea
            rows={4}
            autoFocus
            value={details}
            disabled={submitting}
            onChange={(e) => {
              setDetails(e.target.value);
              if (error) setError(null);
            }}
            placeholder={t.auth.reportPlaceholder}
            className="w-full p-3.5 rounded-[12px] bg-[var(--background)] border border-[var(--border)] text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none resize-none disabled:opacity-60"
          />

          {error && (
            <p className="text-[13px] text-[var(--danger)] leading-snug">{error}</p>
          )}

          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={!details.trim() || submitting}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                t.auth.reportSubmit
              )}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
