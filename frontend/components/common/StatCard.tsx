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
    dot: 'bg-[#8A857C]',
    icon: 'text-[#78716C] dark:text-[#A8A49B]',
    value: 'text-[#24231F] dark:text-[#E6E4DF]',
  },
  cyan: {
    dot: 'bg-[#36537E] dark:bg-[#7BA0D4]',
    icon: 'text-[#36537E] dark:text-[#8FB3E6]',
    value: 'text-[#24231F] dark:text-[#E6E4DF]',
  },
  emerald: {
    dot: 'bg-[#2E7D5E] dark:bg-[#6BC4A0]',
    icon: 'text-[#246B50] dark:text-[#6BC4A0]',
    value: 'text-[#21634A] dark:text-[#86CFAF]',
  },
  amber: {
    dot: 'bg-[#B87323] dark:bg-[#D9A762]',
    icon: 'text-[#9A5B13] dark:text-[#E2B474]',
    value: 'text-[#8F5312] dark:text-[#E2B474]',
  },
  rose: {
    dot: 'bg-[#B84A58] dark:bg-[#D8828D]',
    icon: 'text-[#A63A48] dark:text-[#E2939D]',
    value: 'text-[#9E3542] dark:text-[#E2939D]',
  },
};

/**
 * Soft Matte StatCard — dịu mắt, padding đều, số liệu lớn rõ ràng.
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
        'group flex flex-col justify-between p-5 transition-colors',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${styles.dot}`}
          />
          <p className="text-sm font-medium text-[#57534E] dark:text-[#A8A49B] truncate">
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

      {(subtitle || trend?.label) && (
        <p className="mt-2.5 text-[13px] text-[#6B665E] dark:text-[#969288] truncate">
          {subtitle ?? trend?.label}
        </p>
      )}
    </div>
  );
}
