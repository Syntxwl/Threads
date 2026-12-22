import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from '../../features/localization/useTranslation';
import { canNavigateBackInApp } from '../../utils/threadTree';

interface CenterColumnProps {
  title: React.ReactNode;
  showBack?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
  noSurfaceCard?: boolean;
  hideMobileHeader?: boolean;
}

export const CenterColumn: React.FC<CenterColumnProps> = ({
  title,
  showBack = false,
  rightSlot,
  children,
  noSurfaceCard = false,
  hideMobileHeader = false,
}) => {
  const navigate = useNavigate();
  const { t } = useTranslation();

  return (
    <div className="w-full max-w-[var(--feed-max-width)] mx-auto flex flex-col min-h-screen md:min-h-[calc(100vh)]">
      {/* Desktop Sticky Top Header matching Threads 56px bar aligned with feed card */}
      <div
        className={`${
          hideMobileHeader ? 'hidden md:flex' : 'flex'
        } sticky top-[48px] md:top-0 z-20 h-[48px] md:h-[58px] px-4 md:px-5 bg-[var(--background)]/92 backdrop-blur-md items-center justify-between gap-3`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {showBack && (
            <button
              type="button"
              onClick={() => (canNavigateBackInApp() ? navigate(-1) : navigate('/'))}
              aria-label={t.common.back}
              className="hidden md:inline-flex w-8 h-8 rounded-full border border-[var(--border)] bg-[var(--surface)] items-center justify-center text-[var(--foreground)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="text-[15.5px] font-bold text-[var(--foreground)] truncate">
            {title}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">{rightSlot}</div>
      </div>

      {/* Main Rounded Elevated Card Surface */}
      {noSurfaceCard ? (
        <div className="flex-1 pb-24 md:pb-8">{children}</div>
      ) : (
        <div className="flex-1 bg-[var(--background)] md:bg-[var(--surface)] md:border md:border-b-0 md:border-[var(--border)] md:rounded-t-[24px] overflow-x-clip pb-24 md:pb-12">
          {children}
        </div>
      )}
    </div>
  );
};
