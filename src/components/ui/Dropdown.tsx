import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'framer-motion';

export interface DropdownOption {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  dividerAbove?: boolean;
  trailing?: React.ReactNode;
  onClick: () => void;
}

interface DropdownProps {
  open: boolean;
  onClose: () => void;
  options: DropdownOption[];
  align?: 'left' | 'right';
  position?: 'top' | 'bottom';
  widthClass?: string;
}

export const Dropdown: React.FC<DropdownProps> = ({
  open,
  onClose,
  options,
  align = 'right',
  position = 'bottom',
  widthClass = 'w-[228px]',
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose]);

  const alignClass = align === 'right' ? 'right-0' : 'left-0';
  const posClass = position === 'top' ? 'bottom-full mb-2' : 'top-full mt-2';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.96, y: position === 'top' ? 6 : -6 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: position === 'top' ? 6 : -6 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute ${alignClass} ${posClass} ${widthClass} max-w-[calc(100vw-24px)] z-40 rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] p-1.5`}
          style={{ boxShadow: 'var(--shadow-popover)' }}
          role="menu"
        >
          {options.map((opt) => (
            <React.Fragment key={opt.id}>
              {opt.dividerAbove && <div className="my-1 border-t border-[var(--border)]" />}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  opt.onClick();
                  onClose();
                }}
                className={`w-full min-h-[44px] sm:min-h-[38px] flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-[10px] text-[14.5px] sm:text-[14px] font-medium transition-colors cursor-pointer text-left active:bg-[var(--surface-active)] ${
                  opt.danger
                    ? 'text-[var(--danger)] hover:bg-[var(--surface-hover)]'
                    : 'text-[var(--foreground)] hover:bg-[var(--surface-hover)]'
                }`}
              >
                <span className="truncate">{opt.label}</span>
                <span className="shrink-0 flex items-center gap-1.5 text-[var(--muted)]">
                  {opt.trailing}
                  {opt.icon}
                </span>
              </button>
            </React.Fragment>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
