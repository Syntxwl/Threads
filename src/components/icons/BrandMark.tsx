import React from 'react';
import { BrandLogo } from './BrandLogo';

interface BrandMarkProps {
  className?: string;
  size?: number;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ className = '', size = 28 }) => (
  <BrandLogo size={size} className={className} />
);
