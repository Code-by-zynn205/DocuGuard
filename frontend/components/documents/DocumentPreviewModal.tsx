'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileSearch,
  FileText,
  FolderOpen,
  Loader2,
  MessagesSquare,
  Pencil,
  Share2,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { CsvTableEditor } from '@/components/documents/CsvTableEditor';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DOCUMENT_CATEGORY_LABELS } from '@/constants';
import { useToast } from '@/hooks/useToast';
import {
  apiClient,
  getApiBaseUrl,
  getAuthToken,
  normalizeApiError,
} from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import {
  chatDocumentHref,
  citationMatchesDocument,
} from '@/lib/chat-documents';
import type { Document } from '@/types';
import {
  canAskAI,
  canEditDoc,
  canManageDoc,
  detectPreviewKind,
  formatBytes,
  formatDateTime,
  getAiConfidencePercent,
  getClassificationSourceLabel,
  getFileExtension,
  getFolderChoices,
  getFolderName,
  getVaultStatus,
  isCsvDocument,
  isNeedsClassificationReview,
  VAULT_STATUS_META,
  type PreviewKind,
  type SourceVersion,
} from './document-helpers';

export interface DocumentPreviewModalProps {
  document: Document | null;
  initialTab?: 'preview' | 'details';
  sourceVersion?: SourceVersion;
  isAdmin: boolean;
  userId?: string;
  onClose: () => void;
  onDocumentUpdated: (updatedDoc: Document) => void;
  onEdit: (doc: Document) => void;
  onShare: (doc: Document) => void;
  onDelete: (doc: Document) => void;
  onQuarantine: (doc: Document) => void;
  onDownload: (doc: Document) => void;
}

