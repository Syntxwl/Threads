import React, { useState } from 'react';

interface TooltipProps {
  content: string;
  children: React.ReactNode;
  position?: 'top' | 'right' | 'bottom';
}

export const Tooltip: React.FC<TooltipProps> = ({
  content,
  children,
  position = 'right',
}) => {
  const [visible, setVisible] = useState(false);

  const posClass =
    position === 'top'
      ? 'bottom-full left-1/2 -translate-x-1/2 mb-2'
      : position === 'bottom'
      ? 'top-full left-1/2 -translate-x-1/2 mt-2'
      : 'left-full top-1/2 -translate-y-1/2 ml-2.5';

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setVisible(true)}
      onMouseLeave={() => setVisible(false)}
      onFocus={() => setVisible(true)}
      onBlur={() => setVisible(false)}
    >
      {children}
      {visible && (
        <div
          role="tooltip"
          className={`pointer-events-none absolute ${posClass} z-50 px-2.5 py-1 rounded-[8px] bg-[var(--foreground)] text-[var(--background)] text-[12px] font-medium whitespace-nowrap`}
        >
          {content}
        </div>
      )}
    </div>
  );
};
