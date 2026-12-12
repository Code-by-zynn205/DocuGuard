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
  /** Cho phép điều khiển bộ lọc từ bên ngoài (VD: khi bấm StatCard lọc trực tiếp bảng) */
  filterValue?: string;
  onFilterChange?: (value: string) => void;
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
  filterValue,
  onFilterChange,
  toolbarRight,
  emptyTitle = 'Không có dữ liệu phù hợp',
  emptyDescription = 'Thử thay đổi từ khóa tìm kiếm hoặc bộ lọc trạng thái.',
  emptyIcon,
  emptyAction,
  onRowClick,
  className = '',
}: DataTableProps<T>) {
  const [searchQuery, setSearchQuery] = useState('');
  const [internalFilter, setInternalFilter] = useState('all');

  const selectedFilter = filterValue !== undefined ? filterValue : internalFilter;
  const setSelectedFilter = (next: string) => {
    if (filterValue === undefined) {
      setInternalFilter(next);
    }
    onFilterChange?.(next);
  };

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
    <div
      className={[
        'w-full overflow-hidden rounded-xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C]',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Warm Matte Toolbar */}
      {(searchable || (filterOptions && filterOptions.length > 0) || toolbarRight) && (
        <div className="flex flex-col gap-3 border-b border-[#E5E2D9] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-3">
            {searchable && (
              <div className="relative min-w-[240px] flex-1 max-w-sm">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C] dark:text-[#8E8A82]"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  className="h-10 w-full rounded-lg border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] pl-10 pr-8 text-sm text-[#24231F] dark:text-[#E6E4DF] placeholder:text-[#78716C] dark:placeholder:text-[#8E8A82] focus:border-[#36537E] dark:focus:border-[#688CC0] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xóa từ khóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#24231F] dark:hover:text-[#EAE8E3] cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}

            {/* Clean Segmented Filter Pills */}
            {filterOptions && filterOptions.length > 0 && (
              <div
                role="group"
                aria-label={`Lọc theo ${filterLabel}`}
                className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EAE7E0] dark:bg-[#1A1C20] p-1"
              >
                <button
                  type="button"
                  onClick={() => setSelectedFilter('all')}
                  className={[
                    'rounded-md px-3 py-1.5 text-[13px] font-medium transition-all cursor-pointer',
                    selectedFilter === 'all'
                      ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                      : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F] dark:hover:text-[#EAE8E3]',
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
                      'rounded-md px-3 py-1.5 text-[13px] font-medium transition-all cursor-pointer',
                      selectedFilter === opt.value
                        ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                        : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F] dark:hover:text-[#EAE8E3]',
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
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[#36537E] hover:underline dark:text-[#8FB3E6] transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Đặt lại
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-3 sm:justify-end">
            <span className="font-mono text-xs font-medium text-[#6B665E] dark:text-[#969288] tabular-nums">
              {loading ? 'Đang tải...' : `${filteredData.length} / ${data.length} mục`}
            </span>
            {toolbarRight}
          </div>
        </div>
      )}

      {/* Warm Matte High-Readability Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-[#DFDCD3] dark:border-[#323741] bg-[#EFECE5] dark:bg-[#2A2E36]">
              {columns.map((col) => (
                <th
                  key={col.key}
                  style={col.width ? { width: col.width } : undefined}
                  className={`px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#B5B1A7] whitespace-nowrap ${ALIGN_CLASS[col.align ?? 'left']}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EAE7E0] dark:divide-[#2E333C]">
            {loading ? (
              Array.from({ length: 5 }).map((_, rowIdx) => (
                <tr key={`skeleton-${rowIdx}`}>
                  {columns.map((col) => (
                    <td key={col.key} className="px-4 py-4">
                      <div className="h-4 w-full max-w-[180px] animate-pulse rounded bg-[#E6E3DA] dark:bg-[#323741]" />
                    </td>
                  ))}
                </tr>
              ))
            ) : filteredData.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-6 py-16 text-center">
                  <div className="mx-auto flex max-w-sm flex-col items-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#EAE7E0] dark:bg-[#2A2E36] text-[#78716C]">
                      {emptyIcon ?? <Inbox className="h-6 w-6" />}
                    </div>
                    <h3 className="mt-3.5 text-base font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                      {emptyTitle}
                    </h3>
                    <p className="mt-1.5 text-sm text-[#57534E] dark:text-[#A8A49B]">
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
                      ? 'cursor-pointer hover:bg-[#EFECE5] dark:hover:bg-[#2A2E36]'
                      : 'hover:bg-[#F3F1EC] dark:hover:bg-[#282C33]',
                  ].join(' ')}
                >
                  {columns.map((col) => {
                    const fallbackValue = col.accessor
                      ? col.accessor(row)
                      : (row as Record<string, unknown>)[col.key];

                    return (
                      <td
                        key={col.key}
                        className={`px-4 py-3.5 text-sm text-[#24231F] dark:text-[#E6E4DF] ${ALIGN_CLASS[col.align ?? 'left']}`}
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
