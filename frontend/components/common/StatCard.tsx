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
    iconBox: string;
    value: string;
    activeBg: string;
    activeBar: string;
    activeChip: string;
  }
> = {
  default: {
    dot: 'bg-ink-muted',
    iconBox: 'bg-surface-muted text-ink-secondary',
    value: 'text-ink',
    activeBg: 'bg-surface-muted',
    activeBar: 'bg-ink-muted',
    activeChip: 'bg-surface text-ink border border-border-strong',
  },
  cyan: {
    dot: 'bg-brand',
    iconBox: 'bg-brand-soft text-brand',
    value: 'text-ink',
    activeBg: 'bg-brand-soft',
    activeBar: 'bg-brand',
    activeChip: 'bg-surface text-brand-text border border-brand-border',
  },
  emerald: {
    dot: 'bg-success-dot',
    iconBox: 'bg-success-soft text-success-text',
    value: 'text-success-text',
    activeBg: 'bg-success-soft',
    activeBar: 'bg-success-dot',
    activeChip: 'bg-surface text-success-text border border-success-border',
  },
  amber: {
    dot: 'bg-warning-dot',
    iconBox: 'bg-warning-soft text-warning-text',
    value: 'text-warning-text',
    activeBg: 'bg-warning-soft',
    activeBar: 'bg-warning-dot',
    activeChip: 'bg-surface text-warning-text border border-warning-border',
  },
  rose: {
    dot: 'bg-danger-dot',
    iconBox: 'bg-danger-soft text-danger-text',
    value: 'text-danger-text',
    activeBg: 'bg-danger-soft',
    activeBar: 'bg-danger-dot',
    activeChip: 'bg-surface text-danger-text border border-danger-border',
  },
};

/**
 * Clean Minimal StatCard — gọn chữ, chỉ tập trung 1 tiêu đề ngắn + 1 con số lớn + 1 dòng phụ tinh gọn.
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
    'group relative flex w-full flex-col justify-between p-4 sm:p-5 text-left transition-all duration-150',
    isInteractive
      ? 'cursor-pointer select-none focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand'
      : '',
    active
      ? styles.activeBg
      : isInteractive
        ? 'hover:bg-surface-hover/65'
        : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      {isInteractive && (
        <span
          aria-hidden="true"
          className={[
            'pointer-events-none absolute inset-x-0 top-0 h-[3px] transition-opacity duration-150',
            styles.activeBar,
            active ? 'opacity-100' : 'opacity-0 group-hover:opacity-60',
          ].join(' ')}
        />
      )}

      <div className="flex items-center justify-between gap-2">
        <p className="text-[13.5px] font-medium text-ink-secondary truncate">
          {title}
        </p>
        {icon && (
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${styles.iconBox}`}
          >
            {icon}
          </span>
        )}
      </div>

      {loading ? (
        <Skeleton className="mt-3 h-8 w-20" />
      ) : (
        <div className="mt-2.5 flex items-baseline gap-2">
          <span
            className={`text-[28px] font-bold tracking-tight tabular-nums leading-none ${styles.value}`}
          >
            {value}
          </span>
          {trend && (
            <span
              className={[
                'inline-flex items-center gap-0.5 text-xs font-semibold',
                trend.direction === 'up'
                  ? 'text-success-text'
                  : trend.direction === 'down'
                    ? 'text-danger-text'
                    : 'text-ink-muted',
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

      {(subtitle || trend?.label || active || isInteractive) && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <p className="text-xs text-ink-muted truncate">
            {subtitle ?? trend?.label ?? ''}
          </p>

          {isInteractive && (
            <span
              className={[
                'inline-flex shrink-0 items-center gap-0.5 text-xs font-semibold transition-all',
                active
                  ? `rounded-md px-1.5 py-0.5 text-[11px] ${styles.activeChip}`
                  : 'text-ink-muted group-hover:text-brand',
              ].join(' ')}
            >
              {active && <span>Đang lọc</span>}
              {!active && actionLabel && (
                <span className="sr-only">{actionLabel}</span>
              )}
              <ChevronRight
                className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </span>
          )}
        </div>
      )}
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
