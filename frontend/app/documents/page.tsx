'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ShieldCheck, UploadCloud } from 'lucide-react';
import { CitationPreviewRoute } from '@/components/documents/CitationPreviewRoute';
import { DocumentDeleteModal } from '@/components/documents/DocumentDeleteModal';
import {
  DocumentEditModal,
  type DocumentEditResult,
} from '@/components/documents/DocumentEditModal';
import { DocumentListSection } from '@/components/documents/DocumentListSection';
import { DocumentPreviewModal } from '@/components/documents/DocumentPreviewModal';
import { DocumentUploadModal } from '@/components/documents/DocumentUploadModal';
import { DocumentVaultHeader } from '@/components/documents/DocumentVaultHeader';
import { ShareDocumentModal } from '@/components/documents/ShareDocumentModal';
import { SmartFolderRail } from '@/components/documents/SmartFolderRail';
import { TamperAlertBar } from '@/components/documents/TamperAlertBar';
import {
  buildFolderSummary,
  canEditDoc,
  computeVaultStats,
  downloadDocumentFile,
  getFolderName,
  organizeAllDocuments,
  quarantineDocumentById,
  recoverDocumentById,
  resealDocumentById,
  shortenHash,
  type SourceVersion,
  type TamperAlertState,
  type VaultScope,
  type VaultStatusFilter,
} from '@/components/documents/document-helpers';
import { ROUTES } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import { normalizeApiError } from '@/lib/api';
import { DOCUGUARD_SYNC_EVENT, emitDataSync, getAuthUser } from '@/lib/auth';
import type { Document, UserRole } from '@/types';

