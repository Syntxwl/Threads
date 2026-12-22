import React from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOnlineStatus } from '../../hooks/usePWAInstall';
import { useAppStore } from '../../store/useAppStore';
import { useTranslation } from '../../features/localization/useTranslation';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const realtimeStatus = useAppStore((s) => s.realtimeStatus);
  const currentUserId = useAppStore((s) => s.currentUserId);
  const reconnectRealtime = useAppStore((s) => s.reconnectRealtime);
  const { locale } = useTranslation();

  const isRu = locale === 'ru';
  const showOffline = !isOnline;
  const showRealtimeError = isOnline && Boolean(currentUserId) && realtimeStatus === 'error';
  const visible = showOffline || showRealtimeError;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -12 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          role="status"
          className="fixed top-[calc(env(safe-area-inset-top,0px)+8px)] left-1/2 -translate-x-1/2 z-[60] px-3.5 py-2 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-[12.5px] font-medium text-[var(--foreground)] flex items-center gap-2 whitespace-nowrap shadow-lg"
        >
          <WifiOff className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
          <span>
            {showOffline
              ? isRu
                ? 'Нет подключения к сети · Автономный режим'
                : 'Offline mode · Using cached interface'
              : isRu
                ? 'Нет связи в реальном времени'
                : 'Live updates disconnected'}
          </span>
          {showRealtimeError && (
            <button
              type="button"
              onClick={() => reconnectRealtime({ resetBackoff: true, force: true })}
              className="ml-1 inline-flex items-center gap-1 text-[12px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{isRu ? 'Повторить' : 'Retry'}</span>
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};
