import { ROUTES } from '@/constants';
import type { Document } from '@/types';
import type { ChatCitation } from '@/types/ai-chat';

export const isDocumentId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);

export function canChatWithDocument(document: Document, userId?: string): boolean {
  const ownerId = typeof document.uploadedBy === 'string' ? document.uploadedBy : document.uploadedBy?._id;
  return Boolean(userId && ownerId === userId && !document.isConfidential &&
    (document.status === 'active' || document.status === 'archived') &&
    (document.metadata?.clippedFromBrowser !== true || document.metadata.chatOwnerId === userId));
}

const chatMimeTypes = new Set(['application/pdf', 'text/plain', 'text/csv', 'text/markdown', 'text/x-markdown']);

export function isChatDocumentReady(document: Document): boolean {
  const mime = document.mimeType.split(';', 1)[0].trim().toLowerCase();
  return chatMimeTypes.has(mime) && document.fileSize <= 5 * 1024 * 1024 &&
    document.integrityStatus === 'intact' && !document.isMissing;
}

export function citationMatchesDocument(
  citation: Pick<ChatCitation, 'fileHash' | 'versionNumber'>,
  document: Pick<Document, 'fileHash' | 'currentVersion'>,
): boolean {
  return citation.fileHash === document.fileHash && citation.versionNumber === (document.currentVersion ?? 1);
}

export const chatDocumentHref = (documentId: string) =>
  `${ROUTES.AI_CHAT}?${new URLSearchParams({ documentId })}`;

export function citationHref(citation: ChatCitation): string {
  const query = new URLSearchParams({
    preview: citation.documentId,
    version: String(citation.versionNumber),
    hash: citation.fileHash,
  });
  return `${ROUTES.DOCUMENTS}?${query}`;
}
