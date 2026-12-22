import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { BrandLogo } from '../icons/BrandLogo';
import { useAppStore } from '../../store/useAppStore';

/**
 * Full-screen brand transition splash matching VIDEO 1 (00:21)
 * between authentication and entering the main application workspace.
 */
export const AuthSplashOverlay: React.FC = () => {
  const isSplashVisible = useAppStore((s) => s.isSplashVisible);

  return (
    <AnimatePresence>
      {isSplashVisible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="fixed inset-0 z-[100] bg-[var(--background)] flex flex-col items-center justify-center"
          aria-hidden="true"
        >
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 1.05, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          >
            <BrandLogo size={76} />
          </motion.div>
          <span className="fixed bottom-8 text-[12px] font-medium text-[var(--muted)] tracking-wide">
            Threads Clone · Syntx
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
