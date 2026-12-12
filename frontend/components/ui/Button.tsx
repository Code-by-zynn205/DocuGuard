'use client';

import React from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#36537E] dark:bg-[#4A6FA5] text-[#FAF9F5] hover:bg-[#2A4266] dark:hover:bg-[#5A7FB5] active:bg-[#213554] border border-[#36537E] dark:border-[#4A6FA5] shadow-2xs focus-visible:ring-[#36537E]',
  secondary:
    'bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#24231F] dark:text-[#E6E4DF] hover:bg-[#EFECE5] dark:hover:bg-[#343943] border border-[#D4D0C5] dark:border-[#3D434F] focus-visible:ring-[#36537E]',
  danger:
    'bg-[#A63A48] dark:bg-[#9E3D4A] text-[#FAF9F5] hover:bg-[#8E2F3B] dark:hover:bg-[#B24957] border border-[#A63A48] focus-visible:ring-[#A63A48]',
  ghost:
    'bg-transparent text-[#44403C] dark:text-[#D6D3CB] hover:bg-[#EAE7E0] dark:hover:bg-[#2A2E36] hover:text-[#24231F] dark:hover:text-[#F4F3EF] border border-transparent focus-visible:ring-[#78716C]',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-[13px] gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-lg',
  lg: 'h-11 px-5 text-[15px] gap-2 rounded-xl',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = 'primary',
      size = 'md',
      loading = false,
      disabled,
      leftIcon,
      rightIcon,
      fullWidth = false,
      className = '',
      children,
      type = 'button',
      ...props
    },
    ref,
  ) {
    const isDisabled = disabled || loading;

    return (
      <button
        ref={ref}
        type={type}
        disabled={isDisabled}
        aria-busy={loading}
        className={[
          'inline-flex items-center justify-center whitespace-nowrap shrink-0 font-semibold tracking-tight transition-all duration-200',
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950',
          'disabled:opacity-55 disabled:pointer-events-none cursor-pointer select-none',
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          fullWidth ? 'w-full' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        {loading ? (
          <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        {children && <span className="whitespace-nowrap">{children}</span>}
        {!loading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  },
);
