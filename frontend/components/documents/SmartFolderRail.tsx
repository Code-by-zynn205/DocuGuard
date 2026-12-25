'use client';

import React, { useState } from 'react';
import {
  Folder,
  FolderOpen,
  HardDrive,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';
import {
  getFolderTheme,
  type FolderSummaryItem,
} from './document-helpers';

export interface SmartFolderRailProps {
  folders: FolderSummaryItem[];
  totalCount: number;
  selectedFolder: string;
  onSelectFolder: (folder: string) => void;
}

/**
 * Cây thư mục thông minh kiểu Google Drive / Notion:
 * - Trên lg+: thanh trái cố định 196px có thể thu gọn.
 * - Trên màn hình nhỏ: thanh pill cuộn ngang 1 dòng.
 */
export function SmartFolderRail({
  folders,
  totalCount,
  selectedFolder,
  onSelectFolder,
}: SmartFolderRailProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <>
      {/* Mobile & Tablet (< lg): Thanh pill 1 dòng cuộn ngang */}
      <nav
        aria-label="Thư mục thông minh"
        className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:hidden"
      >
        <button
          type="button"
          onClick={() => onSelectFolder('all')}
          className={[
            'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
            selectedFolder === 'all'
              ? 'border-brand-border bg-brand-soft text-brand-text'
              : 'border-border-subtle bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink',
          ].join(' ')}
        >
          <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tất cả</span>
          <span className="font-mono text-[11px] opacity-80 tabular-nums">
            {totalCount}
          </span>
        </button>

        {folders.map((folder) => {
          const isActive = selectedFolder === folder.name;
          return (
            <button
              key={folder.name}
              type="button"
              onClick={() => onSelectFolder(isActive ? 'all' : folder.name)}
              className={[
                'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                isActive
                  ? 'border-brand-border bg-brand-soft text-brand-text font-semibold'
                  : 'border-border-subtle bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink',
              ].join(' ')}
            >
              {isActive ? (
                <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <Folder className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="whitespace-nowrap">{folder.name}</span>
              <span className="font-mono text-[11px] opacity-80 tabular-nums">
                {folder.count}
              </span>
              {folder.needsReviewCount > 0 && (
                <span
                  title={`${folder.needsReviewCount} tệp chờ duyệt phân loại AI`}
                  className="inline-flex h-2 w-2 rounded-full bg-warning-dot"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Desktop (lg+): Cây thư mục trái 196px có thể thu gọn */}
      <aside
        aria-label="Cây thư mục thông minh"
        className={[
          'hidden lg:flex lg:flex-col shrink-0 self-start rounded-xl border border-border-subtle bg-surface transition-all duration-200',
          collapsed ? 'w-13' : 'w-[196px]',
        ].join(' ')}
      >
        <div
          className={[
            'flex items-center border-b border-border-subtle px-3 py-2.5',
            collapsed ? 'justify-center' : 'justify-between gap-2',
          ].join(' ')}
        >
          {!collapsed && (
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-xs font-bold uppercase tracking-wider text-ink-muted">
                Thư mục
              </span>
              <span className="rounded-full bg-surface-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary tabular-nums">
                {folders.length}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Mở rộng cây thư mục' : 'Thu gọn cây thư mục'}
            title={collapsed ? 'Mở rộng cây thư mục' : 'Thu gọn cây thư mục'}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="p-2 space-y-0.5 max-h-[calc(100vh-15rem)] overflow-y-auto">
          <button
            type="button"
            onClick={() => onSelectFolder('all')}
            title={`Tất cả tài liệu (${totalCount})`}
            className={[
              'flex w-full items-center rounded-lg text-left transition-colors cursor-pointer',
              collapsed ? 'justify-center p-2' : 'justify-between gap-2 px-2.5 py-2',
              selectedFolder === 'all'
                ? 'bg-brand-soft text-brand-text font-semibold'
                : 'text-ink-secondary hover:bg-surface-hover hover:text-ink',
            ].join(' ')}
          >
            <span className="flex items-center gap-2 min-w-0">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-brand text-brand-foreground">
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              {!collapsed && (
                <span className="truncate text-[13px]">Tất cả tài liệu</span>
              )}
            </span>
            {!collapsed && (
              <span className="font-mono text-[11px] font-semibold tabular-nums">
                {totalCount}
              </span>
            )}
          </button>

          {folders.map((folder) => {
            const isActive = selectedFolder === folder.name;
            const theme = getFolderTheme(folder.name);
            return (
              <button
                key={folder.name}
                type="button"
                onClick={() => onSelectFolder(isActive ? 'all' : folder.name)}
                title={`${folder.name} (${folder.count} tệp)${folder.needsReviewCount > 0 ? ` • ${folder.needsReviewCount} chờ duyệt` : ''}`}
                className={[
                  'flex w-full items-center rounded-lg text-left transition-colors cursor-pointer',
                  collapsed
                    ? 'relative justify-center p-2'
                    : 'justify-between gap-2 px-2.5 py-2',
                  isActive
                    ? 'bg-brand-soft text-brand-text font-semibold'
                    : 'text-ink-secondary hover:bg-surface-hover hover:text-ink',
                ].join(' ')}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md ${theme.iconBg} ${theme.iconText}`}
                  >
                    {isActive ? (
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Folder className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </span>
                  {!collapsed && (
                    <span className="truncate text-[13px]">{folder.name}</span>
                  )}
                </span>

                {collapsed ? (
                  folder.needsReviewCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-warning-dot" />
                  )
                ) : (
                  <span className="flex shrink-0 items-center gap-1.5">
                    {folder.needsReviewCount > 0 && (
                      <span
                        title={`${folder.needsReviewCount} tệp chờ duyệt phân loại AI`}
                        className="inline-flex items-center gap-0.5 rounded bg-warning-soft px-1 py-0.5 font-mono text-[10px] font-bold text-warning-text"
                      >
                        <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                        {folder.needsReviewCount}
                      </span>
                    )}
                    <span className="font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                      {folder.count}
                    </span>
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