export function DocumentPreviewModal({
  document: doc,
  initialTab = 'preview',
  sourceVersion,
  isAdmin,
  userId,
  onClose,
  onDocumentUpdated,
  onEdit,
  onShare,
  onDelete,
  onQuarantine,
  onDownload,
}: DocumentPreviewModalProps) {
  const router = useRouter();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<'preview' | 'details'>('preview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kind, setKind] = useState<PreviewKind>('unsupported');
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [copiedText, setCopiedText] = useState(false);
  const [copiedHash, setCopiedHash] = useState(false);
  const [overrideFolderPath, setOverrideFolderPath] = useState('Tài liệu chung');
  const [savingFolder, setSavingFolder] = useState(false);
  const [aiActionLoading, setAiActionLoading] = useState<
    'classify' | 'invoice' | null
  >(null);

  // Giải phóng Blob URL khi đổi tài liệu hoặc đóng modal
  useEffect(() => {
    return () => {
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [blobUrl]);

  useEffect(() => {
    if (!doc) return;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      setActiveTab(initialTab);
      setOverrideFolderPath(getFolderName(doc));
      setCopiedText(false);
      setCopiedHash(false);
      setError(null);
      setText('');
      setBlobUrl(null);

      const detected = detectPreviewKind(doc);
      setKind(detected);

      if (detected === 'unsupported') {
        setLoading(false);
        return;
      }

      setLoading(true);
      const apiBase = getApiBaseUrl();
      const token = getAuthToken();

      fetch(`${apiBase}/api/documents/${doc._id}/content`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) {
            if (res.status === 404) {
              throw new Error(
                sourceVersion
                  ? 'Không tìm thấy tệp hiện tại của nguồn trích dẫn.'
                  : 'Tệp vật lý chưa được lưu trên đĩa (tài liệu metadata). Hãy tải lên tệp mới để xem nội dung trực tiếp.',
              );
            }
            throw new Error(`Không thể tải nội dung tệp (HTTP ${res.status}).`);
          }

          if (detected === 'text') {
            const rawText = await res.text();
            if (controller.signal.aborted) return;
            let displayText = rawText;
            if (getFileExtension(doc).toLowerCase() === 'json') {
              try {
                displayText = JSON.stringify(JSON.parse(rawText), null, 2);
              } catch {
                // Giữ nguyên văn bản gốc nếu JSON không hợp lệ
              }
            }
            setText(
              displayText.length > 200_000
                ? `${displayText.slice(0, 200_000)}\n\n... [Đã rút gọn nội dung vượt quá 200KB — vui lòng tải xuống để xem đầy đủ]`
                : displayText,
            );
          } else {
            const blob = await res.blob();
            if (controller.signal.aborted) return;
            const typedBlob =
              detected === 'pdf' && blob.type !== 'application/pdf'
                ? new Blob([blob], { type: 'application/pdf' })
                : blob;
            setBlobUrl(URL.createObjectURL(typedBlob));
          }
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(
            err instanceof Error ? err.message : 'Không thể đọc nội dung tệp.',
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setLoading(false);
          }
        });
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [doc, initialTab, sourceVersion]);

  const handleUpdateFolder = async (targetDoc: Document) => {
    const targetFolder = overrideFolderPath.trim();
    if (!targetFolder || savingFolder || !canEditDoc(targetDoc)) return;
    setSavingFolder(true);
    try {
      const currentFolder = getFolderName(targetDoc);
      const approveReview = Boolean(
        isNeedsClassificationReview(targetDoc) &&
          targetFolder === currentFolder,
      );
      const res = await apiClient.patch<Document>(
        `/documents/${targetDoc._id}/folder`,
        { folderPath: targetFolder, approveReview },
        { mockFallback: false },
      );
      const updatedDoc = res.data;
      setOverrideFolderPath(getFolderName(updatedDoc));
      onDocumentUpdated(updatedDoc);
      emitDataSync('folder-updated');
      toast.success(
        approveReview
          ? 'Đã duyệt phân loại thư mục'
          : 'Đã cập nhật thư mục tài liệu',
        `"${targetDoc.title}" → ${getFolderName(updatedDoc)}`,
      );
    } catch (err) {
      toast.error('Không thể cập nhật thư mục', normalizeApiError(err));
    } finally {
      setSavingFolder(false);
    }
  };

  const handleRunPdfIntelligence = async (
    targetDoc: Document,
    mode: 'classify' | 'invoice',
  ) => {
    setAiActionLoading(mode);
    try {
      const endpoint =
        mode === 'classify'
          ? '/documents/pdf-classify'
          : '/documents/invoice-audit';
      const res = await apiClient.post<Record<string, unknown>>(
        endpoint,
        { documentId: targetDoc._id },
        { timeoutMs: 30_000 },
      );
      const data = res.data;
      emitDataSync('document-ai-intelligence');

      if (mode === 'classify') {
        const msg = `Chuẩn hóa thành "${String(data?.standardizedFileName ?? targetDoc.originalFileName)}" (${String(data?.docType ?? 'PDF')})${data?.needsReview ? ' — Đã lập sự cố cần rà soát' : ''}.`;
        toast.success('Đã phân loại & chuẩn hóa tên PDF AI', msg);
      } else {
        const amount = Number(data?.totalAmount ?? 0).toLocaleString('vi-VN');
        const msg = data?.isSuspicious
          ? `Cảnh báo hóa đơn rủi ro từ ${String(data?.supplierName ?? 'NCC')} (${amount} VNĐ): ${String(data?.suspicionReason ?? '')}`
          : `Đã nhập sổ hóa đơn ${String(data?.supplierName ?? 'NCC')} — ${amount} VNĐ vào Nhật ký hoạt động.`;
        if (data?.isSuspicious) {
          toast.warning('Phát hiện hóa đơn rủi ro', msg);
        } else {
          toast.success('Kiểm toán hóa đơn thành công', msg);
        }
      }
      onDocumentUpdated(targetDoc);
    } catch (err) {
      toast.error('Không thể chạy AI PDF', normalizeApiError(err));
    } finally {
      setAiActionLoading(null);
    }
  };

  const currentFolder = doc ? getFolderName(doc) : 'Tài liệu chung';
  const aiConfidence = getAiConfidencePercent(doc);
  const needsReview = isNeedsClassificationReview(doc);
  const sourceLabel = getClassificationSourceLabel(doc);
  const folderChoices = getFolderChoices(currentFolder);
  const editable = canEditDoc(doc);
  const manageable = canManageDoc(doc, isAdmin);

  return (
    <Modal
      isOpen={Boolean(doc)}
      onClose={onClose}
      title={doc?.title ?? 'Xem nội dung tệp'}
      description={
        doc
          ? `${doc.originalFileName} • ${getFileExtension(doc)} (${formatBytes(doc.fileSize)}) • v${doc.currentVersion}`
          : undefined
      }
      size={isCsvDocument(doc) ? '2xl' : 'xl'}
      footer={
        doc && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {canAskAI(doc, userId) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => router.push(chatDocumentHref(doc._id))}
                leftIcon={<MessagesSquare className="h-3.5 w-3.5" />}
              >
                Hỏi AI theo tài liệu
              </Button>
            )}
            {activeTab === 'preview' && kind === 'text' && text && (
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(text);
                    setCopiedText(true);
                    toast.success('Đã sao chép nội dung tệp', doc.originalFileName);
                    setTimeout(() => setCopiedText(false), 1800);
                  } catch {
                    toast.warning('Không thể sao chép vào clipboard', '');
                  }
                }}
                leftIcon={
                  copiedText ? (
                    <Check className="h-3.5 w-3.5 text-success-text" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )
                }
              >
                {copiedText ? 'Đã sao chép' : 'Sao chép'}
              </Button>
            )}
            {Boolean(doc.metadata?.driveWebViewLink) && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  window.open(
                    String(doc.metadata?.driveWebViewLink),
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              >
                Google Drive
              </Button>
            )}
            {blobUrl && activeTab === 'preview' && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  window.open(blobUrl, '_blank', 'noopener,noreferrer')
                }
                leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
              >
                Tab mới
              </Button>
            )}
            {editable && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onEdit(doc);
                }}
                leftIcon={<Pencil className="h-3.5 w-3.5" />}
              >
                Sửa
              </Button>
            )}
            {manageable && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  onClose();
                  onShare(doc);
                }}
                leftIcon={<Share2 className="h-3.5 w-3.5" />}
              >
                Chia sẻ
              </Button>
            )}
            {manageable && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => onDelete(doc)}
                leftIcon={<Trash2 className="h-3.5 w-3.5" />}
              >
                Xóa
              </Button>
            )}
            <Button
              variant="primary"
              size="sm"
              onClick={() => onDownload(doc)}
              leftIcon={<Download className="h-3.5 w-3.5" />}
            >
              Tải xuống
            </Button>
            <Button variant="ghost" size="sm" onClick={onClose}>
              Đóng
            </Button>
          </div>
        )
      }
    >
      {doc && (
        <div className="space-y-4">
          {/* Mode Switcher: Xem nội dung | Chi tiết & Phân loại AI */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle pb-3">
            <div className="inline-flex rounded-xl bg-surface-muted p-1">
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={[
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  activeTab === 'preview'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink',
                ].join(' ')}
              >
                <FileSearch className="h-3.5 w-3.5 text-brand-text" aria-hidden="true" />
                Xem nội dung
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('details')}
                className={[
                  'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                  activeTab === 'details'
                    ? 'bg-surface text-ink shadow-2xs'
                    : 'text-ink-secondary hover:text-ink',
                ].join(' ')}
              >
                <Eye className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                Chi tiết &amp; Phân loại AI
                {needsReview && (
                  <span className="h-2 w-2 rounded-full bg-warning-dot" />
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                status={VAULT_STATUS_META[getVaultStatus(doc)].badgeStatus}
                showDot
              >
                {VAULT_STATUS_META[getVaultStatus(doc)].label}
              </Badge>
              <Badge status={doc.integrityStatus} showDot />
              {aiConfidence !== null && (
                <span className="inline-flex items-center gap-1 rounded-full border border-brand-border bg-brand-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-brand-text">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  AI {aiConfidence}%
                </span>
              )}
            </div>
          </div>

          {/* Citation Version Drift Alert */}
          {sourceVersion && !citationMatchesDocument(sourceVersion, doc) && (
            <p
              role="status"
              className="rounded-lg border border-warning-border bg-warning-soft px-3 py-2 text-xs text-warning-text"
            >
              Trích dẫn thuộc phiên bản {sourceVersion.versionNumber}. Bạn đang xem tài liệu hiện tại (phiên bản {doc.currentVersion ?? 1}). Đoạn được trích dẫn nằm trong cuộc hội thoại.
            </p>
          )}

          {/* TAB 1: XEM NỘI DUNG */}
          {activeTab === 'preview' && (
            <div className="space-y-3">
              {/* Inline AI Low-Confidence Review Strip */}
              {needsReview && editable && (
                <div className="flex flex-col gap-2.5 rounded-xl border border-warning-border bg-warning-soft px-3.5 py-3 text-xs sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="flex items-center gap-1.5 font-semibold text-warning-text">
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Chờ duyệt thư mục phân loại AI
                      {aiConfidence !== null ? ` (độ tin cậy ${aiConfidence}%)` : ''}
                    </p>
                    <p className="text-ink-secondary">
                      {doc.organizedReason || 'Xác nhận hoặc đổi thư mục phù hợp cho tài liệu này.'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label="Chọn thư mục nhanh"
                      value={overrideFolderPath}
                      onChange={(e) => setOverrideFolderPath(e.target.value)}
                      disabled={savingFolder}
                      className="h-8 rounded-lg border border-border-strong bg-surface px-2.5 text-xs text-ink focus:border-brand focus:outline-none"
                    >
                      {folderChoices.map((folder) => (
                        <option key={folder} value={folder}>
                          {folder}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="primary"
                      size="sm"
                      loading={savingFolder}
                      onClick={() => void handleUpdateFolder(doc)}
                      leftIcon={<Check className="h-3.5 w-3.5" />}
                    >
                      Xác nhận
                    </Button>
                  </div>
                </div>
              )}

              {loading ? (
                <div className="flex h-[52vh] flex-col items-center justify-center gap-3 rounded-xl border border-border-subtle bg-surface-subtle">
                  <Loader2 className="h-6 w-6 animate-spin text-brand-text" />
                  <p className="text-xs font-medium text-ink-muted">
                    Đang tải và giải mã nội dung tệp từ Kho tài liệu...
                  </p>
                </div>
              ) : error ? (
                <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-warning-border bg-warning-soft/60 px-6 py-12 text-center">
                  <ShieldAlert className="h-8 w-8 text-warning-text" aria-hidden="true" />
                  <div className="max-w-md space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      Không thể hiển thị tệp vật lý
                    </p>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {error}
                    </p>
                  </div>
                  {doc.description && (
                    <div className="mt-2 w-full max-w-lg rounded-lg border border-border-subtle bg-surface p-3 text-left text-xs text-ink-secondary">
                      <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                        Mô tả lưu trữ
                      </p>
                      <p>{doc.description}</p>
                    </div>
                  )}
                </div>
              ) : kind === 'pdf' && blobUrl ? (
                <iframe
                  src={blobUrl}
                  title={`Xem trước ${doc.originalFileName}`}
                  className="h-[64vh] w-full rounded-xl border border-border-subtle bg-surface"
                />
              ) : kind === 'image' && blobUrl ? (
                <div className="flex max-h-[64vh] items-center justify-center overflow-auto rounded-xl border border-border-subtle bg-surface-muted p-4">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={blobUrl}
                    alt={doc.originalFileName}
                    className="max-h-[58vh] max-w-full rounded-lg object-contain shadow-md"
                  />
                </div>
              ) : kind === 'text' ? (
                isCsvDocument(doc) ? (
                  <CsvTableEditor
                    mode="view"
                    value={text}
                    fileName={doc.originalFileName}
                  />
                ) : (
                  <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface-subtle">
                    <div className="flex items-center justify-between border-b border-border-subtle bg-surface-hover px-4 py-2 font-mono text-xs text-ink-secondary">
                      <span>{doc.originalFileName}</span>
                      <span>
                        {text.split('\n').length} dòng • {text.length.toLocaleString('vi-VN')} ký tự
                      </span>
                    </div>
                    <pre className="max-h-[58vh] overflow-auto p-5 font-mono text-[13px] leading-relaxed text-ink whitespace-pre-wrap break-words">
                      {text || '(Tệp rỗng)'}
                    </pre>
                  </div>
                )
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border-subtle bg-surface-subtle px-6 py-12 text-center">
                  <FileText className="h-9 w-9 text-brand-text" aria-hidden="true" />
                  <div className="max-w-md space-y-1">
                    <p className="text-sm font-semibold text-ink">
                      Định dạng {getFileExtension(doc)} chưa hỗ trợ xem trực tiếp trên trình duyệt
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Hệ thống hỗ trợ xem trực tiếp PDF, hình ảnh (PNG/JPG/WEBP/SVG) và tệp văn bản (TXT/JSON/CSV/MD/XML/LOG). Vui lòng bấm <strong className="text-ink">Tải xuống</strong> để mở tệp này.
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CHI TIẾT & PHÂN LOẠI AI */}
          {activeTab === 'details' && (
            <div className="space-y-4">
              {doc.description && (
                <p className="text-xs leading-relaxed text-ink-secondary">
                  {doc.description}
                </p>
              )}

              {/* AI Classification & Folder Review Card */}
              <div
                className={[
                  'rounded-xl border p-4 space-y-3 text-[13px]',
                  needsReview
                    ? 'border-warning-border bg-warning-soft/75'
                    : 'border-border-subtle bg-surface-subtle',
                ].join(' ')}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles
                      className={
                        needsReview
                          ? 'h-4 w-4 text-warning-text'
                          : 'h-4 w-4 text-brand-text'
                      }
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-bold text-ink">Phân loại AI</h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {needsReview && (
                      <span className="inline-flex items-center rounded-md border border-warning-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-warning-text">
                        Chờ duyệt thư mục
                      </span>
                    )}
                    {aiConfidence !== null && (
                      <span className="inline-flex items-center rounded-md border border-brand-border bg-brand-soft px-2 py-0.5 font-mono text-[11px] font-semibold text-brand-text">
                        Độ tin cậy {aiConfidence}%
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-[11.5px] font-medium text-ink-muted">
                      Thư mục hiện tại
                    </p>
                    <p className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-brand-text">
                      <FolderOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {currentFolder}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11.5px] font-medium text-ink-muted">
                      Độ tin cậy AI
                    </p>
                    <p className="mt-0.5 font-mono font-semibold text-ink">
                      {aiConfidence !== null ? `${aiConfidence}%` : 'Chưa chấm điểm'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11.5px] font-medium text-ink-muted">
                      Nguồn phân loại
                    </p>
                    <p className="mt-0.5 font-semibold text-ink">
                      {sourceLabel}
                    </p>
                  </div>
                  <div className="sm:col-span-3">
                    <p className="text-[11.5px] font-medium text-ink-muted">
                      Lý do
                    </p>
                    <p className="mt-0.5 text-ink-secondary">
                      {doc.organizedReason || 'Phân loại tự động theo nội dung tài liệu'}
                    </p>
                  </div>
                </div>

                {editable && (
                  <div className="border-t border-border-subtle pt-3 space-y-1.5">
                    <label
                      htmlFor="vault-folder-override-select"
                      className="block text-xs font-semibold text-ink"
                    >
                      Đổi / Duyệt thư mục
                    </label>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <select
                        id="vault-folder-override-select"
                        value={overrideFolderPath}
                        onChange={(e) => setOverrideFolderPath(e.target.value)}
                        disabled={savingFolder}
                        className="h-9 flex-1 rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                      >
                        {folderChoices.map((folderName) => (
                          <option key={folderName} value={folderName}>
                            {folderName}
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="primary"
                        size="sm"
                        loading={savingFolder}
                        onClick={() => void handleUpdateFolder(doc)}
                        leftIcon={<Check className="h-3.5 w-3.5" />}
                      >
                        Xác nhận thư mục
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              {/* Metadata & SHA-256 Details */}
              <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-border-subtle bg-surface-subtle p-4 text-[13px] sm:grid-cols-2">
                <div>
                  <p className="text-xs font-medium text-ink-muted">Phòng ban</p>
                  <p className="mt-1 font-semibold text-ink">{doc.department}</p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">
                    Phân loại &amp; Phiên bản
                  </p>
                  <p className="mt-1 font-semibold text-ink">
                    {DOCUMENT_CATEGORY_LABELS[doc.category]} • v{doc.currentVersion}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">
                    Điểm an toàn &amp; Định dạng
                  </p>
                  <p className="mt-1 font-mono text-ink">
                    {doc.healthScore}/100 • {getFileExtension(doc)} ({formatBytes(doc.fileSize)})
                  </p>
                </div>
                <div>
                  <p className="text-xs font-medium text-ink-muted">Ngày hết hạn</p>
                  <p className="mt-1 font-mono text-ink">
                    {formatDateTime(doc.expiresAt)}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-ink-muted">
                      SHA-256 hiện tại
                    </p>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(doc.fileHash);
                          setCopiedHash(true);
                          toast.success('Đã sao chép mã SHA-256', doc.originalFileName);
                          setTimeout(() => setCopiedHash(false), 1800);
                        } catch {
                          toast.warning('Không thể sao chép vào clipboard', '');
                        }
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text hover:underline cursor-pointer"
                    >
                      {copiedHash ? (
                        <Check className="h-3 w-3 text-success-text" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedHash ? 'Đã sao chép' : 'Sao chép'}
                    </button>
                  </div>
                  <p className="mt-1 break-all font-mono text-xs text-brand-text">
                    {doc.fileHash}
                  </p>
                </div>
                {doc.backupHash && (
                  <div className="sm:col-span-2">
                    <p className="text-xs font-medium text-ink-muted">
                      SHA-256 bản sao lưu gốc
                    </p>
                    <p className="mt-1 break-all font-mono text-xs text-success-text">
                      {doc.backupHash}
                    </p>
                  </div>
                )}
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-ink-muted">
                    Đường dẫn lưu trữ
                  </p>
                  <p className="mt-1 break-all font-mono text-xs text-ink-secondary">
                    {doc.filePath}
                  </p>
                </div>
              </div>

              {/* PDF AI Intelligence Actions */}
              {editable && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={aiActionLoading === 'classify'}
                    disabled={aiActionLoading !== null}
                    onClick={() => void handleRunPdfIntelligence(doc, 'classify')}
                    leftIcon={<Sparkles className="h-3.5 w-3.5" />}
                  >
                    Chuẩn hóa tên PDF AI
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={aiActionLoading === 'invoice'}
                    disabled={aiActionLoading !== null}
                    onClick={() => void handleRunPdfIntelligence(doc, 'invoice')}
                    leftIcon={<FileText className="h-3.5 w-3.5" />}
                  >
                    Kiểm toán hóa đơn AI
                  </Button>
                  {manageable && (
                    <Button
                      variant="danger"
                      size="sm"
                      disabled={getVaultStatus(doc) === 'quarantined'}
                      onClick={() => {
                        onQuarantine(doc);
                        onClose();
                      }}
                      leftIcon={<ShieldAlert className="h-3.5 w-3.5" />}
                    >
                      {getVaultStatus(doc) === 'quarantined'
                        ? 'Đã cách ly'
                        : 'Cách ly kiểm dịch'}
                    </Button>
                  )}
                </div>
              )}

              {/* Saved PDF AI Results */}
              {Boolean(
                doc.metadata?.pdfClassification || doc.metadata?.invoiceAudit,
              ) && (
                <div className="space-y-2 rounded-xl border border-brand-border bg-brand-soft p-3.5 text-xs">
                  <p className="font-semibold text-brand-text">
                    Kết quả phân tích &amp; kiểm toán PDF AI
                  </p>
                  {Boolean(doc.metadata?.pdfClassification) &&
                    (() => {
                      const meta = doc.metadata?.pdfClassification as Record<
                        string,
                        unknown
                      >;
                      return (
                        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-ink-secondary">
                          <span>
                            Loại chuẩn:{' '}
                            <strong className="text-ink">
                              {String(meta.docType ?? '—')}
                            </strong>
                          </span>
                          <span>
                            Công ty:{' '}
                            <strong className="text-ink">
                              {String(meta.companyName ?? '—')}
                            </strong>
                          </span>
                          <span className="sm:col-span-2 font-mono">
                            Tên chuẩn hóa: {String(meta.standardizedFileName ?? '—')}
                          </span>
                        </div>
                      );
                    })()}
                  {Boolean(doc.metadata?.invoiceAudit) &&
                    (() => {
                      const inv = doc.metadata?.invoiceAudit as Record<
                        string,
                        unknown
                      >;
                      return (
                        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-ink-secondary">
                          <span>
                            Nhà cung cấp:{' '}
                            <strong className="text-ink">
                              {String(inv.supplierName ?? '—')}
                            </strong>
                          </span>
                          <span>
                            Tổng tiền:{' '}
                            <strong className="text-ink">
                              {Number(inv.totalAmount ?? 0).toLocaleString('vi-VN')}{' '}
                              VNĐ
                            </strong>
                          </span>
                          <span className="sm:col-span-2">
                            Kiểm toán:{' '}
                            <strong
                              className={
                                inv.isSuspicious
                                  ? 'text-danger-text'
                                  : 'text-success-text'
                              }
                            >
                              {inv.isSuspicious
                                ? 'Rủi ro / Nghi giả mạo'
                                : 'Hợp lệ'}
                            </strong>
                            {inv.suspicionReason
                              ? ` — ${String(inv.suspicionReason)}`
                              : ''}
                          </span>
                        </div>
                      );
                    })()}
                </div>
              )}

              {/* Health Deductions */}
              {doc.healthDeductions.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-danger-text">
                    Các yếu tố trừ điểm rủi ro ({doc.healthDeductions.length})
                  </h3>
                  <div className="divide-y divide-danger-border rounded-xl border border-danger-border bg-danger-soft/60">
                    {doc.healthDeductions.map((item, idx) => (
                      <div
                        key={`${item.rule}-${idx}`}
                        className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-danger-text">
                            {item.rule}
                          </p>
                          <p className="text-ink-secondary">{item.reason}</p>
                        </div>
                        <span className="shrink-0 font-mono font-bold text-danger-text">
                          -{item.pointsDeducted}đ
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