export default function DocumentsPage() {
  const router = useRouter();
  const toast = useToast();
  const { user: authUser } = useAuth();

  const effectiveUser = authUser ?? getAuthUser();
  const userRole: UserRole = effectiveUser?.role ?? 'viewer';
  const userId = effectiveUser?._id;
  const isAdmin = userRole === 'admin';

  const [vaultScope, setVaultScope] = useState<VaultScope>('mine');
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<VaultStatusFilter>('all');
  const [activeTamperAlert, setActiveTamperAlert] = useState<TamperAlertState | null>(null);
  const [alertActionLoading, setAlertActionLoading] = useState<'recover' | 'reseal' | null>(null);
  const [organizingAll, setOrganizingAll] = useState(false);
  const [banner, setBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [uploadState, setUploadState] = useState<{
    open: boolean;
    initialFile: File | null;
  }>({ open: false, initialFile: null });
  const [previewState, setPreviewState] = useState<{
    doc: Document | null;
    tab: 'preview' | 'details';
    source?: SourceVersion;
  }>({ doc: null, tab: 'preview' });
  const [editDoc, setEditDoc] = useState<Document | null>(null);
  const [shareDoc, setShareDoc] = useState<Document | null>(null);
  const [deleteTargetDoc, setDeleteTargetDoc] = useState<Document | null>(null);
  const [pageDragOver, setPageDragOver] = useState(false);

  const dragCounterRef = useRef(0);

  const {
    data: fetchedDocuments,
    loading,
    isMock,
    refetch,
  } = useApi<Document[]>('/documents', {
    params: { scope: vaultScope },
  });

  useEffect(() => {
    const handleSync = () => void refetch();
    window.addEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
  }, [refetch]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const paramScope = new URLSearchParams(window.location.search).get('scope');
      if (paramScope === 'shared' || paramScope === 'mine') {
        setVaultScope(paramScope);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const documents = useMemo(() => fetchedDocuments ?? [], [fetchedDocuments]);
  const folderSummary = useMemo(() => buildFolderSummary(documents), [documents]);
  const vaultStats = useMemo(() => computeVaultStats(documents), [documents]);
  const folderFilteredDocuments = useMemo(
    () =>
      selectedFolder === 'all'
        ? documents
        : documents.filter((doc) => getFolderName(doc) === selectedFolder),
    [documents, selectedFolder],
  );

  const openPreview = useCallback(
    (doc: Document, tab: 'preview' | 'details' = 'preview', source?: SourceVersion) => {
      setPreviewState({ doc, tab, source });
    },
    [],
  );

  const handleCitationOpen = useCallback(
    (doc: Document, source?: SourceVersion) => openPreview(doc, 'preview', source),
    [openPreview],
  );

  const handleCitationError = useCallback((message: string) => {
    setBanner({ type: 'error', text: message });
  }, []);

  const closePreview = useCallback(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('preview')) {
      url.searchParams.delete('preview');
      url.searchParams.delete('version');
      url.searchParams.delete('hash');
      window.history.replaceState(null, '', url);
    }
    setPreviewState({ doc: null, tab: 'preview' });
  }, []);

  const handleOrganizeAll = async () => {
    if (organizingAll) return;
    setOrganizingAll(true);
    try {
      const { total, folderCount } = await organizeAllDocuments(documents.length);
      await refetch();
      const msg = `Đã tự động phân loại và sắp xếp ${total} tài liệu vào ${folderCount} thư mục gọn gàng.`;
      toast.success('Hoàn tất tự động sắp xếp', msg);
      setBanner({ type: 'success', text: msg });
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Không thể sắp xếp tài liệu', msg);
      setBanner({ type: 'error', text: msg });
    } finally {
      setOrganizingAll(false);
    }
  };

  const handleDownload = async (doc: Document) => {
    try {
      await downloadDocumentFile(doc);
      toast.success('Đã tải xuống tài liệu', doc.originalFileName);
    } catch (err) {
      toast.error('Tải xuống thất bại', err instanceof Error ? err.message : 'Tệp vật lý không tồn tại.');
    }
  };

  const handleCopyHash = async (doc: Document) => {
    try {
      await navigator.clipboard.writeText(doc.fileHash);
      toast.success('Đã sao chép mã SHA-256', doc.originalFileName);
    } catch {
      toast.warning('Không thể truy cập clipboard tự động', `Mã SHA-256: ${shortenHash(doc.fileHash)}`);
    }
  };

  const handleQuickRecover = async (documentId: string, title: string) => {
    setAlertActionLoading('recover');
    try {
      const recoveryCode = await recoverDocumentById(documentId, title);
      setActiveTamperAlert((prev) => (prev?.documentId === documentId ? null : prev));
      await refetch();
      toast.success('Khôi phục bản gốc thành công', `"${title}" đã trở về nguyên vẹn SHA-256 (${recoveryCode}).`);
      setBanner({ type: 'success', text: `Đã khôi phục bản gốc sạch cho "${title}" — Sự cố liên quan đã tự động đóng.` });
    } catch (err) {
      toast.error('Khôi phục thất bại', normalizeApiError(err));
    } finally {
      setAlertActionLoading(null);
    }
  };

  const handleQuickReseal = async (documentId: string, title: string) => {
    setAlertActionLoading('reseal');
    try {
      const version = await resealDocumentById(documentId, title);
      setActiveTamperAlert((prev) => (prev?.documentId === documentId ? null : prev));
      await refetch();
      toast.success(`Đã niêm phong bản gốc v${version ?? ''}`, `Đã chấp nhận nội dung mới của "${title}" và tự động đóng sự cố.`);
      setBanner({ type: 'success', text: `Đã chấp nhận thay đổi & niêm phong SHA-256 v${version ?? ''} cho "${title}".` });
    } catch (err) {
      toast.error('Niêm phong thất bại', normalizeApiError(err));
    } finally {
      setAlertActionLoading(null);
    }
  };

  const handleQuarantine = async (doc: Document) => {
    try {
      await quarantineDocumentById(doc._id);
      await refetch();
      toast.warning('Đã cách ly tài liệu', `"${doc.title}" đã được chuyển vào vùng kiểm dịch.`);
      setBanner({ type: 'warning', text: `Đã cách ly tài liệu "${doc.title}" vào vùng kiểm dịch.` });
    } catch (err) {
      toast.error('Không thể cách ly', normalizeApiError(err));
    }
  };

  const handleEditSaved = (result: DocumentEditResult) => {
    void refetch();
    if (previewState.doc?._id === result.documentId) closePreview();
    if (result.alertTriggered) {
      setActiveTamperAlert({
        documentId: result.documentId,
        title: result.title,
        incidentId: result.incidentId,
        incidentCode: result.incidentCode ?? 'INC-NEW',
        recoveryCode: result.recoveryCode,
      });
    } else {
      setBanner({
        type: 'success',
        text: `Đã cập nhật tài liệu "${result.title}" thành công.`,
      });
    }
  };

  const handlePageDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setPageDragOver(true);
  };

  const handlePageDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes('Files')) e.preventDefault();
  };

  const handlePageDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) setPageDragOver(false);
  };

  const handlePageDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setPageDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) setUploadState({ open: true, initialFile: file });
  };

  return (
    <div
      onDragEnter={handlePageDragEnter}
      onDragOver={handlePageDragOver}
      onDragLeave={handlePageDragLeave}
      onDrop={handlePageDrop}
      className="relative mx-auto max-w-7xl space-y-4 p-4 sm:p-5"
    >
      <Suspense fallback={null}>
        <CitationPreviewRoute
          documents={isMock ? null : fetchedDocuments}
          loading={loading}
          userId={userId}
          onOpen={handleCitationOpen}
          onError={handleCitationError}
        />
      </Suspense>

      {pageDragOver && (
        <div
          aria-live="polite"
          className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-canvas/85 p-6 backdrop-blur-xs"
        >
          <div className="flex max-w-md flex-col items-center rounded-2xl border-2 border-dashed border-brand bg-surface px-10 py-10 text-center shadow-2xl">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-brand-border bg-brand-soft text-brand-text">
              <UploadCloud className="h-7 w-7" aria-hidden="true" />
            </div>
            <p className="mt-4 text-base font-bold text-ink">
              Thả tệp vào đây để tải lên Kho tài liệu
            </p>
            <p className="mt-1 text-xs text-ink-secondary">
              Hệ thống sẽ tự động tính dấu vân tay SHA-256 và phân loại vào thư mục thông minh.
            </p>
          </div>
        </div>
      )}

      <DocumentVaultHeader
        userRole={userRole}
        isAdmin={isAdmin}
        vaultScope={vaultScope}
        organizingAll={organizingAll}
        stats={vaultStats}
        loading={loading}
        statusFilter={statusFilter}
        hasFolderFilter={selectedFolder !== 'all'}
        onScopeChange={(nextScope) => {
          setVaultScope(nextScope);
          setSelectedFolder('all');
          setStatusFilter('all');
        }}
        onSelectFilter={(next) => {
          setStatusFilter(next);
          if (next === 'all') setSelectedFolder('all');
        }}
        onOrganizeAll={() => void handleOrganizeAll()}
        onOpenUpload={() => setUploadState({ open: true, initialFile: null })}
      />

      {activeTamperAlert && (
        <TamperAlertBar
          alert={activeTamperAlert}
          actionLoading={alertActionLoading}
          onViewIncident={() =>
            router.push(
              activeTamperAlert.incidentId
                ? `${ROUTES.INCIDENTS}?incidentId=${activeTamperAlert.incidentId}`
                : ROUTES.INCIDENTS,
            )
          }
          onRecover={() =>
            void handleQuickRecover(activeTamperAlert.documentId, activeTamperAlert.title)
          }
          onReseal={() =>
            void handleQuickReseal(activeTamperAlert.documentId, activeTamperAlert.title)
          }
          onDismiss={() => setActiveTamperAlert(null)}
        />
      )}

      {banner && (
        <div
          role="status"
          className={[
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs font-medium',
            banner.type === 'success'
              ? 'border-success-border bg-success-soft text-success-text'
              : banner.type === 'warning'
                ? 'border-warning-border bg-warning-soft text-warning-text'
                : 'border-danger-border bg-danger-soft text-danger-text',
          ].join(' ')}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-semibold opacity-80 hover:opacity-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <SmartFolderRail
          folders={folderSummary}
          totalCount={documents.length}
          selectedFolder={selectedFolder}
          onSelectFolder={setSelectedFolder}
        />

        <DocumentListSection
          documents={folderFilteredDocuments}
          totalVaultCount={documents.length}
          loading={loading}
          vaultScope={vaultScope}
          selectedFolder={selectedFolder}
          statusFilter={statusFilter}
          isAdmin={isAdmin}
          userId={userId}
          onClearFolder={() => setSelectedFolder('all')}
          onStatusFilterChange={setStatusFilter}
          onOpenPreview={(doc, tab) => openPreview(doc, tab ?? 'preview')}
          onOpenEdit={(doc) => {
            if (!canEditDoc(doc)) {
              toast.warning('Chỉ xem', 'Bạn chỉ có quyền xem tài liệu được chia sẻ này.');
              return;
            }
            setEditDoc(doc);
          }}
          onOpenShare={(doc) => setShareDoc(doc)}
          onOpenDelete={(doc) => setDeleteTargetDoc(doc)}
          onOpenUpload={() => setUploadState({ open: true, initialFile: null })}
          onDownload={(doc) => void handleDownload(doc)}
          onCopyHash={(doc) => void handleCopyHash(doc)}
          onQuickRecover={(doc) => void handleQuickRecover(doc._id, doc.title)}
          onQuickReseal={(doc) => void handleQuickReseal(doc._id, doc.title)}
          onQuarantine={(doc) => void handleQuarantine(doc)}
          onBulkMutated={async () => {
            await refetch();
          }}
        />
      </div>

      <DocumentUploadModal
        isOpen={uploadState.open}
        initialFile={uploadState.initialFile}
        onClose={() => setUploadState({ open: false, initialFile: null })}
        onUploaded={(doc) => {
          setVaultScope('mine');
          void refetch();
          setBanner({
            type: 'success',
            text: `Đã tải lên "${doc.originalFileName}" vào mục Tài liệu của tôi (Riêng tư) và tự động phân loại thư mục.`,
          });
        }}
      />

      <DocumentPreviewModal
        document={previewState.doc}
        initialTab={previewState.tab}
        sourceVersion={previewState.source}
        isAdmin={isAdmin}
        userId={userId}
        onClose={closePreview}
        onDocumentUpdated={(updatedDoc) => {
          setPreviewState((prev) =>
            prev.doc?._id === updatedDoc._id ? { ...prev, doc: updatedDoc } : prev,
          );
          void refetch();
        }}
        onEdit={(doc) => setEditDoc(doc)}
        onShare={(doc) => setShareDoc(doc)}
        onDelete={(doc) => setDeleteTargetDoc(doc)}
        onQuarantine={(doc) => void handleQuarantine(doc)}
        onDownload={(doc) => void handleDownload(doc)}
      />

      <DocumentEditModal
        document={editDoc}
        isAdmin={isAdmin}
        onClose={() => setEditDoc(null)}
        onSaved={handleEditSaved}
      />

      <ShareDocumentModal
        document={shareDoc}
        onClose={() => setShareDoc(null)}
        onUpdated={() => {
          void refetch();
          emitDataSync('document-shared');
        }}
      />

      <DocumentDeleteModal
        document={deleteTargetDoc}
        isAdmin={isAdmin}
        onClose={() => setDeleteTargetDoc(null)}
        onDeleted={(deletedDoc) => {
          if (previewState.doc?._id === deletedDoc._id) closePreview();
          setBanner({
            type: 'warning',
            text: `Đã xóa tài liệu "${deletedDoc.title}" khỏi Kho tài liệu.`,
          });
          void refetch();
        }}
      />
    </div>
  );
}
