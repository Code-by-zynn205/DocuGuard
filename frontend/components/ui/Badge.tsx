import React from 'react';
import {
  SEVERITY_COLORS,
  SEVERITY_LABELS,
  STATUS_COLORS,
  STATUS_DOT_COLORS,
  STATUS_LABELS,
  type StatusColorKey,
} from '@/constants';
import type { IncidentSeverity } from '@/types';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  status?: StatusColorKey;
  severity?: IncidentSeverity;
  showDot?: boolean;
  pulse?: boolean;
  size?: 'sm' | 'md';
}

const SEVERITY_DOT_COLORS: Record<IncidentSeverity, string> = {
  critical: 'bg-danger-dot',
  high: 'bg-high-dot',
  medium: 'bg-warning-dot',
  low: 'bg-brand',
};

export function Badge({
  status,
  severity,
  showDot = false,
  pulse = false,
  size = 'sm',
  className = '',
  children,
  ...props
}: BadgeProps) {
  let colorClasses =
    'bg-surface-muted text-ink-secondary border border-border-subtle';
  let dotClasses = 'bg-ink-muted';
  let defaultLabel: string | undefined;

  if (severity) {
    colorClasses = SEVERITY_COLORS[severity];
    dotClasses = SEVERITY_DOT_COLORS[severity];
    defaultLabel = SEVERITY_LABELS[severity];
  } else if (status) {
    colorClasses = STATUS_COLORS[status];
    dotClasses = STATUS_DOT_COLORS[status];
    defaultLabel = STATUS_LABELS[status];
  }

  const sizeClasses =
    size === 'md' ? 'px-3 py-1 text-[13px]' : 'px-2.5 py-0.5 text-xs';

  return (
    <span
      className={[
        'inline-flex items-center gap-1.5 rounded-full font-medium tracking-tight whitespace-nowrap',
        sizeClasses,
        colorClasses,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    >
      {showDot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse && (
            <span
              className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${dotClasses}`}
            />
          )}
          <span
            className={`relative inline-flex h-1.5 w-1.5 rounded-full ${dotClasses}`}
          />
        </span>
      )}
      <span>{children ?? defaultLabel}</span>
    </span>
  );
}
