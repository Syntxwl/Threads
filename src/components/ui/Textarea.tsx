import React from 'react';

interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className = '', ...rest }, ref) => (
    <textarea
      ref={ref}
      className={`w-full rounded-[12px] bg-[var(--background)] border border-[var(--border)] px-3.5 py-2.5 text-[16px] md:text-[14px] text-[var(--foreground)] placeholder:text-[var(--muted)] focus:border-[var(--border-strong)] focus:outline-none resize-none transition-colors ${className}`}
      {...rest}
    />
  )
);

Textarea.displayName = 'Textarea';
