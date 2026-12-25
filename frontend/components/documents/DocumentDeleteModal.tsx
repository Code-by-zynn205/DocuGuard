'use client';

import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '@/components/common/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import type { Document } from '@/types';
import { canManageDoc } from './document-helpers';

export interface DocumentDeleteModalProps {
  document: Document | null;
  isAdmin: boolean;
  onClose: () => void;
  onDeleted: (deletedDoc: Document) => void;
}

export function DocumentDeleteModal({
  document: doc,
  isAdmin,
  onClose,
  onDeleted,
}: DocumentDeleteModalProps) {
  const toast = useToast();
  const [deleting, setDeleting] = useState(false);

  const handleConfirm = async () => {
    if (!doc || !canManageDoc(doc, isAdmin) || deleting) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/documents/${doc._id}`, { mockFallback: false });
      toast.success(
        'Đã xóa tài liệu',
        `"${doc.title}" đã được gỡ khỏi kho hoạt động.`,
      );
      emitDataSync('document-deleted');
      onDeleted(doc);
      onClose();
    } catch (err) {
      toast.error('Xóa tài liệu thất bại', normalizeApiError(err));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(doc)}
      onClose={() => {
        if (!deleting) onClose();
      }}
      closeOnBackdropClick={!deleting}
      title="Xác nhận xóa tài liệu"
      description="Thao tác này sẽ chuyển tài liệu khỏi kho hoạt động và ghi nhận vào Nhật ký hoạt động."
      size="sm"
      footer={
        doc && (
          <>
            <Button
              variant="secondary"
              disabled={deleting}
              onClick={onClose}
            >
              Hủy
            </Button>
            <Button
              variant="danger"
              loading={deleting}
              onClick={() => void handleConfirm()}
              leftIcon={<Trash2 className="h-4 w-4" />}
            >
              Xác nhận xóa
            </Button>
          </>
        )
      }
    >
      {doc && (
        <p className="text-xs leading-relaxed text-ink-secondary">
          Bạn có chắc chắn muốn xóa tài liệu{' '}
          <strong className="text-ink">{doc.title}</strong> (
          <code className="font-mono text-ink">{doc.originalFileName}</code>) khỏi
          kho hoạt động không?
        </p>
      )}
    </Modal>
  );
}
