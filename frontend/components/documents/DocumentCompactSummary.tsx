'use client';

import React from 'react';
import { Sparkles } from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import type { VaultStatusFilter } from './document-helpers';

export interface VaultCompactStats {
  total: number;
  verified: number;
  pendingScan: number;
  quarantined: number;
  needsReview: number;
}

export interface DocumentCompactSummaryProps {
  stats: VaultCompactStats;
  loading: boolean;
  activeFilter: VaultStatusFilter;
  hasFolderFilter: boolean;
  onSelectFilter: (next: VaultStatusFilter) => void;
}

/**
 * Dải tổng quan gọn 1 dòng (~44px) thay cho 4 hộp StatCard cao 120px,
 * giúp Kho tài liệu hiển thị ngay 5–7 tệp đầu tiên trên màn hình 1280×800.
 */
export function DocumentCompactSummary({
  stats,
  loading,
  activeFilter,
  hasFolderFilter,
  onSelectFilter,
}: DocumentCompactSummaryProps) {
  if (loading) {
    return (
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} rounded="lg" className="h-7 w-28" />
        ))}
      </div>
    );
  }

  const items: {
    key: VaultStatusFilter;
    label: string;
    count: number;
    dotClass: string;
    activeClass: string;
  }[] = [
    {
      key: 'all',
      label: 'Tổng tệp',
      count: stats.total,
      dotClass: 'bg-brand',
      activeClass: 'border-brand-border bg-brand-soft text-brand-text',
    },
    {
      key: 'verified',
      label: 'Đã xác minh',
      count: stats.verified,
      dotClass: 'bg-success-dot',
      activeClass: 'border-success-border bg-success-soft text-success-text',
    },
    {
      key: 'pending_scan',
      label: 'Cần rà soát',
      count: stats.pendingScan,
      dotClass: 'bg-warning-dot',
      activeClass: 'border-warning-border bg-warning-soft text-warning-text',
    },
    {
      key: 'quarantined',
      label: 'Đã cách ly',
      count: stats.quarantined,
      dotClass: 'bg-danger-dot',
      activeClass: 'border-danger-border bg-danger-soft text-danger-text',
    },
  ];

  return (
    <div
      role="group"
      aria-label="Tổng quan trạng thái kho tài liệu"
      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle bg-surface px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {items.map((item) => {
          const isActive =
            item.key === 'all'
              ? activeFilter === 'all' && !hasFolderFilter
              : activeFilter === item.key;

          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isActive}
              onClick={() =>
                onSelectFilter(
                  item.key === 'all'
                    ? 'all'
                    : activeFilter === item.key
                      ? 'all'
                      : item.key,
                )
              }
              className={[
                'inline-flex h-8 items-center gap-2 rounded-lg border px-2.5 text-xs font-medium transition-colors cursor-pointer',
                isActive
                  ? `${item.activeClass} font-semibold`
                  : 'border-transparent bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink',
              ].join(' ')}
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`}
              />
              <span>{item.label}</span>
              <span className="font-mono text-xs font-bold tabular-nums">
                {item.count}
              </span>
            </button>
          );
        })}
      </div>

      {stats.needsReview > 0 && (
        <button
          type="button"
          aria-pressed={activeFilter === 'needs_review'}
          onClick={() =>
            onSelectFilter(
              activeFilter === 'needs_review' ? 'all' : 'needs_review',
            )
          }
          className={[
            'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer',
            activeFilter === 'needs_review'
              ? 'border-warning-border bg-warning-soft text-warning-text ring-1 ring-warning-dot/30'
              : 'border-warning-border bg-warning-soft/75 text-warning-text hover:bg-warning-soft',
          ].join(' ')}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Cần duyệt thư mục</span>
          <span className="rounded-full bg-surface px-1.5 py-0.2 font-mono text-[11px] font-bold tabular-nums">
            {stats.needsReview}
          </span>
        </button>
      )}
    </div>
  );
}
