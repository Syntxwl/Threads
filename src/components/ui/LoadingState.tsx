import React from 'react';

interface LoadingStateProps {
  rows?: number;
}

export const LoadingState: React.FC<LoadingStateProps> = ({ rows = 3 }) => (
  <div className="divide-y divide-[var(--border)]">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="px-6 py-5 flex gap-3 animate-pulse">
        <div className="w-9 h-9 rounded-full bg-[var(--surface-hover)] shrink-0" />
        <div className="flex-1 space-y-2.5 pt-0.5">
          <div className="h-3.5 w-32 rounded bg-[var(--surface-hover)]" />
          <div className="h-3.5 w-full rounded bg-[var(--surface-hover)]" />
          <div className="h-3.5 w-3/4 rounded bg-[var(--surface-hover)]" />
        </div>
      </div>
    ))}
  </div>
);
