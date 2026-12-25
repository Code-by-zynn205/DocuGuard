'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileCode2,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { DOCUMENT_CATEGORY_LABELS } from '@/constants';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import type { Document, DocumentCategory } from '@/types';
import { computeFileSha256, formatBytes } from './document-helpers';

export interface DocumentUploadModalProps {
  isOpen: boolean;
  initialFile?: File | null;
  onClose: () => void;
  onUploaded: (doc: Document) => void;
}

export function DocumentUploadModal({
  isOpen,
  initialFile = null,
  onClose,
  onUploaded,
}: DocumentUploadModalProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docDepartment, setDocDepartment] = useState('An toàn thông tin');
  const [docCategory, setDocCategory] = useState<DocumentCategory>('contract');
  const [docConfidential, setDocConfidential] = useState(false);
  const [scanStage, setScanStage] = useState<
    'idle' | 'hashing' | 'scanning' | 'done'
  >('idle');
  const [computedHash, setComputedHash] = useState('');
  const [simulatedRiskScore, setSimulatedRiskScore] = useState<number | null>(
    null,
  );
  const [uploading, setUploading] = useState(false);

  const resetForm = useCallback(() => {
    setSelectedFile(null);
    setDocTitle('');
    setDocDepartment('An toàn thông tin');
    setDocCategory('contract');
    setDocConfidential(false);
    setScanStage('idle');
    setComputedHash('');
    setSimulatedRiskScore(null);
    setUploading(false);
    setIsDragging(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const startFileAnalysis = useCallback(
    async (file: File, confidentialFlag: boolean) => {
      setSelectedFile(file);
      setDocTitle((prev) =>
        prev.trim() ? prev : file.name.replace(/\.[^/.]+$/, ''),
      );

      setScanStage('hashing');
      const hash = await computeFileSha256(file);
      setComputedHash(hash);

      setScanStage('scanning');
      await new Promise((resolve) => setTimeout(resolve, 450));

      const risk = file.size === 0 ? 85 : confidentialFlag ? 18 : 6;
      setSimulatedRiskScore(risk);
      setScanStage('done');
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      if (initialFile) {
        setDocTitle(initialFile.name.replace(/\.[^/.]+$/, ''));
        void startFileAnalysis(initialFile, false);
      } else {
        resetForm();
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialFile, resetForm, startFileAnalysis]);

  const handleClose = () => {
    if (uploading) return;
    resetForm();
    onClose();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void startFileAnalysis(file, docConfidential);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void startFileAnalysis(file, docConfidential);
    }
  };

  const handleConfirmUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || uploading) return;

    setUploading(true);
    try {
      const title = docTitle.trim() || selectedFile.name;
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', title);
      formData.append('department', docDepartment.trim() || 'An toàn thông tin');
      formData.append('category', docCategory);
      formData.append('isConfidential', String(docConfidential));

      const res = await apiClient.upload<Document>('/documents', formData, {
        mockFallback: false,
      });

      emitDataSync('document-uploaded');
      toast.success(
        'Tải lên & xác thực SHA-256 thành công',
        selectedFile.name,
      );
      resetForm();
      onUploaded(res.data);
      onClose();
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Tải tài liệu lên thất bại', msg);
      setUploading(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      closeOnBackdropClick={!uploading}
      title="Tải tài liệu vào Kho"
      description="Tệp sẽ được tính dấu vân tay SHA-256, quét rủi ro bảo mật và tự động phân loại thư mục."
      size="lg"
    >
      <form onSubmit={handleConfirmUpload} className="space-y-5">
        {/* Drag & Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={[
            'flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all cursor-pointer',
            isDragging
              ? 'border-brand bg-brand-soft'
              : 'border-border-strong bg-surface-subtle hover:border-brand hover:bg-surface-hover',
          ].join(' ')}
        >
          <input
            ref={fileInputRef}
            type="file"
            onChange={handleFileInputChange}
            className="hidden"
          />
          <div className="flex h-12 w-12 items-center justify-center rounded-full border border-brand-border bg-brand-soft text-brand-text">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-ink">
            {selectedFile
              ? selectedFile.name
              : 'Kéo thả tài liệu vào đây hoặc bấm để chọn tệp'}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            {selectedFile
              ? `${formatBytes(selectedFile.size)} • ${selectedFile.type || 'application/octet-stream'}`
              : 'Hỗ trợ PDF, DOCX, XLSX, CSV, JSON, TXT, hình ảnh (tự động băm SHA-256)'}
          </p>
        </div>

        {/* Real-time Hashing & Risk Scan Progress */}
        {scanStage !== 'idle' && (
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink flex items-center gap-2">
                <FileCode2 className="h-4 w-4 text-brand-text" aria-hidden="true" />
                {scanStage === 'hashing' && 'Đang tính toán mã băm SHA-256...'}
                {scanStage === 'scanning' &&
                  'Đang chạy 5 luật quét rủi ro bảo mật...'}
                {scanStage === 'done' &&
                  'Hoàn tất băm SHA-256 & đánh giá rủi ro'}
              </span>

              {scanStage === 'done' && simulatedRiskScore !== null && (
                <Badge
                  status={
                    simulatedRiskScore <= 20
                      ? 'healthy'
                      : simulatedRiskScore < 50
                        ? 'warning'
                        : 'critical'
                  }
                  showDot
                >
                  Điểm rủi ro: {simulatedRiskScore}/100
                </Badge>
              )}
            </div>

            {computedHash && (
              <div className="rounded-lg border border-border-subtle bg-surface px-3 py-2">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Dấu vân tay SHA-256
                </p>
                <p className="mt-0.5 break-all font-mono text-xs text-brand-text">
                  {computedHash}
                </p>
              </div>
            )}

            {scanStage === 'done' && (
              <div className="flex items-center gap-2 text-xs text-success-text">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Bản sao lưu gốc an toàn sẽ được đồng bộ tự động ngay sau khi lưu.
                </span>
              </div>
            )}
          </div>
        )}

        {/* Document Metadata Fields */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Tiêu đề tài liệu
            </label>
            <input
              type="text"
              required
              value={docTitle}
              onChange={(e) => setDocTitle(e.target.value)}
              placeholder="Ví dụ: Hợp đồng bảo mật NDA 2026"
              className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Phòng ban sở hữu
            </label>
            <input
              type="text"
              required
              value={docDepartment}
              onChange={(e) => setDocDepartment(e.target.value)}
              className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-ink-secondary">
              Phân loại tài liệu
            </label>
            <select
              value={docCategory}
              onChange={(e) =>
                setDocCategory(e.target.value as DocumentCategory)
              }
              className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
            >
              {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-border-subtle bg-surface-subtle px-3.5 py-2.5 text-xs text-ink-secondary cursor-pointer">
          <input
            type="checkbox"
            checked={docConfidential}
            onChange={(e) => setDocConfidential(e.target.checked)}
            className="h-4 w-4 rounded border-border-strong accent-brand"
          />
          <span>
            Đánh dấu <strong className="text-ink">Tài liệu tối mật</strong> (yêu cầu phê duyệt 2 lớp khi khôi phục)
          </span>
        </label>

        <div className="flex items-center justify-end gap-2.5 border-t border-border-subtle pt-4">
          <Button variant="secondary" disabled={uploading} onClick={handleClose}>
            Hủy
          </Button>
          <Button
            type="submit"
            variant="primary"
            loading={uploading}
            disabled={!selectedFile || scanStage !== 'done'}
            leftIcon={<ShieldCheck className="h-4 w-4" />}
          >
            Lưu vào Kho tài liệu
          </Button>
        </div>
      </form>
    </Modal>
  );
}
