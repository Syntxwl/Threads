import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useVisualViewport } from '../../hooks/useVisualViewport';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  ariaLabel?: string;
  mobileFullScreen?: boolean;
  mobileSheet?: boolean;
  keyboardAware?: boolean;
}

function useIsMobileSm(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  children,
  maxWidthClass = 'max-w-[620px]',
  ariaLabel = 'Dialog',
  mobileFullScreen = false,
  mobileSheet = false,
  keyboardAware = false,
}) => {
  const isMobile = useIsMobileSm();
  const vv = useVisualViewport();

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = originalOverflow;
    };
  }, [open, onClose]);

  const useSheetMotion = isMobile && (mobileFullScreen || mobileSheet);
  const useKeyboardViewport =
    isMobile && mobileFullScreen && keyboardAware && vv.isKeyboardOpen && vv.height > 0;

  const wrapperAlignClass = mobileFullScreen
    ? 'items-stretch sm:items-center justify-center p-0 sm:p-4'
    : mobileSheet
    ? 'items-end sm:items-center justify-center p-0 sm:p-4'
    : 'items-center justify-center p-3 sm:p-4';

  const panelShapeClass = mobileFullScreen
    ? 'h-full sm:h-auto rounded-none sm:rounded-[18px] border-0 sm:border sm:border-[var(--border)] flex flex-col overscroll-contain'
    : mobileSheet
    ? 'rounded-t-[24px] sm:rounded-[18px] border-t sm:border border-[var(--border)] max-h-[90dvh] sm:max-h-none flex flex-col'
    : 'border border-[var(--border)] rounded-[18px]';

  return (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed inset-x-0 z-50 flex ${wrapperAlignClass}`}
          style={
            useKeyboardViewport
              ? { top: `${vv.offsetTop}px`, height: `${vv.height}px` }
              : { top: 0, bottom: 0 }
          }
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            className="fixed inset-0 bg-[var(--backdrop)]"
          />
          <motion.div
            initial={
              useSheetMotion
                ? { opacity: 0.96, y: '100%' }
                : { opacity: 0, scale: 0.96, y: 12 }
            }
            animate={
              useSheetMotion
                ? { opacity: 1, y: 0 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            exit={
              useSheetMotion
                ? { opacity: 0.96, y: '100%' }
                : { opacity: 0, scale: 0.96, y: 12 }
            }
            transition={
              useSheetMotion
                ? { duration: 0.26, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.18, ease: [0.16, 1, 0.3, 1] }
            }
            className={`relative z-10 w-full ${maxWidthClass} bg-[var(--surface-elevated)] overflow-hidden ${panelShapeClass}`}
            style={{ boxShadow: 'var(--shadow-modal)' }}
          >
            {mobileSheet && (
              <div className="sm:hidden flex justify-center pt-2.5 pb-1 shrink-0" aria-hidden="true">
                <span className="w-9 h-1 rounded-full bg-[var(--border-strong)]" />
              </div>
            )}
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
