import React, { useId } from 'react';
import { motion } from 'framer-motion';

export interface TabItem<T extends string> {
  id: T;
  label: string;
}

interface TabsProps<T extends string> {
  items: TabItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  className?: string;
}

export function Tabs<T extends string>({
  items,
  activeId,
  onChange,
  className = '',
}: TabsProps<T>) {
  const layoutGroupId = useId();

  return (
    <div
      role="tablist"
      className={`flex items-center border-b border-[var(--border)] w-full max-w-full overflow-hidden ${className}`}
    >
      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(item.id)}
            className={`relative flex-1 min-w-0 py-3 px-1 sm:px-2 text-[14px] sm:text-[14.5px] font-semibold whitespace-nowrap text-center truncate transition-colors cursor-pointer active:opacity-75 ${
              isActive
                ? 'text-[var(--foreground)]'
                : 'text-[var(--muted)] hover:text-[var(--foreground)]'
            }`}
          >
            <span className="truncate">{item.label}</span>
            {isActive && (
              <motion.span
                layoutId={`tab-underline-${layoutGroupId}`}
                transition={{ type: 'spring', stiffness: 460, damping: 36 }}
                className="absolute bottom-0 left-0 right-0 h-[1.5px] bg-[var(--foreground)]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
