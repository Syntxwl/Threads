import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { BrandLogo } from '../../components/icons/BrandLogo';
import { Button } from '../../components/buttons/Button';
import { useTranslation } from '../../features/localization/useTranslation';

/**
 * Clean minimalist 404 Not Found page featuring the Threads Clone brand logo.
 */
export const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div className="w-full max-w-[var(--feed-max-width)] mx-auto min-h-[76vh] px-5 flex flex-col items-center justify-center text-center">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
        className="flex flex-col items-center max-w-[360px]"
      >
        <BrandLogo size={60} className="mb-5" />
        <p className="text-[12px] font-mono font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
          404
        </p>
        <h1 className="mt-2 text-[20px] font-bold text-[var(--foreground)] tracking-[-0.02em]">
          {t.notFound.title}
        </h1>
        <p className="mt-2 text-[14px] text-[var(--muted)] leading-relaxed">
          {t.notFound.description}
        </p>

        <div className="mt-6 flex items-center gap-2.5">
          <Button variant="primary" onClick={() => navigate('/', { replace: true })}>
            {t.notFound.backHome}
          </Button>
          <Button variant="outline" onClick={() => navigate(-1)}>
            {t.common.back}
          </Button>
        </div>

        <p className="mt-8 text-[11.5px] text-[var(--muted)]/85">
          {t.brand.disclaimer}
        </p>
      </motion.div>
    </div>
  );
};
