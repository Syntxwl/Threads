import React from 'react';
import { useAppStore } from '../../store/useAppStore';

interface VerifiedBadgeProps {
  size?: number;
  className?: string;
  label?: string;
}

const VERIFIED_BADGE_SRC = '/assets/aistudio/_______________________________428ec51f.png';

/**
 * Reusable pixel-faithful verification badge rendering the original transparent PNG asset.
 * The source asset is 1536x1024 (3:2) with the 840x829 scalloped emblem centered inside
 * transparent margins; the 180% x 120% framing preserves the exact 3:2 ratio while scaling
 * the emblem cleanly to fill the requested `size x size` bounding box without clipping.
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
