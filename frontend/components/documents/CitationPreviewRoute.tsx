'use client';

import { useEffect, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { canChatWithDocument, isDocumentId } from '@/lib/chat-documents';
import type { Document } from '@/types';
import type { SourceVersion } from './document-helpers';

export interface CitationPreviewRouteProps {
  documents: Document[] | null;
  loading: boolean;
  userId?: string;
  onOpen: (document: Document, source?: SourceVersion) => void;
  onError: (message: string) => void;
}

export function CitationPreviewRoute({
  documents,
  loading,
  userId,
  onOpen,
  onError,
}: CitationPreviewRouteProps) {
  const search = useSearchParams();
  const applied = useRef<string | null>(null);
  const previewId = search.get('preview');
  const version = search.get('version');
  const hash = search.get('hash');

  useEffect(() => {
    if (!previewId) {
      applied.current = null;
      return;
    }
    if (loading) return;
    const key = JSON.stringify([previewId, version, hash]);
    if (key === applied.current) return;

    const frame = window.requestAnimationFrame(() => {
      applied.current = key;
      const doc = isDocumentId(previewId)
        ? documents?.find(({ _id }) => _id === previewId)
        : undefined;
      if (!doc || !canChatWithDocument(doc, userId)) {
        onError(
          documents
            ? 'Tài liệu trích dẫn không còn tồn tại hoặc bạn không có quyền truy cập.'
            : 'Chưa thể xác minh quyền truy cập nguồn trích dẫn. Hãy tải lại trang.',
        );
        return;
      }
      const versionNumber = Number(version);
      const source =
        hash && Number.isSafeInteger(versionNumber) && versionNumber > 0
          ? { versionNumber, fileHash: hash }
          : undefined;
      onOpen(doc, source);
    });

    return () => window.cancelAnimationFrame(frame);
  }, [documents, hash, loading, onError, onOpen, previewId, userId, version]);

  return null;
}
