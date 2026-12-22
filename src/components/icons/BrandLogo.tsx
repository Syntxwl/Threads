import React from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
  alt?: string;
}

/**
 * Official Threads Clone brand logo component using the high-resolution PNG asset
 * stored in /public/brand/. Preserves exact geometry, transparency, and crispness
 * across both dark and light themes without distortion or artificial backgrounds.
 */
export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 28,
  className = '',
  alt = 'Threads Clone',
}) => {
  const src = size > 128 ? '/brand/icon-512.png' : '/brand/logo-256.png';
  const srcSet =
    size > 128
      ? '/brand/icon-512.png 1x, /brand/logo.png 2x'
      : '/brand/logo-256.png 1x, /brand/icon-512.png 2x';

  return (
    <img
      src={src}
      srcSet={srcSet}
      width={size}
      height={size}
      alt={alt}
      draggable={false}
      decoding="async"
      style={{ width: size, height: size }}
      className={`aspect-square object-contain select-none shrink-0 block ${className}`}
    />
  );
};
