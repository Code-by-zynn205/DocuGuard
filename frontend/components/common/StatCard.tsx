'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronRight,
  Minus,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';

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
    dot: 'bg-ink-muted',
    icon: 'text-ink-muted',
    value: 'text-ink',
    activeBg: 'bg-surface-muted',
    activeBar: 'bg-ink-muted',
    activeChip: 'bg-surface/80 text-ink border border-border-strong',
  },
  cyan: {
    dot: 'bg-brand',
    icon: 'text-brand-text',
    value: 'text-ink',
    activeBg: 'bg-brand-soft',
    activeBar: 'bg-brand',
    activeChip: 'bg-surface/80 text-brand-text border border-brand-border',
  },
  emerald: {
    dot: 'bg-success-dot',
    icon: 'text-success-text',
    value: 'text-success-text',
    activeBg: 'bg-success-soft',
    activeBar: 'bg-success-dot',
    activeChip: 'bg-surface/80 text-success-text border border-success-border',
  },
  amber: {
    dot: 'bg-warning-dot',
    icon: 'text-warning-text',
    value: 'text-warning-text',
    activeBg: 'bg-warning-soft',
    activeBar: 'bg-warning-dot',
    activeChip: 'bg-surface/80 text-warning-text border border-warning-border',
  },
  rose: {
    dot: 'bg-danger-dot',
    icon: 'text-danger-text',
    value: 'text-danger-text',
    activeBg: 'bg-danger-soft',
    activeBar: 'bg-danger-dot',
    activeChip: 'bg-surface/80 text-danger-text border border-danger-border',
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
      ? 'cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand'
      : '',
    active
      ? styles.activeBg
      : isInteractive
        ? 'hover:bg-surface-hover'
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
          <p className="text-sm font-semibold text-ink-secondary truncate">
            {title}
          </p>
        </div>
        {icon && (
          <span className={`shrink-0 opacity-85 ${styles.icon}`}>{icon}</span>
        )}
      </div>

      {loading ? (
        <Skeleton className="mt-3 h-9 w-24" />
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
                  ? 'text-success-text'
                  : trend.direction === 'down'
                    ? 'text-danger-text'
                    : 'text-ink-secondary',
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
        {subtitle || trend?.label ? (
          <p className="text-[13px] text-ink-muted truncate">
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
                : 'text-brand-text opacity-80 group-hover:opacity-100',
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
