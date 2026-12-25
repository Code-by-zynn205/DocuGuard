'use client';

import React from 'react';
import { FolderKanban, Globe, Lock, Upload, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROLE_COLORS, ROLE_LABELS } from '@/constants';
import type { UserRole } from '@/types';
import {
  DocumentCompactSummary,
  type VaultCompactStats,
} from './DocumentCompactSummary';
import type { VaultScope, VaultStatusFilter } from './document-helpers';

export interface DocumentVaultHeaderProps {
  userRole: UserRole;
  isAdmin: boolean;
  vaultScope: VaultScope;
  organizingAll: boolean;
  stats: VaultCompactStats;
  loading: boolean;
  statusFilter: VaultStatusFilter;
  hasFolderFilter: boolean;
  onScopeChange: (next: VaultScope) => void;
  onSelectFilter: (next: VaultStatusFilter) => void;
  onOrganizeAll: () => void;
  onOpenUpload: () => void;
}

export function DocumentVaultHeader({
  userRole,
  isAdmin,
  vaultScope,
  organizingAll,
  stats,
  loading,
  statusFilter,
  hasFolderFilter,
  onScopeChange,
  onSelectFilter,
  onOrganizeAll,
  onOpenUpload,
}: DocumentVaultHeaderProps) {
  return (
    <div className="space-y-3">
      {/* Dòng 1: Tiêu đề + Vai trò + Nút hành động */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Kho tài liệu
            </h1>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${ROLE_COLORS[userRole]}`}
            >
              {ROLE_LABELS[userRole]}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Tài liệu mặc định riêng tư — kéo thả tệp trực tiếp vào trang để lưu và bảo vệ SHA-256.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            loading={organizingAll}
            onClick={onOrganizeAll}
            leftIcon={<FolderKanban className="h-4 w-4 text-brand-text" />}
          >
            {organizingAll ? 'Đang sắp xếp...' : 'Tự động sắp xếp'}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={onOpenUpload}
            leftIcon={<Upload className="h-4 w-4" />}
          >
            Tải tài liệu lên
          </Button>
        </div>
      </div>

      {/* Dòng 2: Scope Tabs + Dải KPI tổng quan gọn 1 dòng */}
      <div className="flex flex-col gap-2.5 xl:flex-row xl:items-center xl:justify-between">
        <div
          role="tablist"
          aria-label="Phạm vi kho tài liệu"
          className="inline-flex flex-wrap items-center gap-1 self-start rounded-xl bg-surface-muted p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={vaultScope === 'mine'}
            onClick={() => onScopeChange('mine')}
            className={[
              'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all cursor-pointer',
              vaultScope === 'mine'
                ? 'bg-surface text-ink shadow-2xs'
                : 'text-ink-secondary hover:text-ink',
            ].join(' ')}
          >
            <Lock className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
            Tài liệu của tôi
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={vaultScope === 'shared'}
            onClick={() => onScopeChange('shared')}
            className={[
              'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all cursor-pointer',
              vaultScope === 'shared'
                ? 'bg-surface text-ink shadow-2xs'
                : 'text-ink-secondary hover:text-ink',
            ].join(' ')}
          >
            <Users className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
            Được chia sẻ với tôi
          </button>

          {isAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={vaultScope === 'all'}
              onClick={() => onScopeChange('all')}
              className={[
                'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition-all cursor-pointer',
                vaultScope === 'all'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink',
              ].join(' ')}
            >
              <Globe className="h-3.5 w-3.5 text-warning-text" aria-hidden="true" />
              Quản trị toàn kho
            </button>
          )}
        </div>

        <DocumentCompactSummary
          stats={stats}
          loading={loading}
          activeFilter={statusFilter}
          hasFolderFilter={hasFolderFilter}
          onSelectFilter={onSelectFilter}
        />
      </div>
    </div>
  );
}
