import React from 'react';

interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  bordered?: boolean;
}

const sizeMap = {
  sm: 'w-8 h-8',
  md: 'w-9 h-9',
  lg: 'w-11 h-11',
};

export const IconButton: React.FC<IconButtonProps> = ({
  label,
  size = 'md',
  active = false,
  bordered = false,
  className = '',
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      aria-label={label}
      title={label}
      className={`inline-flex items-center justify-center rounded-full shrink-0 transition-colors duration-150 cursor-pointer active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 ${sizeMap[size]} ${
        bordered
          ? 'border border-[var(--border-strong)] bg-[var(--surface)] hover:bg-[var(--surface-hover)]'
          : 'hover:bg-[var(--surface-hover)]'
      } ${active ? 'text-[var(--foreground)]' : 'text-[var(--muted)] hover:text-[var(--foreground)]'} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
