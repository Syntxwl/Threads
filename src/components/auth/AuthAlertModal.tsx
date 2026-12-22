import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

interface AuthAlertModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  confirmTone?: 'default' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Compact dark Threads-style modal dialog faithfully matching VIDEO 1 (00:05–00:08):
 * - Smooth backdrop dimming
 * - Compact centered rounded-[16px] dark elevated card
 * - Crisp bold title, muted body copy, full-width top-bordered confirmation action(s)
 */
export const AuthAlertModal: React.FC<AuthAlertModalProps> = ({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  confirmTone = 'default',
  loading = false,
  onConfirm,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, loading, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="auth-alert-title"
          aria-describedby="auth-alert-desc"
        >
          {/* Dimmed backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => {
              if (!loading) onClose();
            }}
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
          />

          {/* Compact modal box */}
          <motion.div
            initial={{ opacity: 0, scale: 0.93, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 4 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-[320px] rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] text-center overflow-hidden"
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            <div className="px-6 py-6">
              <h2
                id="auth-alert-title"
                className="text-[16px] font-bold text-[var(--foreground)] leading-snug"
              >
                {title}
              </h2>
              <p
                id="auth-alert-desc"
                className="mt-2 text-[13.5px] text-[var(--muted)] leading-[1.45]"
              >
                {description}
              </p>
            </div>

            {cancelLabel ? (
              <div className="grid grid-cols-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  disabled={loading}
                  onClick={onClose}
                  className="h-[48px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors border-r border-[var(--border)] disabled:opacity-50 cursor-pointer"
                >
                  {cancelLabel}
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={onConfirm}
                  className={`h-[48px] text-[14.5px] font-semibold hover:bg-[var(--surface-hover)] transition-colors disabled:opacity-50 cursor-pointer ${
                    confirmTone === 'danger'
                      ? 'text-[var(--danger)]'
                      : 'text-[var(--foreground)]'
                  }`}
                >
                  {confirmLabel}
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={loading}
                onClick={onConfirm}
                className={`h-[48px] w-full border-t border-[var(--border)] text-[14.5px] font-semibold hover:bg-[var(--surface-hover)] transition-colors disabled:opacity-50 cursor-pointer ${
                  confirmTone === 'danger'
                    ? 'text-[var(--danger)]'
                    : 'text-[var(--foreground)]'
                }`}
              >
                {confirmLabel}
              </button>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
