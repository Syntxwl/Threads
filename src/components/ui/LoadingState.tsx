import React from 'react';

interface LoadingStateProps {
  rows?: number;
}

/**
 * Clean Threads-style skeleton placeholders matching the launch reference video:
 * soft circular avatars, varied-width text bars, and subtle action-row dots.
 * Never renders fake usernames, avatars, or fabricated post copy.
 */
export const LoadingState: React.FC<LoadingStateProps> = ({ rows = 4 }) => {
  const widths = [
    ['w-[92%]', 'w-[68%]'],
    ['w-[84%]', 'w-[54%]'],
    ['w-[96%]', 'w-[42%]'],
    ['w-[78%]', 'w-[62%]'],
  ];

  return (
    <div
      className="divide-y divide-[var(--border)]"
      aria-busy="true"
      aria-label="Loading posts"
    >
      {Array.from({ length: rows }).map((_, i) => {
        const linePair = widths[i % widths.length];
        return (
          <div key={i} className="px-4 sm:px-6 py-4 flex gap-3 animate-pulse">
            <div className="w-9 h-9 rounded-full bg-[var(--surface-hover)] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 space-y-2.5 pt-0.5">
              <div className="flex items-center gap-2">
                <div className="h-[11px] w-24 rounded-full bg-[var(--surface-hover)]" />
                <div className="h-[10px] w-8 rounded-full bg-[var(--surface-hover)]/70" />
              </div>
              <div className={`h-[11px] ${linePair[0]} rounded-full bg-[var(--surface-hover)]`} />
              <div className={`h-[11px] ${linePair[1]} rounded-full bg-[var(--surface-hover)]/85`} />
              <div className="pt-1 flex items-center gap-5">
                <div className="h-[12px] w-7 rounded-full bg-[var(--surface-hover)]/65" />
                <div className="h-[12px] w-7 rounded-full bg-[var(--surface-hover)]/65" />
                <div className="h-[12px] w-7 rounded-full bg-[var(--surface-hover)]/65" />
                <div className="h-[12px] w-6 rounded-full bg-[var(--surface-hover)]/65" />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
