'use client';

import React, { useMemo, useState } from 'react';
import { Inbox, Search, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export interface DataTableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'center' | 'right';
  width?: string;
  accessor?: (row: T) => string | number | boolean | null | undefined;
  render?: (row: T, index: number) => React.ReactNode;
}

export interface DataTableFilterOption {
  label: string;
  value: string;
}

export interface DataTableProps<T> {
  data: T[];
  columns: DataTableColumn<T>[];
  rowKey?: (row: T, index: number) => string;
  loading?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  searchKeys?: (keyof T)[];
  searchPredicate?: (row: T, query: string) => boolean;
  filterLabel?: string;
  filterKey?: keyof T;
  filterOptions?: DataTableFilterOption[];
  filterPredicate?: (row: T, filterValue: string) => boolean;
  toolbarRight?: React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyIcon?: React.ReactNode;
  emptyAction?: React.ReactNode;
  onRowClick?: (row: T) => void;
  className?: string;
}

const ALIGN_CLASS = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right',
} as const;

/**
 * Frameless Clean DataTable (Linear / Vercel / GitHub style)
 * Bỏ khung hộp bao ngoài — dùng toolbar thoáng, bộ lọc dạng segmented pills và đường kẻ ngang mảnh.
 */
export function DataTable<T>({
  data,
  columns,
  rowKey,
  loading = false,
  searchable = true,
  searchPlaceholder = 'Tìm kiếm dữ liệu...',
  searchKeys,
  searchPredicate,
  filterLabel = 'Trạng thái',
  filterKey,
  filterOptions,
  filterPredicate,
  toolbarRight,
  emptyTitle = 'Không có dữ liệu phù hợp',
  emptyDescription = 'Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái.',
  emptyIcon,
  emptyAction,
  onRowClick,
  className = '',
}: DataTableProps<T>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState('all');

  const filteredData = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    return data.filter((row) => {
      if (selectedFilter !== 'all') {
        if (filterPredicate) {
          if (!filterPredicate(row, selectedFilter)) return false;
        } else if (filterKey) {
          const val = row[filterKey];
          if (String(val ?? '') !== selectedFilter) return false;
        }
      }

      if (normalizedQuery) {
        if (searchPredicate) {
          return searchPredicate(row, normalizedQuery);
        }

        if (searchKeys && searchKeys.length > 0) {
          return searchKeys.some((key) => {
            const val = row[key];
            return String(val ?? '').toLowerCase().includes(normalizedQuery);
          });
        }

        return columns.some((col) => {
          if (col.accessor) {
            return String(col.accessor(row) ?? '')
              .toLowerCase()
              .includes(normalizedQuery);
          }
          const raw = (row as Record<string, unknown>)[col.key];
          if (
            typeof raw === 'string' ||
            typeof raw === 'number' ||
            typeof raw === 'boolean'
          ) {
            return String(raw).toLowerCase().includes(normalizedQuery);
          }
          return false;
        });
      }

      return true;
    });
  }, [
    data,
    searchQuery,
    selectedFilter,
    filterPredicate,
    filterKey,
    searchPredicate,
    searchKeys,
    columns,
  ]);

  const hasActiveFilters = searchQuery.trim() !== '' || selectedFilter !== 'all';

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedFilter('all');
  };

  const resolveRowKey = (row: T, index: number): string => {
    if (rowKey) return rowKey(row, index);
    const record = row as Record<string, unknown>;
    if (typeof record._id === 'string') return record._id;
    if (typeof record.id === 'string') return record.id;
    return String(index);
  };

  return (
    <div className={['w-full', className].filter(Boolean).join(' ')}>
      {/* Frameless Minimal Toolbar */}
      {(searchable || (filterOptions && filterOptions.length > 0) || toolbarRight) && (
        <div className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {searchable && (
              <div className="relative min-w-[220px] flex-1 max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-zinc-500"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-8 w-full rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] pl-8 pr-7 text-xs text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:border-cyan-500/70 focus:bg-white dark:focus:bg-white/[0.05] focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-zinc-200 cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}

            {/* Clean Segmented Filter Pills (Linear / Vercel style) */}
            {filterOptions && filterOptions.length > 0 && (
              <div
                role="group"
                aria-label={`Lọc theo ${filterLabel}`}
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100/80 dark:bg-white/[0.04] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setSelectedFilter('all')}
                  className={[
                    'rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer',
                    selectedFilter === 'all'
                      ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-2xs'
                      : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200',
                  ].join(' ')}
                >
                  Tất cả
                </button>
                {filterOptions.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSelectedFilter(opt.value)}
                    className={[
                      'rounded-md px-2.5 py-1 text-xs font-medium transition-all cursor-pointer',
                      selectedFilter === opt.value
                        ? 'bg-white dark:bg-zinc-800 text-slate-950 dark:text-white shadow-2xs'
                        : 'text-slate-500 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-200',
                    ].join(' ')}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
              >
                <X className="h-3 w-3" />
                Đặt lại
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500 tabular-nums">
              {loading ? 'Đang tải...' : `${filteredData.length} / ${data.length}`}
            </span>
            {toolbarRight}
          </div>
        </div>
      )}

      {/* Clean Horizontal-Hairline Table */}
      <div className="overflow-x-auto border-y border-slate-200/80 dark:border-white/[0.07]">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200/80 dark:border-white/[0.07]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`px-3 py-2.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500 whitespace-nowrap first:pl-1 last:pr-1 ${ALIGN_CLASS[col.align ?? 'left']}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {loading ? (
              Array.from({ length: 5 }).map((_, rowIdx) => (
                <tr key={`skeleton-${rowIdx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-3 py-3.5 first:pl-1 last:pr-1">
                      <div className="h-4 w-full max-w-[160px] animate-pulse rounded bg-slate-200/80 dark:bg-zinc-800/80" />
                    </td>
                  ))}
                </tr>
              ))
            ) : filteredData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-16 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-white/[0.05] text-slate-400 dark:text-zinc-500">
                      {emptyIcon ?? <Inbox className="h-5 w-5" />}
                    </div>
                    <h3 className="mt-3 text-sm font-medium text-slate-900 dark:text-zinc-100">
                      {emptyTitle}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500 dark:text-zinc-500">
                      {emptyDescription}
                    </p>
                    <div className="mt-4 flex items-center gap-2">
                      {hasActiveFilters && (
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={resetFilters}
                        >
                          Xóa bộ lọc
                        </Button>
                      )}
                      {emptyAction}
                    </div>
                  </div>
                </td>
              </tr>
            ) : (
              filteredData.map((row, rowIdx) => (
                <tr
                  key={resolveRowKey(row, rowIdx)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={[
                    'transition-colors',
                    onRowClick
                      ? 'cursor-pointer hover:bg-slate-50/90 dark:hover:bg-white/[0.03]'
                      : 'hover:bg-slate-50/70 dark:hover:bg-white/[0.025]',
                  ].join(' ')}
                >
                  {columns.map((col) => {
                    const fallbackValue = col.accessor
                      ? col.accessor(row)
                      : (row as Record<string, unknown>)[col.key];

                    return (
                      <td
                        key={col.key}
                        className={`px-3 py-3 text-slate-700 dark:text-zinc-200 first:pl-1 last:pr-1 ${ALIGN_CLASS[col.align ?? 'left']}`}
                      >
                        {col.render
                          ? col.render(row, rowIdx)
                          : (fallbackValue as React.ReactNode) ?? '—'}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
