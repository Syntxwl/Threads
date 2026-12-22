import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ChevronRight, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';
import { ThemeMode } from '../../types';

interface MoreMenuProps {
  open: boolean;
  onClose: () => void;
  position?: 'top' | 'bottom';
  align?: 'left' | 'right';
}

/**
 * Floating "Ещё" popover menu and animated "Внешний вид" panel matching VIDEO 2 (00:00–00:09):
 * 1. Внешний вид > (smooth in-place submenu with Light / Dark / Auto segmented pill)
 * 2. Настройки
 * ---
 * 3. Показать 2 столбцов (real live pill toggle switch)
 * ---
 * 4. Вы поставили «Нравится»
 * 5. Архив
 * ---
 * 6. Сообщить о проблеме
 * 7. Выйти (red destructive item opening confirmation modal)
 */
export const MoreMenu: React.FC<MoreMenuProps> = ({
  open,
  onClose,
  position = 'top',
  align = 'left',
}) => {
  const [submenu, setSubmenu] = useState<'main' | 'appearance'>('main');
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const setActiveFeed = useAppStore((s) => s.setActiveFeed);
  const pinnedColumns = useAppStore((s) => s.pinnedColumns);
  const toggleTwoColumnLayout = useAppStore((s) => s.toggleTwoColumnLayout);
  const setLogoutConfirmOpen = useAppStore((s) => s.setLogoutConfirmOpen);
  const setReportProblemOpen = useAppStore((s) => s.setReportProblemOpen);
  const isSuperAdmin = useAppStore((s) => s.isSuperAdmin);
  const { t, locale } = useTranslation();

  const isTwoColumnsEnabled = pinnedColumns.length > 0;

  useEffect(() => {
    if (!open) {
      const timer = window.setTimeout(() => setSubmenu('main'), 160);
      return () => window.clearTimeout(timer);
    }
    const handleOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (submenu === 'appearance') {
          setSubmenu('main');
        } else {
          onClose();
        }
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open, onClose, submenu]);

  const themeOptions: { value: ThemeMode; label: string; icon?: React.ReactNode }[] = [
    { value: 'light', label: t.moreMenu.light, icon: <Sun className="w-[18px] h-[18px]" /> },
    { value: 'dark', label: t.moreMenu.dark, icon: <Moon className="w-[18px] h-[18px]" /> },
    { value: 'system', label: t.moreMenu.auto },
  ];

  const posClass = position === 'top' ? 'bottom-full mb-2.5' : 'top-full mt-2';
  const alignClass = align === 'left' ? 'left-0' : 'right-0';
  const originClass =
    position === 'top'
      ? align === 'left'
        ? 'origin-bottom-left'
        : 'origin-bottom-right'
      : align === 'left'
      ? 'origin-top-left'
      : 'origin-top-right';

  const handleToggleTwoColumns = () => {
    toggleTwoColumnLayout();
    if (location.pathname !== '/') {
      navigate('/');
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ opacity: 0, scale: 0.94, y: position === 'top' ? 10 : -8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.94, y: position === 'top' ? 8 : -8 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          className={`absolute ${posClass} ${alignClass} ${originClass} ${
            submenu === 'appearance' ? 'w-[274px]' : 'w-[254px]'
          } max-w-[calc(100vw-24px)] z-50 rounded-[16px] bg-[var(--surface-elevated)] border border-[var(--border)] overflow-hidden transition-[width] duration-200`}
          style={{ boxShadow: 'var(--shadow-popover)' }}
          role="menu"
        >
          <AnimatePresence mode="wait" initial={false}>
            {submenu === 'main' ? (
              <motion.div
                key="main"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="p-1.5"
              >
                {/* Group 1: Внешний вид & Настройки (+ Mobile-only Статистика) */}
                <button
                  type="button"
                  onClick={() => setSubmenu('appearance')}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.appearance}</span>
                  <ChevronRight className="w-4 h-4 text-[var(--muted)]" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigate('/insights');
                    onClose();
                  }}
                  className="md:hidden w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.nav.insights}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigate('/settings');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.settings}</span>
                </button>

                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate('/admin');
                      onClose();
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <span className="truncate">
                      {locale === 'ru' ? 'Админ-панель' : 'Admin Panel'}
                    </span>
                    <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0" />
                  </button>
                )}

                <div className="my-1.5 -mx-1.5 border-t border-[var(--border)]" />

                {/* Group 2: Показать 2 столбцов (Toggle switch matching VIDEO 2) */}
                <button
                  type="button"
                  role="menuitemcheckbox"
                  aria-checked={isTwoColumnsEnabled}
                  onClick={handleToggleTwoColumns}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span className="truncate">{t.moreMenu.showTwoColumns}</span>
                  <span
                    className={`w-[36px] h-[20px] rounded-full p-[2px] flex items-center transition-colors shrink-0 ${
                      isTwoColumnsEnabled
                        ? 'bg-[var(--primary-btn-bg)] justify-end'
                        : 'bg-black/15 dark:bg-[#323232] justify-start'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 520, damping: 34 }}
                      className={`w-[16px] h-[16px] rounded-full ${
                        isTwoColumnsEnabled
                          ? 'bg-[var(--primary-btn-text)]'
                          : 'bg-[#777777] dark:bg-[#0f0f0f]'
                      }`}
                    />
                  </span>
                </button>

                <div className="my-1.5 -mx-1.5 border-t border-[var(--border)]" />

                {/* Group 3: Вы поставили «Нравится» & Архив */}
                <button
                  type="button"
                  onClick={() => {
                    setActiveFeed('liked');
                    navigate('/');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.yourLikes}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    navigate('/saved');
                    onClose();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.archive}</span>
                </button>

                <div className="my-1.5 -mx-1.5 border-t border-[var(--border)]" />

                {/* Group 4: Сообщить о проблеме & Red Выйти */}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setReportProblemOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.reportProblem}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setLogoutConfirmOpen(true);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-[10px] text-[14.5px] font-medium text-[var(--danger)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <span>{t.moreMenu.logOut}</span>
                </button>
              </motion.div>
            ) : (
              /* VIDEO 2 (00:03–00:04 & 00:07): Compact sliding Appearance Submenu */
              <motion.div
                key="appearance"
                initial={{ opacity: 0, x: 12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 12 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="p-3.5"
              >
                <div className="flex items-center justify-between mb-3.5">
                  <button
                    type="button"
                    onClick={() => setSubmenu('main')}
                    aria-label={t.common.back}
                    className="w-7 h-7 -ml-1 rounded-full flex items-center justify-center text-[var(--muted)] hover:text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="w-[17px] h-[17px]" />
                  </button>
                  <span className="text-[14.5px] font-semibold text-[var(--foreground)]">
                    {t.moreMenu.appearance}
                  </span>
                  <div className="w-7" />
                </div>

                <div className="grid grid-cols-3 p-1 rounded-[12px] bg-[var(--background)] border border-[var(--border)] relative">
                  {themeOptions.map((opt) => {
                    const isActive = theme === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTheme(opt.value)}
                        title={opt.label}
                        aria-pressed={isActive}
                        className={`relative h-[42px] rounded-[9px] flex items-center justify-center text-[14px] font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'text-[var(--foreground)]'
                            : 'text-[var(--muted)] hover:text-[var(--foreground)]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="appearanceThemePill"
                            transition={{ type: 'spring', stiffness: 480, damping: 34 }}
                            className="absolute inset-0 rounded-[9px] bg-[var(--surface-elevated)] border border-[var(--border-strong)]"
                          />
                        )}
                        <span className="relative z-10 flex items-center justify-center">
                          {opt.icon ?? opt.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
