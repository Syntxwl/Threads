import React from 'react';
import { useAppStore } from '../../store/useAppStore';

interface VerifiedBadgeProps {
  size?: number;
  className?: string;
  label?: string;
}

const VERIFIED_BADGE_SRC = '/brand/verified-badge.png';

/**
 * Reusable verification badge rendered from the project's local brand assets.
 */
export const VerifiedBadge: React.FC<VerifiedBadgeProps> = ({
  size = 14,
  className = '',
  label,
}) => {
  const locale = useAppStore((s) => s.locale);
  const accessibleLabel =
    label ?? (locale === 'ru' ? 'Верифицированный аккаунт' : 'Verified account');

  return (
    <span
      role="img"
      aria-label={accessibleLabel}
      title={accessibleLabel}
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center overflow-hidden shrink-0 select-none align-middle ${className}`}
    >
      <img
        src={VERIFIED_BADGE_SRC}
        alt=""
        aria-hidden="true"
        draggable={false}
        decoding="async"
        referrerPolicy="no-referrer"
        style={{ width: '180%', height: '120%', maxWidth: 'none' }}
        className="block shrink-0 pointer-events-none select-none"
      />
    </span>
  );
};
