import React from 'react';

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => (
  <div
    className={`flex flex-col items-center justify-center text-center px-6 py-16 ${className}`}
  >
    {icon && (
      <div className="w-12 h-12 rounded-full border border-[var(--border)] flex items-center justify-center text-[var(--muted)] mb-4">
        {icon}
      </div>
    )}
    <h3 className="text-[16px] font-semibold text-[var(--foreground)] mb-1.5">{title}</h3>
    {description && (
      <p className="text-[14px] text-[var(--muted)] max-w-[340px] leading-relaxed mb-5">
        {description}
      </p>
    )}
    {action}
  </div>
);
