'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Copy,
  Download,
  Eye,
  FileLock2,
  FileSearch,
  FileText,
  FolderInput,
  FolderOpen,
  Globe,
  Inbox,
  LayoutGrid,
  List,
  Lock,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CardSkeleton, TableSkeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import { chatDocumentHref } from '@/lib/chat-documents';
import type { Document } from '@/types';
import {
  canAskAI,
  canEditDoc,
  canManageDoc,
  formatBytes,
  formatDateTime,
  getAiConfidencePercent,
  getFileExtension,
  getFolderName,
  getFolderTheme,
  getVaultStatus,
  isCsvDocument,
  isNeedsClassificationReview,
  SMART_FOLDERS,
  VAULT_STATUS_META,
  type VaultScope,
  type VaultStatusFilter,
  type ViewMode,
} from './document-helpers';

export interface DocumentListSectionProps {
  documents: Document[];
  totalVaultCount: number;
  loading: boolean;
  vaultScope: VaultScope;
  selectedFolder: string;
  statusFilter: VaultStatusFilter;
  isAdmin: boolean;
  userId?: string;
  onClearFolder: () => void;
  onStatusFilterChange: (next: VaultStatusFilter) => void;
  onOpenPreview: (doc: Document, tab?: 'preview' | 'details') => void;
  onOpenEdit: (doc: Document) => void;
  onOpenShare: (doc: Document) => void;
  onOpenDelete: (doc: Document) => void;
  onOpenUpload: () => void;
  onDownload: (doc: Document) => void;
  onCopyHash: (doc: Document) => void;
  onQuickRecover: (doc: Document) => void;
  onQuickReseal: (doc: Document) => void;
  onQuarantine: (doc: Document) => void;
  onBulkMutated: () => Promise<void> | void;
}

