'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Minus,
} from 'lucide-react';

export type StatCardTone = 'default' | 'cyan' | 'emerald' | 'amber' | 'rose';

export interface StatCardTrend {
  value: string | number;
  label?: string;
  direction?: 'up' | 'down' | 'neutral';
}

export interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon?: React.ReactNode;
  trend?: StatCardTrend;
  tone?: StatCardTone;
  loading?: boolean;
  className?: string;
  /** Khi truyền onClick hoặc href, thẻ trở thành nút tương tác có hiệu ứng hover & active rõ ràng */
  onClick?: () => void;
  href?: string;
  active?: boolean;
  actionLabel?: string;
}

const TONE_STYLES: Record<
  StatCardTone,
  {
    dot: string;
    icon: string;
    value: string;
    activeBg: string;
    activeBar: string;
    activeChip: string;
  }
> = {
  default: {
    dot: 'bg-[#8A857C]',
    icon: 'text-[#78716C] dark:text-[#A8A49B]',
    value: 'text-[#24231F] dark:text-[#E6E4DF]',
    activeBg: 'bg-[#ECEAE2] dark:bg-[#2B2F37]',
    activeBar: 'bg-[#6B665E]',
    activeChip: 'bg-[#E2DFD6] dark:bg-[#383D47] text-[#3F3C36] dark:text-[#E6E4DF]',
  },
  cyan: {
    dot: 'bg-[#36537E] dark:bg-[#7BA0D4]',
    icon: 'text-[#36537E] dark:text-[#8FB3E6]',
    value: 'text-[#24231F] dark:text-[#E6E4DF]',
    activeBg: 'bg-[#E6EEF6]/85 dark:bg-[#222D3D]',
    activeBar: 'bg-[#36537E] dark:bg-[#7BA0D4]',
    activeChip: 'bg-[#D6E3F1] dark:bg-[#2E3F57] text-[#2A4266] dark:text-[#A8C6EE]',
  },
  emerald: {
    dot: 'bg-[#2E7D5E] dark:bg-[#6BC4A0]',
    icon: 'text-[#246B50] dark:text-[#6BC4A0]',
    value: 'text-[#21634A] dark:text-[#86CFAF]',
    activeBg: 'bg-[#E6F2EC]/85 dark:bg-[#1E332A]',
    activeBar: 'bg-[#2E7D5E] dark:bg-[#6BC4A0]',
    activeChip: 'bg-[#CFE7DA] dark:bg-[#29473A] text-[#1D5740] dark:text-[#96DABF]',
  },
  amber: {
    dot: 'bg-[#B87323] dark:bg-[#D9A762]',
    icon: 'text-[#9A5B13] dark:text-[#E2B474]',
    value: 'text-[#8F5312] dark:text-[#E2B474]',
    activeBg: 'bg-[#F7EFE0]/90 dark:bg-[#332A1D]',
    activeBar: 'bg-[#B87323] dark:bg-[#D9A762]',
    activeChip: 'bg-[#ECDBBC] dark:bg-[#4A3B27] text-[#7D470E] dark:text-[#EBC288]',
  },
  rose: {
    dot: 'bg-[#B84A58] dark:bg-[#D8828D]',
    icon: 'text-[#A63A48] dark:text-[#E2939D]',
    value: 'text-[#9E3542] dark:text-[#E2939D]',
    activeBg: 'bg-[#F7E7E9]/90 dark:bg-[#362125]',
    activeBar: 'bg-[#B84A58] dark:bg-[#D8828D]',
    activeChip: 'bg-[#EDD0D4] dark:bg-[#4F3036] text-[#8E2F3B] dark:text-[#EBA3AC]',
  },
};

/**
 * Interactive Soft Matte StatCard — dịu mắt, bấm vào để lọc / điều hướng trực tiếp, không phải dữ liệu chết.
 */
export function StatCard({
  title,
  value,
  subtitle,
  icon,
  trend,
  tone = 'default',
  loading = false,
  className = '',
  onClick,
  href,
  active = false,
  actionLabel,
}: StatCardProps) {
  const styles = TONE_STYLES[tone];
  const isInteractive = Boolean(onClick || href);

  const sharedClasses = [
    'group relative flex w-full flex-col justify-between p-5 text-left transition-all duration-150',
    isInteractive
      ? 'cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#36537E]'
      : '',
    active
      ? styles.activeBg
      : isInteractive
        ? 'hover:bg-[#F2EFE8] dark:hover:bg-[#2A2E36]'
        : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {/* Top active indicator line */}
      {isInteractive && (
        <span
          aria-hidden="true"
          className={[
            'pointer-events-none absolute inset-x-0 top-0 h-[3px] transition-opacity duration-150',
            styles.activeBar,
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-40',
          ].join(' ')}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${styles.dot}`}
          />
          <p className="text-sm font-semibold text-[#57534E] dark:text-[#B5B1A7] truncate">
            {title}
          </p>
        </div>
        {icon && (
          <span className={`shrink-0 opacity-85 ${styles.icon}`}>{icon}</span>
        )}
      </div>

      {loading ? (
        <div className="mt-3 h-9 w-24 animate-pulse rounded bg-[#E6E3DA] dark:bg-[#323741]" />
      ) : (
        <div className="mt-2.5 flex flex-wrap items-baseline gap-2.5">
          <span
            className={`text-3xl font-bold tracking-tight tabular-nums leading-none ${styles.value}`}
          >
            {value}
          </span>
          {trend && (
            <span
              className={[
                'inline-flex items-center gap-0.5 text-[13px] font-medium',
                trend.direction === 'up'
                  ? 'text-[#21634A] dark:text-[#86CFAF]'
                  : trend.direction === 'down'
                    ? 'text-[#9E3542] dark:text-[#E2939D]'
                    : 'text-[#57534E] dark:text-[#A8A49B]',
              ].join(' ')}
            >
              {trend.direction === 'up' && (
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {trend.direction === 'down' && (
                <ArrowDownRight className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {(!trend.direction || trend.direction === 'neutral') && (
                <Minus className="h-3 w-3" aria-hidden="true" />
              )}
              <span>{trend.value}</span>
            </span>
          )}
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        {(subtitle || trend?.label) ? (
          <p className="text-[13px] text-[#6B665E] dark:text-[#969288] truncate">
            {subtitle ?? trend?.label}
          </p>
        ) : (
          <span />
        )}

        {isInteractive && (
          <span
            className={[
              'inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition-all',
              active
                ? styles.activeChip
                : 'text-[#36537E] dark:text-[#8FB3E6] opacity-75 group-hover:opacity-100',
            ].join(' ')}
          >
            <span>{active ? 'Đang lọc' : actionLabel ?? 'Xem'}</span>
            <ChevronRight
              className="h-3 w-3 transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        )}
      </div>
    </>
  );

  if (href) {
    return (
      <Link href={href} className={sharedClasses}>
        {content}
      </Link>
    );
  }

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={sharedClasses}
      >
        {content}
      </button>
    );
  }

  return <div className={sharedClasses}>{content}</div>;
}
