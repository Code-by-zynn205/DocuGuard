'use client';

import React from 'react';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  rounded?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}

const ROUNDED_CLASSES: Record<NonNullable<SkeletonProps['rounded']>, string> = {
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  full: 'rounded-full',
};

/**
 * Primitive Skeleton tông ấm (Warm Matte Paper) — thay thế spinner đơn điệu.
 */
export function Skeleton({
  rounded = 'md',
  className = '',
  ...props
}: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={[
        'animate-pulse bg-surface-muted',
        ROUNDED_CLASSES[rounded],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...props}
    />
  );
}

export interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  showToolbar?: boolean;
  className?: string;
}

const CELL_WIDTHS = ['w-4/5', 'w-3/5', 'w-2/3', 'w-1/2', 'w-3/4'];

export function TableSkeleton({
  rows = 5,
  cols = 5,
  showToolbar = true,
  className = '',
}: TableSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải bảng dữ liệu"
      className={[
        'w-full overflow-hidden rounded-xl border border-border-subtle bg-surface',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showToolbar && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle px-5 py-4">
          <Skeleton rounded="lg" className="h-9 w-64 max-w-full" />
          <div className="flex items-center gap-2">
            <Skeleton rounded="lg" className="h-8 w-24" />
            <Skeleton rounded="lg" className="h-8 w-20" />
          </div>
        </div>
      )}

      <div className="overflow-x-auto">
        <div className="border-b border-border-subtle bg-surface-hover px-4 py-3">
          <div
            className="grid gap-4"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((_, colIdx) => (
              <Skeleton key={`head-${colIdx}`} className="h-3.5 w-20" />
            ))}
          </div>
        </div>

        <div className="divide-y divide-border-subtle">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div
              key={`row-${rowIdx}`}
              className="grid items-center gap-4 px-4 py-3.5"
              style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: cols }).map((_, colIdx) => (
                <Skeleton
                  key={`cell-${rowIdx}-${colIdx}`}
                  className={`h-4 ${CELL_WIDTHS[(rowIdx + colIdx) % CELL_WIDTHS.length]}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface CardSkeletonProps {
  lines?: number;
  showHeader?: boolean;
  showFooter?: boolean;
  className?: string;
}

export function CardSkeleton({
  lines = 3,
  showHeader = true,
  showFooter = false,
  className = '',
}: CardSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải nội dung thẻ"
      className={[
        'rounded-xl border border-border-subtle bg-surface p-5 space-y-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {showHeader && (
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2 flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-56 max-w-full" />
          </div>
          <Skeleton rounded="lg" className="h-9 w-9 shrink-0" />
        </div>
      )}

      <div className="space-y-2.5">
        {Array.from({ length: lines }).map((_, idx) => (
          <Skeleton
            key={`line-${idx}`}
            className={`h-3.5 ${idx === lines - 1 ? 'w-2/3' : 'w-full'}`}
          />
        ))}
      </div>

      {showFooter && (
        <div className="flex items-center justify-between border-t border-border-subtle pt-3">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton rounded="lg" className="h-7 w-20" />
        </div>
      )}
    </div>
  );
}

export interface StatStripSkeletonProps {
  count?: number;
  className?: string;
}

export function StatStripSkeleton({
  count = 4,
  className = '',
}: StatStripSkeletonProps) {
  return (
    <div
      aria-busy="true"
      aria-label="Đang tải chỉ số tổng quan"
      className={[
        'grid grid-cols-1 divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-surface sm:grid-cols-2 sm:divide-y-0 sm:divide-x xl:grid-cols-4',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div key={`stat-${idx}`} className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton rounded="md" className="h-4 w-4" />
          </div>
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-3 w-36 max-w-full" />
        </div>
      ))}
    </div>
  );
}