function formatCompactDate(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function DocumentListSection({
  documents,
  totalVaultCount,
  loading,
  vaultScope,
  selectedFolder,
  statusFilter,
  isAdmin,
  userId,
  onClearFolder,
  onStatusFilterChange,
  onOpenPreview,
  onOpenEdit,
  onOpenShare,
  onOpenDelete,
  onOpenUpload,
  onDownload,
  onCopyHash,
  onQuickRecover,
  onQuickReseal,
  onQuarantine,
  onBulkMutated,
}: DocumentListSectionProps) {
  const router = useRouter();
  const toast = useToast();

  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);
  const [bulkFolder, setBulkFolder] = useState<string>(SMART_FOLDERS[0]);
  const [bulkBusy, setBulkBusy] = useState<'move' | 'delete' | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  useEffect(() => {
    if (!openMenuDocId) return;
    const closeMenu = () => setOpenMenuDocId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuDocId]);

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return documents.filter((doc) => {
      if (statusFilter === 'needs_review') {
        if (!isNeedsClassificationReview(doc)) return false;
      } else if (statusFilter !== 'all') {
        if (getVaultStatus(doc) !== statusFilter) return false;
      }

      if (!q) return true;
      return (
        doc.originalFileName.toLowerCase().includes(q) ||
        doc.title.toLowerCase().includes(q) ||
        doc.department.toLowerCase().includes(q) ||
        (doc.folderPath ?? '').toLowerCase().includes(q) ||
        doc.fileHash.toLowerCase().includes(q)
      );
    });
  }, [documents, searchQuery, statusFilter]);

  const selectableDocs = useMemo(
    () =>
      filteredDocuments.filter(
        (doc) => canEditDoc(doc) || canManageDoc(doc, isAdmin),
      ),
    [filteredDocuments, isAdmin],
  );

  const selectableIdSet = useMemo(
    () => new Set(selectableDocs.map((d) => d._id)),
    [selectableDocs],
  );

  const validSelectedIds = useMemo(
    () => selectedIds.filter((id) => selectableIdSet.has(id)),
    [selectedIds, selectableIdSet],
  );

  const validSelectedDocs = useMemo(() => {
    const idSet = new Set(validSelectedIds);
    return selectableDocs.filter((doc) => idSet.has(doc._id));
  }, [selectableDocs, validSelectedIds]);

  const deletableSelectedDocs = useMemo(
    () => validSelectedDocs.filter((doc) => canManageDoc(doc, isAdmin)),
    [validSelectedDocs, isAdmin],
  );

  const allSelectableChecked =
    selectableDocs.length > 0 &&
    validSelectedIds.length === selectableDocs.length;

  const toggleSelectOne = (docId: string) => {
    setSelectedIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId],
    );
  };

  const toggleSelectAll = () => {
    if (allSelectableChecked) {
      setSelectedIds([]);
    } else {
      setSelectedIds(selectableDocs.map((d) => d._id));
    }
  };

  const handleBulkMoveFolder = async () => {
    if (validSelectedDocs.length === 0 || bulkBusy) return;
    setBulkBusy('move');
    let successCount = 0;
    let lastErr: unknown = null;

    for (const doc of validSelectedDocs) {
      try {
        await apiClient.patch(
          `/documents/${doc._id}/folder`,
          { folderPath: bulkFolder, approveReview: false },
          { mockFallback: false },
        );
        successCount += 1;
      } catch (err) {
        lastErr = err;
      }
    }

    setBulkBusy(null);
    setSelectedIds([]);
    await onBulkMutated();
    emitDataSync('bulk-folder-updated');

    if (successCount > 0) {
      toast.success(
        `Đã chuyển ${successCount}/${validSelectedDocs.length} tài liệu`,
        `Thư mục đích: ${bulkFolder}`,
      );
    } else if (lastErr) {
      toast.error('Chuyển thư mục hàng loạt thất bại', normalizeApiError(lastErr));
    }
  };

  const handleBulkDeleteConfirm = async () => {
    if (deletableSelectedDocs.length === 0 || bulkBusy) return;
    setBulkBusy('delete');
    let successCount = 0;
    let lastErr: unknown = null;

    for (const doc of deletableSelectedDocs) {
      try {
        await apiClient.delete(`/documents/${doc._id}`, { mockFallback: false });
        successCount += 1;
      } catch (err) {
        lastErr = err;
      }
    }

    setBulkBusy(null);
    setBulkDeleteConfirmOpen(false);
    setSelectedIds([]);
    await onBulkMutated();
    emitDataSync('bulk-documents-deleted');

    if (successCount > 0) {
      toast.success(
        `Đã xóa ${successCount} tài liệu`,
        'Các tài liệu đã chọn đã được gỡ khỏi kho hoạt động.',
      );
    } else if (lastErr) {
      toast.error('Xóa hàng loạt thất bại', normalizeApiError(lastErr));
    }
  };

  const renderPrivacyBadge = (doc: Document) => {
    if (doc.isOwner === false) {
      return (
        <span
          title={`Được chia sẻ bởi ${doc.ownerEmail || 'chủ sở hữu'}`}
          className={[
            'inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
            doc.accessLevel === 'edit'
              ? 'border-success-border bg-success-soft text-success-text'
              : 'border-brand-border bg-brand-soft text-brand-text',
          ].join(' ')}
        >
          <Users className="h-2.5 w-2.5" aria-hidden="true" />
          {doc.accessLevel === 'edit' ? 'Sửa' : 'Xem'}
        </span>
      );
    }
    if (doc.visibility === 'shared_org') {
      return (
        <span
          title="Đang chia sẻ toàn tổ chức"
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-success-border bg-success-soft px-1.5 py-0.5 text-[10px] font-semibold text-success-text"
        >
          <Globe className="h-2.5 w-2.5" aria-hidden="true" />
          Tổ chức
        </span>
      );
    }
    if ((doc.sharedWith?.length ?? 0) > 0) {
      return (
        <span
          title={`Đã chia sẻ với ${doc.sharedWith?.length} người`}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand-text"
        >
          <Users className="h-2.5 w-2.5" aria-hidden="true" />
          {doc.sharedWith?.length}
        </span>
      );
    }
    return (
      <span
        title="Tài liệu riêng tư"
        className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border-subtle bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-ink-muted"
      >
        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
        Riêng tư
      </span>
    );
  };

  const renderOverflowMenu = (doc: Document, openUpward: boolean) => {
    const isQuarantined = getVaultStatus(doc) === 'quarantined';
    const rowCanEdit = canEditDoc(doc);
    const rowCanManage = canManageDoc(doc, isAdmin);
    const needsReview = isNeedsClassificationReview(doc);
    const askAiAllowed = canAskAI(doc, userId);

    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className={[
          'absolute right-0 z-30 w-56 overflow-hidden rounded-xl border border-border-strong bg-surface p-1.5 shadow-xl text-left',
          openUpward ? 'bottom-9' : 'top-9',
        ].join(' ')}
      >
        {askAiAllowed && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuDocId(null);
              router.push(chatDocumentHref(doc._id));
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-brand-text hover:bg-brand-soft cursor-pointer"
          >
            <MessagesSquare className="h-4 w-4" />
            Hỏi AI theo tài liệu
          </button>
        )}
        {rowCanEdit && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuDocId(null);
              onOpenEdit(doc);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink hover:bg-surface-hover cursor-pointer"
          >
            <Pencil className="h-4 w-4 text-ink-muted" />
            Sửa thông tin &amp; nội dung
          </button>
        )}
        {rowCanEdit && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuDocId(null);
              onOpenPreview(doc, 'details');
            }}
            className={[
              'flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] cursor-pointer',
              needsReview
                ? 'font-semibold text-warning-text hover:bg-warning-soft'
                : 'font-medium text-brand-text hover:bg-brand-soft',
            ].join(' ')}
          >
            {needsReview ? (
              <Sparkles className="h-4 w-4" />
            ) : (
              <FolderOpen className="h-4 w-4" />
            )}
            {needsReview ? 'Duyệt thư mục AI' : 'Đổi / Duyệt thư mục'}
          </button>
        )}
        {rowCanManage && (
          <button
            type="button"
            onClick={() => {
              setOpenMenuDocId(null);
              onOpenShare(doc);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-brand-text hover:bg-brand-soft cursor-pointer"
          >
            <Share2 className="h-4 w-4" />
            Chia sẻ &amp; Phân quyền
          </button>
        )}
        {isQuarantined && rowCanManage && (
          <>
            <button
              type="button"
              onClick={() => {
                setOpenMenuDocId(null);
                onQuickRecover(doc);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-success-text hover:bg-success-soft cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              Khôi phục bản gốc 1-Click
            </button>
            <button
              type="button"
              onClick={() => {
                setOpenMenuDocId(null);
                onQuickReseal(doc);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-brand-text hover:bg-brand-soft cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4" />
              Chấp nhận &amp; Niêm phong v+1
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => {
            setOpenMenuDocId(null);
            onOpenPreview(doc, 'details');
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink hover:bg-surface-hover cursor-pointer"
        >
          <Eye className="h-4 w-4 text-ink-muted" />
          Chi tiết &amp; Mã SHA-256
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenuDocId(null);
            onCopyHash(doc);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink hover:bg-surface-hover cursor-pointer"
        >
          <Copy className="h-4 w-4 text-ink-muted" />
          Sao chép SHA-256
        </button>
        <button
          type="button"
          onClick={() => {
            setOpenMenuDocId(null);
            onDownload(doc);
          }}
          className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink hover:bg-surface-hover cursor-pointer"
        >
          <Download className="h-4 w-4 text-ink-muted" />
          Tải xuống tệp
        </button>
        {rowCanManage && (
          <button
            type="button"
            disabled={isQuarantined}
            onClick={() => {
              setOpenMenuDocId(null);
              onQuarantine(doc);
            }}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-warning-text hover:bg-warning-soft disabled:opacity-45 cursor-pointer"
          >
            <ShieldAlert className="h-4 w-4" />
            {isQuarantined ? 'Đã cách ly' : 'Cách ly kiểm dịch'}
          </button>
        )}
        {rowCanManage && (
          <>
            <div className="my-1 border-t border-border-subtle" />
            <button
              type="button"
              onClick={() => {
                setOpenMenuDocId(null);
                onOpenDelete(doc);
              }}
              className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger-text hover:bg-danger-soft cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              Xóa tài liệu
            </button>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="min-w-0 flex-1 space-y-3">
      {/* Contextual Status Filter Strip */}
      {statusFilter !== 'all' && (
        <div
          className={[
            'flex flex-col gap-2.5 rounded-xl border px-4 py-3 sm:flex-row sm:items-center sm:justify-between',
            statusFilter === 'pending_scan' || statusFilter === 'needs_review'
              ? 'border-warning-border bg-warning-soft text-warning-text'
              : statusFilter === 'verified'
                ? 'border-success-border bg-success-soft text-success-text'
                : 'border-danger-border bg-danger-soft text-danger-text',
          ].join(' ')}
        >
          <div className="space-y-0.5 text-xs">
            <p className="text-[13px] font-bold">
              {statusFilter === 'pending_scan' &&
                `Đang lọc ${filteredDocuments.length} tài liệu cần rà soát (điểm an toàn < 80 hoặc chưa quét)`}
              {statusFilter === 'needs_review' &&
                `Đang lọc ${filteredDocuments.length} tài liệu chờ duyệt phân loại thư mục AI`}
              {statusFilter === 'verified' &&
                `Đang lọc ${filteredDocuments.length} tài liệu đã xác minh toàn vẹn SHA-256`}
              {statusFilter === 'quarantined' &&
                `Vùng kiểm dịch: ${filteredDocuments.length} tài liệu đang bị cách ly`}
            </p>
            {statusFilter === 'pending_scan' && filteredDocuments.length > 0 && (
              <p className="opacity-90">
                Lý do:{' '}
                {Array.from(
                  new Set(
                    filteredDocuments.flatMap((d) =>
                      d.healthDeductions?.length
                        ? d.healthDeductions.map((h) => h.reason)
                        : ['Chưa hoàn tất kiểm tra định kỳ'],
                    ),
                  ),
                )
                  .slice(0, 3)
                  .join(' • ')}
              </p>
            )}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {statusFilter === 'pending_scan' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => router.push('/health-scanner')}
              >
                Mở Kiểm tra an toàn
              </Button>
            )}
            {statusFilter === 'quarantined' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => router.push('/recovery')}
              >
                Mở Khôi phục dữ liệu
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onStatusFilterChange('all')}
            >
              Hiện tất cả ({totalVaultCount})
            </Button>
          </div>
        </div>
      )}

      {/* Bulk Action Bar */}
      {validSelectedIds.length > 0 && (
        <div
          role="region"
          aria-label="Thao tác hàng loạt"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-brand-border bg-brand-soft px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-center gap-2.5">
            <span className="font-semibold text-brand-text">
              Đã chọn {validSelectedIds.length} tài liệu
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-ink-secondary hover:text-ink underline cursor-pointer"
            >
              Bỏ chọn
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Chọn thư mục đích hàng loạt"
              value={bulkFolder}
              onChange={(e) => setBulkFolder(e.target.value)}
              disabled={bulkBusy !== null}
              className="h-8 rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-ink focus:border-brand focus:outline-none"
            >
              {SMART_FOLDERS.map((folder) => (
                <option key={folder} value={folder}>
                  {folder}
                </option>
              ))}
            </select>
            <Button
              variant="secondary"
              size="sm"
              loading={bulkBusy === 'move'}
              disabled={bulkBusy !== null}
              onClick={() => void handleBulkMoveFolder()}
              leftIcon={<FolderInput className="h-3.5 w-3.5" />}
            >
              Chuyển thư mục
            </Button>
            {deletableSelectedDocs.length > 0 && (
              <Button
                variant="danger"
                size="sm"
                loading={bulkBusy === 'delete'}
                disabled={bulkBusy !== null}
                onClick={() => setBulkDeleteConfirmOpen(true)}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              >
                Xóa ({deletableSelectedDocs.length})
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Main Vault Surface Card */}
      <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
        {/* Toolbar: Search + Active Folder Chip + View Mode Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border-subtle px-4 py-3">
          <div className="flex flex-1 flex-wrap items-center gap-2 min-w-[200px]">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên tệp, tiêu đề, thư mục hoặc SHA-256..."
                aria-label="Tìm kiếm trong kho tài liệu"
                className="h-9 w-full rounded-lg border border-border-strong bg-canvas pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {selectedFolder !== 'all' && (
              <button
                type="button"
                onClick={onClearFolder}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-soft px-2.5 text-xs font-semibold text-brand-text hover:opacity-90 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate max-w-[160px]">{selectedFolder}</span>
                <X className="h-3 w-3 shrink-0" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="font-mono text-xs font-medium text-ink-muted tabular-nums">
              {loading
                ? 'Đang tải...'
                : `${filteredDocuments.length} / ${documents.length} tệp`}
            </span>

            {/* View Mode Toggle: List / Grid */}
            <div
              role="group"
              aria-label="Chế độ hiển thị"
              className="inline-flex rounded-lg bg-surface-muted p-0.5"
            >
              <button
                type="button"
                aria-pressed={viewMode === 'list'}
                onClick={() => setViewMode('list')}
                title="Chế độ danh sách"
                className={[
                  'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer',
                  viewMode === 'list'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink',
                ].join(' ')}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Danh sách</span>
              </button>
              <button
                type="button"
                aria-pressed={viewMode === 'grid'}
                onClick={() => setViewMode('grid')}
                title="Chế độ lưới"
                className={[
                  'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-colors cursor-pointer',
                  viewMode === 'grid'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink',
                ].join(' ')}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Lưới</span>
              </button>
            </div>
          </div>
        </div>

        {/* Loading State */}
        {loading ? (
          viewMode === 'list' ? (
            <TableSkeleton
              rows={6}
              cols={4}
              showToolbar={false}
              className="rounded-none border-0"
            />
          ) : (
            <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <CardSkeleton key={idx} lines={2} showFooter />
              ))}
            </div>
          )
        ) : filteredDocuments.length === 0 ? (
          /* Empty State */
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex max-w-sm flex-col items-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-ink-muted">
                <Inbox className="h-6 w-6" aria-hidden="true" />
              </div>
              <h3 className="mt-3.5 text-base font-semibold text-ink">
                {statusFilter === 'quarantined'
                  ? 'Không có tài liệu nào đang bị cách ly'
                  : statusFilter === 'pending_scan'
                    ? 'Không có tài liệu nào cần rà soát'
                    : statusFilter === 'needs_review'
                      ? 'Không có tài liệu nào chờ duyệt thư mục'
                      : selectedFolder !== 'all'
                        ? `Thư mục "${selectedFolder}" chưa có tài liệu`
                        : 'Không tìm thấy tài liệu nào trong Kho'}
              </h3>
              <p className="mt-1.5 text-sm text-ink-secondary">
                {statusFilter === 'quarantined'
                  ? 'Toàn bộ tài liệu đang nguyên vẹn và chưa có tệp nào bị đưa vào vùng kiểm dịch.'
                  : 'Kéo thả tệp vào đây, tải lên tài liệu mới hoặc thay đổi từ khóa tìm kiếm.'}
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {(searchQuery || statusFilter !== 'all' || selectedFolder !== 'all') && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      onStatusFilterChange('all');
                      onClearFolder();
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                )}
                {vaultScope === 'mine' && (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={onOpenUpload}
                    leftIcon={<Upload className="h-4 w-4" />}
                  >
                    Tải tài liệu lên
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : viewMode === 'list' ? (
          /* LIST VIEW — table-fixed đảm bảo 100% các cột hiển thị trọn vẹn ở 1280×800 với 0 cuộn ngang */
          <div className="overflow-x-auto lg:overflow-visible">
            <table className="w-full table-fixed border-collapse text-sm">
              <thead>
                <tr className="border-b border-border-subtle bg-surface-hover">
                  <th className="w-10 px-2.5 py-2.5 text-center">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả tài liệu có thể thao tác"
                      disabled={selectableDocs.length === 0}
                      checked={allSelectableChecked}
                      onChange={toggleSelectAll}
                      className="h-4 w-4 cursor-pointer disabled:opacity-40"
                    />
                  </th>
                  <th className="px-2.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                    Tài liệu
                  </th>
                  <th className="w-[138px] px-2.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-ink-secondary whitespace-nowrap">
                    Trạng thái
                  </th>
                  <th className="hidden 2xl:table-cell w-[108px] px-2.5 py-2.5 text-left text-xs font-semibold uppercase tracking-wider text-ink-secondary whitespace-nowrap">
                    Cập nhật
                  </th>
                  <th className="w-[152px] px-2.5 py-2.5 text-right text-xs font-semibold uppercase tracking-wider text-ink-secondary whitespace-nowrap">
                    Thao tác
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {filteredDocuments.map((doc, rowIndex) => {
                  const folderName = getFolderName(doc);
                  const folderTheme = getFolderTheme(folderName);
                  const vaultStatus = getVaultStatus(doc);
                  const statusMeta = VAULT_STATUS_META[vaultStatus];
                  const needsReview = isNeedsClassificationReview(doc);
                  const aiConfidence = getAiConfidencePercent(doc);
                  const rowCanEdit = canEditDoc(doc);
                  const rowCanManage = canManageDoc(doc, isAdmin);
                  const selectable = rowCanEdit || rowCanManage;
                  const isChecked = validSelectedIds.includes(doc._id);
                  const isMenuOpen = openMenuDocId === doc._id;
                  const openUpward =
                    filteredDocuments.length > 2 &&
                    rowIndex >= filteredDocuments.length - 2;

                  return (
                    <tr
                      key={doc._id}
                      className={[
                        'transition-colors',
                        isChecked
                          ? 'bg-brand-soft/45'
                          : 'hover:bg-surface-subtle',
                      ].join(' ')}
                    >
                      <td className="w-10 px-2.5 py-2.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${doc.title}`}
                          disabled={!selectable}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(doc._id)}
                          className="h-4 w-4 cursor-pointer disabled:opacity-30"
                        />
                      </td>

                      <td className="px-2.5 py-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenPreview(doc, 'preview')}
                          title={`${doc.title} — Bấm để xem nội dung tệp`}
                          className="group flex w-full min-w-0 items-center gap-2.5 text-left cursor-pointer"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-border bg-brand-soft text-brand-text group-hover:brightness-95 transition-all">
                            {doc.isConfidential ? (
                              <FileLock2 className="h-4 w-4" aria-hidden="true" />
                            ) : isCsvDocument(doc) ? (
                              <Table2 className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <FileText className="h-4 w-4" aria-hidden="true" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="truncate text-[13.5px] font-semibold text-ink group-hover:text-brand-text group-hover:underline underline-offset-4">
                                {doc.title}
                              </span>
                              {renderPrivacyBadge(doc)}
                            </div>

                            <div className="flex items-center gap-1.5 min-w-0 overflow-hidden text-[11.5px] text-ink-muted">
                              <span
                                className={`inline-flex shrink-0 items-center gap-1 rounded border px-1.5 py-0.2 font-medium ${folderTheme.badgeBg} ${folderTheme.badgeText}`}
                              >
                                <FolderOpen className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate max-w-[116px]">
                                  {folderName}
                                </span>
                              </span>
                              {needsReview && (
                                <span
                                  title="Độ tin cậy phân loại tự động thấp — cần bạn xác nhận thư mục"
                                  className="inline-flex shrink-0 items-center gap-0.5 rounded border border-warning-border bg-warning-soft px-1.5 py-0.2 text-[10.5px] font-semibold text-warning-text"
                                >
                                  <Sparkles className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                  Duyệt
                                  {aiConfidence !== null ? ` ${aiConfidence}%` : ''}
                                </span>
                              )}
                              <span
                                title={`Cập nhật: ${formatDateTime(doc.updatedAt)}`}
                                className="truncate font-mono"
                              >
                                {getFileExtension(doc)} · {formatBytes(doc.fileSize)} · v{doc.currentVersion}
                                <span className="2xl:hidden">
                                  {' '}· {formatCompactDate(doc.updatedAt)}
                                </span>
                              </span>
                            </div>
                          </div>
                        </button>
                      </td>

                      <td className="w-[138px] px-2.5 py-2.5 whitespace-nowrap">
                        <div className="flex flex-col items-start gap-0.5">
                          <Badge
                            status={statusMeta.badgeStatus}
                            showDot
                            pulse={vaultStatus === 'quarantined'}
                          >
                            {statusMeta.label}
                          </Badge>
                          <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                            {doc.healthScore}/100
                          </span>
                        </div>
                      </td>

                      <td className="hidden 2xl:table-cell w-[108px] px-2.5 py-2.5 whitespace-nowrap">
                        <span
                          title={formatDateTime(doc.updatedAt)}
                          className="font-mono text-xs text-ink-secondary tabular-nums"
                        >
                          {formatCompactDate(doc.updatedAt)}
                        </span>
                      </td>

                      <td className="w-[152px] px-2.5 py-2.5 text-right whitespace-nowrap">
                        <div className="relative inline-flex items-center justify-end gap-1">
                          <Button
                            variant="primary"
                            size="sm"
                            className="!h-7 !px-2 !text-xs"
                            onClick={() => onOpenPreview(doc, 'preview')}
                            title="Xem trực tiếp nội dung tệp"
                            leftIcon={<FileSearch className="h-3.5 w-3.5" />}
                          >
                            Xem
                          </Button>
                          {rowCanManage ? (
                            <button
                              type="button"
                              onClick={() => onOpenShare(doc)}
                              title="Chia sẻ tài liệu"
                              aria-label={`Chia sẻ ${doc.title}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-strong bg-surface text-brand-text hover:bg-brand-soft transition-colors cursor-pointer"
                            >
                              <Share2 className="h-3.5 w-3.5" />
                            </button>
                          ) : rowCanEdit ? (
                            <button
                              type="button"
                              onClick={() => onOpenEdit(doc)}
                              title="Sửa thông tin & nội dung tệp"
                              aria-label={`Sửa ${doc.title}`}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setOpenMenuDocId(isMenuOpen ? null : doc._id);
                              }}
                              aria-label={`Thêm thao tác cho ${doc.title}`}
                              aria-expanded={isMenuOpen}
                              className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                            {isMenuOpen && renderOverflowMenu(doc, openUpward)}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* GRID VIEW */
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {filteredDocuments.map((doc) => {
              const folderName = getFolderName(doc);
              const folderTheme = getFolderTheme(folderName);
              const vaultStatus = getVaultStatus(doc);
              const statusMeta = VAULT_STATUS_META[vaultStatus];
              const needsReview = isNeedsClassificationReview(doc);
              const rowCanEdit = canEditDoc(doc);
              const rowCanManage = canManageDoc(doc, isAdmin);
              const selectable = rowCanEdit || rowCanManage;
              const isChecked = validSelectedIds.includes(doc._id);
              const isMenuOpen = openMenuDocId === doc._id;

              return (
                <article
                  key={doc._id}
                  className={[
                    'flex flex-col justify-between rounded-xl border p-4 transition-colors',
                    isChecked
                      ? 'border-brand bg-brand-soft/40'
                      : 'border-border-subtle bg-surface-subtle hover:border-border-strong',
                  ].join(' ')}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${doc.title}`}
                          disabled={!selectable}
                          checked={isChecked}
                          onChange={() => toggleSelectOne(doc._id)}
                          className="h-4 w-4 shrink-0 cursor-pointer disabled:opacity-30"
                        />
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-brand-border bg-brand-soft text-brand-text">
                          {doc.isConfidential ? (
                            <FileLock2 className="h-4 w-4" aria-hidden="true" />
                          ) : isCsvDocument(doc) ? (
                            <Table2 className="h-4 w-4" aria-hidden="true" />
                          ) : (
                            <FileText className="h-4 w-4" aria-hidden="true" />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenPreview(doc, 'preview')}
                          className="min-w-0 text-left cursor-pointer"
                        >
                          <p className="truncate text-sm font-semibold text-ink hover:text-brand-text hover:underline">
                            {doc.title}
                          </p>
                          <p className="font-mono text-[11px] text-ink-muted">
                            {getFileExtension(doc)} · {formatBytes(doc.fileSize)} · v{doc.currentVersion}
                          </p>
                        </button>
                      </div>

                      <div className="relative shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuDocId(isMenuOpen ? null : doc._id);
                          }}
                          aria-label={`Thêm thao tác cho ${doc.title}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                        {isMenuOpen && renderOverflowMenu(doc, false)}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderPrivacyBadge(doc)}
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium ${folderTheme.badgeBg} ${folderTheme.badgeText}`}
                      >
                        <FolderOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                        {folderName}
                      </span>
                      {needsReview && (
                        <span className="inline-flex items-center gap-0.5 rounded border border-warning-border bg-warning-soft px-1.5 py-0.5 text-[10.5px] font-semibold text-warning-text">
                          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                          Chờ duyệt
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-border-subtle pt-3">
                    <Badge
                      status={statusMeta.badgeStatus}
                      showDot
                      pulse={vaultStatus === 'quarantined'}
                    >
                      {statusMeta.label}
                    </Badge>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="primary"
                        size="sm"
                        className="!h-7 !px-2.5 !text-xs"
                        onClick={() => onOpenPreview(doc, 'preview')}
                      >
                        Xem
                      </Button>
                      {rowCanEdit && (
                        <button
                          type="button"
                          onClick={() => onOpenEdit(doc)}
                          aria-label={`Sửa ${doc.title}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {rowCanManage && (
                        <button
                          type="button"
                          onClick={() => onOpenShare(doc)}
                          aria-label={`Chia sẻ ${doc.title}`}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-border-strong bg-surface text-brand-text hover:bg-brand-soft cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Bulk Delete Confirmation Modal */}
      <Modal
        isOpen={bulkDeleteConfirmOpen}
        onClose={() => {
          if (bulkBusy !== 'delete') setBulkDeleteConfirmOpen(false);
        }}
        closeOnBackdropClick={bulkBusy !== 'delete'}
        title={`Xác nhận xóa ${deletableSelectedDocs.length} tài liệu`}
        description="Các tài liệu được chọn sẽ bị gỡ khỏi kho hoạt động và ghi nhận vào Nhật ký hoạt động."
        size="sm"
        footer={
          <>
            <Button
              variant="secondary"
              disabled={bulkBusy === 'delete'}
              onClick={() => setBulkDeleteConfirmOpen(false)}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={bulkBusy === 'delete'}
              onClick={() => void handleBulkDeleteConfirm()}
              leftIcon={<Trash2 className="h-4 w-4" />}
            >
              Xác nhận xóa
            </Button>
          </>
        }
      >
        <div className="space-y-2 text-xs text-ink-secondary">
          <p>
            Bạn có chắc chắn muốn xóa{' '}
            <strong className="text-ink">{deletableSelectedDocs.length} tài liệu</strong>{' '}
            sau khỏi kho hoạt động không?
          </p>
          <ul className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border-subtle bg-surface-subtle p-2.5">
            {deletableSelectedDocs.map((d) => (
              <li key={d._id} className="truncate font-medium text-ink">
                • {d.title}
              </li>
            ))}
          </ul>
        </div>
      </Modal>
    </div>
  );
}
