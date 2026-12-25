'use client';

import React, { useEffect, useState } from 'react';
import {
  FileText,
  Loader2,
  Save,
  SlidersHorizontal,
  Table2,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { CsvTableEditor } from '@/components/documents/CsvTableEditor';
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
import type { Document, DocumentCategory } from '@/types';
import {
  canEditDoc,
  canManageDoc,
  detectPreviewKind,
  getFolderChoices,
  getFolderName,
  isCsvDocument,
} from './document-helpers';

export interface DocumentEditResult {
  documentId: string;
  title: string;
  alertTriggered?: boolean;
  incidentId?: string;
  incidentCode?: string;
  recoveryCode?: string;
  resealed?: boolean;
}

export interface DocumentEditModalProps {
  document: Document | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: (result: DocumentEditResult) => void;
}

export function DocumentEditModal({
  document: doc,
  isAdmin,
  onClose,
  onSaved,
}: DocumentEditModalProps) {
  const toast = useToast();

  const [editTab, setEditTab] = useState<'content' | 'info'>('info');
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('other');
  const [folderPath, setFolderPath] = useState('Tài liệu chung');
  const [description, setDescription] = useState('');
  const [isConfidential, setIsConfidential] = useState(false);
  const [isTextFile, setIsTextFile] = useState(false);
  const [content, setContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [contentLoading, setContentLoading] = useState(false);
  const [resealBaseline, setResealBaseline] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!doc) return;
    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      setTitle(doc.title);
      setDepartment(doc.department || '');
      setCategory(doc.category || 'other');
      setFolderPath(getFolderName(doc));
      setDescription(doc.description || '');
      setIsConfidential(Boolean(doc.isConfidential));

      const textMode = detectPreviewKind(doc) === 'text';
      setIsTextFile(textMode);
      setEditTab(textMode ? 'content' : 'info');
      setContent('');
      setOriginalContent('');
      setResealBaseline(false);

      if (!textMode) {
        setContentLoading(false);
        return;
      }

      setContentLoading(true);
      const apiBase = getApiBaseUrl();
      const token = getAuthToken();

      fetch(`${apiBase}/api/documents/${doc._id}/content`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok || controller.signal.aborted) return;
          const text = await res.text();
          if (controller.signal.aborted) return;
          setContent(text);
          setOriginalContent(text);
        })
        .catch(() => {
          // Không chặn sửa metadata nếu tệp vật lý chưa tồn tại
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setContentLoading(false);
          }
        });
    }, 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [doc]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doc || !canEditDoc(doc) || saving) return;
    setSaving(true);
    try {
      const trimmedTitle = title.trim();
      const payload: Record<string, unknown> = {
        title: trimmedTitle,
        department: department.trim(),
        category,
        description: description.trim(),
        ...(canManageDoc(doc, isAdmin) ? { isConfidential } : {}),
      };

      const contentModified = content !== originalContent;
      if (isTextFile && !contentLoading && (contentModified || resealBaseline)) {
        payload.content = content;
        payload.resealBaseline = resealBaseline;
      }

      const res = await apiClient.patch<
        Document & {
          alertTriggered?: boolean;
          incidentId?: string;
          incidentCode?: string;
          recoveryCode?: string;
        }
      >(`/documents/${doc._id}`, payload, {
        mockFallback: false,
        timeoutMs: 30_000,
      });

      const currentFolder = getFolderName(doc);
      if (folderPath.trim() && folderPath.trim() !== currentFolder) {
        await apiClient.patch(
          `/documents/${doc._id}/folder`,
          { folderPath: folderPath.trim(), approveReview: false },
          { mockFallback: false },
        );
      }

      emitDataSync(
        res.data?.alertTriggered ? 'document-tampered' : 'document-updated',
      );

      if (res.data?.alertTriggered) {
        const inc = res.data.incidentCode ?? 'INC-NEW';
        toast.warning(
          `Cảnh báo sai lệch SHA-256 (${inc})`,
          'Sự cố đã mở ở Chuông cảnh báo & Cảnh báo sự cố, đồng thời chuẩn bị sẵn điểm khôi phục bản gốc.',
        );
      } else {
        toast.success(
          'Đã cập nhật tài liệu',
          resealBaseline
            ? `Đã niêm phong bản gốc SHA-256 mới cho "${trimmedTitle}".`
            : `Đã cập nhật thông tin "${trimmedTitle}".`,
        );
      }

      onSaved({
        documentId: doc._id,
        title: trimmedTitle || doc.title,
        alertTriggered: res.data?.alertTriggered,
        incidentId: res.data?.incidentId,
        incidentCode: res.data?.incidentCode,
        recoveryCode: res.data?.recoveryCode,
        resealed: resealBaseline,
      });
      onClose();
    } catch (err) {
      toast.error('Cập nhật thất bại', normalizeApiError(err));
    } finally {
      setSaving(false);
    }
  };

  const folderChoices = getFolderChoices(doc ? getFolderName(doc) : undefined);

  return (
    <Modal
      isOpen={Boolean(doc)}
      onClose={() => {
        if (!saving) onClose();
      }}
      closeOnBackdropClick={!saving}
      title={doc ? `Sửa tài liệu: ${doc.title}` : 'Sửa tài liệu'}
      description={
        doc
          ? `${doc.originalFileName} • Lưu nội dung mới sẽ tự động cập nhật phiên bản và kiểm tra toàn vẹn SHA-256.`
          : undefined
      }
      size={isTextFile ? '2xl' : 'lg'}
    >
      {doc && (
        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Clean Tab Switcher */}
          {isTextFile && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-3">
              <div className="inline-flex rounded-xl bg-surface-muted p-1">
                <button
                  type="button"
                  onClick={() => setEditTab('content')}
                  className={[
                    'inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13px] font-semibold transition-all cursor-pointer',
                    editTab === 'content'
                      ? 'bg-surface text-ink shadow-2xs'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  {isCsvDocument(doc) ? (
                    <Table2 className="h-4 w-4 text-brand-text" aria-hidden="true" />
                  ) : (
                    <FileText className="h-4 w-4 text-brand-text" aria-hidden="true" />
                  )}
                  {isCsvDocument(doc) ? 'Bảng tính (CSV)' : 'Nội dung tệp'}
                </button>
                <button
                  type="button"
                  onClick={() => setEditTab('info')}
                  className={[
                    'inline-flex items-center gap-2 rounded-lg px-4 py-1.5 text-[13px] font-semibold transition-all cursor-pointer',
                    editTab === 'info'
                      ? 'bg-surface text-ink shadow-2xs'
                      : 'text-ink-secondary hover:text-ink',
                  ].join(' ')}
                >
                  <SlidersHorizontal className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                  Thông tin tài liệu
                </button>
              </div>

              <span className="rounded-lg border border-warning-border bg-warning-soft px-3 py-1.5 text-xs font-medium text-warning-text">
                {resealBaseline
                  ? 'Sẽ niêm phong lại bản gốc SHA-256'
                  : 'Sửa nội dung sẽ tạo cảnh báo kiểm tra SHA-256'}
              </span>
            </div>
          )}

          {/* Tab 1: Nội dung tệp */}
          {isTextFile && editTab === 'content' && (
            <div className="space-y-3">
              {contentLoading ? (
                <div className="flex h-56 items-center justify-center rounded-xl border border-border-subtle bg-surface-subtle text-sm text-ink-secondary">
                  <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-brand-text" />
                  Đang tải nội dung tệp...
                </div>
              ) : isCsvDocument(doc) ? (
                <CsvTableEditor
                  mode="edit"
                  value={content}
                  onChange={setContent}
                  fileName={doc.originalFileName}
                />
              ) : (
                <textarea
                  rows={14}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  className="w-full rounded-xl border border-border-strong bg-surface-subtle p-4 font-mono text-[13px] leading-relaxed text-ink focus:border-brand focus:bg-surface focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              )}
            </div>
          )}

          {/* Tab 2: Thông tin tài liệu */}
          {(!isTextFile || editTab === 'info') && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Tiêu đề tài liệu
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Phòng ban
                </label>
                <input
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Phân loại
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  {(Object.keys(DOCUMENT_CATEGORY_LABELS) as DocumentCategory[]).map(
                    (cat) => (
                      <option key={cat} value={cat}>
                        {DOCUMENT_CATEGORY_LABELS[cat]}
                      </option>
                    ),
                  )}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Thư mục thông minh
                </label>
                <select
                  value={folderPath}
                  onChange={(e) => setFolderPath(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  {folderChoices.map((folder) => (
                    <option key={folder} value={folder}>
                      {folder}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
                  Mô tả
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-border-strong bg-surface p-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>

              {canManageDoc(doc, isAdmin) && (
                <label className="sm:col-span-2 flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-subtle px-4 py-3 text-[13px] font-medium text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isConfidential}
                    onChange={(e) => setIsConfidential(e.target.checked)}
                    className="h-4 w-4 rounded border-border-strong accent-brand"
                  />
                  Đánh dấu là tài liệu tối mật (yêu cầu xác nhận 2 lớp qua Email khi khôi phục)
                </label>
              )}
            </div>
          )}

          {/* Clean Footer Bar */}
          <div className="flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              {isTextFile && canManageDoc(doc, isAdmin) && (
                <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={resealBaseline}
                    onChange={(e) => setResealBaseline(e.target.checked)}
                    className="h-4 w-4 rounded border-border-strong accent-brand"
                  />
                  <span>
                    <strong className="text-ink">Niêm phong bản gốc mới</strong> (không tạo cảnh báo sai lệch)
                  </span>
                </label>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5">
              <Button variant="secondary" disabled={saving} onClick={onClose}>
                Hủy
              </Button>
              <Button
                type="submit"
                variant="primary"
                loading={saving}
                leftIcon={<Save className="h-4 w-4" />}
              >
                Lưu thay đổi
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
}
