import React from 'react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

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
}

const TONE_STYLES: Record<
  StatCardTone,
  { dot: string; icon: string; value: string }
> = {
  default: {
    dot: 'bg-slate-400',
    icon: 'text-slate-400 dark:text-zinc-500',
    value: 'text-slate-950 dark:text-zinc-50',
  },
  cyan: {
    dot: 'bg-cyan-500',
    icon: 'text-cyan-600 dark:text-cyan-400',
    value: 'text-slate-950 dark:text-zinc-50',
  },
  emerald: {
    dot: 'bg-emerald-500',
    icon: 'text-emerald-600 dark:text-emerald-400',
    value: 'text-emerald-600 dark:text-emerald-400',
  },
  amber: {
    dot: 'bg-amber-500',
    icon: 'text-amber-600 dark:text-amber-400',
    value: 'text-amber-600 dark:text-amber-400',
  },
  rose: {
    dot: 'bg-rose-500',
    icon: 'text-rose-600 dark:text-rose-400',
    value: 'text-rose-600 dark:text-rose-400',
  },
};

/**
 * Editorial Metric Block (Vercel / Stripe / Linear style)
 * Không bọc hộp nặng nề — dùng đường kẻ mảnh và khoảng thở typography rõ ràng.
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
}: StatCardProps) {
  const styles = TONE_STYLES[tone];

  return (
    <div
      className={[
        'group flex flex-col justify-between py-4 px-1 sm:px-5 first:sm:pl-1 last:sm:pr-1 transition-colors',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${styles.dot}`}
          />
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400 truncate">
            {title}
          </p>
        </div>
        {icon && (
          <span className={`shrink-0 opacity-75 ${styles.icon}`}>{icon}</span>
        )}
      </div>

      {loading ? (
        <div className="mt-2.5 h-8 w-24 animate-pulse rounded bg-slate-200 dark:bg-zinc-800" />
      ) : (
        <div className="mt-2 flex items-baseline gap-2.5">
          <span
            className={`text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums leading-none ${styles.value}`}
          >
            {value}
          </span>
          {trend && (
            <span
              className={[
                'inline-flex items-center gap-0.5 text-xs font-medium',
                trend.direction === 'up'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : trend.direction === 'down'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-slate-500 dark:text-zinc-400',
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

      {(subtitle || trend?.label) && (
        <p className="mt-2 text-[11px] text-slate-400 dark:text-zinc-500 truncate">
          {subtitle ?? trend?.label}
        </p>
      )}
    </div>
  );
}
