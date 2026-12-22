import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--primary-btn-bg)] text-[var(--primary-btn-text)] hover:bg-[var(--primary-btn-hover)] border border-transparent',
  secondary:
    'bg-[var(--surface-hover)] text-[var(--foreground)] hover:bg-[var(--surface-active)] border border-transparent',
  outline:
    'bg-transparent text-[var(--foreground)] border border-[var(--border-strong)] hover:bg-[var(--surface-hover)]',
  ghost:
    'bg-transparent text-[var(--foreground)] hover:bg-[var(--surface-hover)] border border-transparent',
  danger:
    'bg-[var(--danger)] text-white hover:opacity-90 border border-transparent',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'h-[34px] px-3.5 text-[13px] rounded-[10px]',
  md: 'h-[38px] px-4 text-[14px] rounded-[10px]',
  lg: 'h-[44px] px-5 text-[15px] rounded-[12px]',
};

export const Button: React.FC<ButtonProps> = ({
  variant = 'outline',
  size = 'md',
  fullWidth = false,
  className = '',
  disabled,
  children,
  ...rest
}) => {
  return (
    <button
      type={rest.type ?? 'button'}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap shrink-0 select-none transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100 focus-visible:outline-2 focus-visible:outline-offset-2 ${variantStyles[variant]} ${sizeStyles[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
};
