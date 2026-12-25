import type { StatusColorKey } from '@/constants';
import { apiClient, getApiBaseUrl, getAuthToken } from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import {
  canChatWithDocument,
  isChatDocumentReady,
  isDocumentId,
} from '@/lib/chat-documents';
import type { Document } from '@/types';
import type { ChatCitation } from '@/types/ai-chat';

export type VaultScope = 'mine' | 'shared' | 'all';
export type VaultStatus = 'verified' | 'quarantined' | 'pending_scan';
export type VaultStatusFilter = 'all' | VaultStatus | 'needs_review';
export type ViewMode = 'list' | 'grid';
export type PreviewKind = 'pdf' | 'image' | 'text' | 'unsupported';
export type SourceVersion = Pick<ChatCitation, 'versionNumber' | 'fileHash'>;

export interface TamperAlertState {
  documentId: string;
  title: string;
  incidentId?: string;
  incidentCode?: string;
  recoveryCode?: string;
}

export interface FolderSummaryItem {
  name: string;
  count: number;
  needsReviewCount: number;
}

export interface FolderTheme {
  iconBg: string;
  iconText: string;
  badgeBg: string;
  badgeText: string;
}

export const SMART_FOLDERS = [
  'Tài chính & Hóa đơn',
  'Hợp đồng & Pháp lý',
  'Nhân sự & Hồ sơ',
  'Dự án & Kỹ thuật',
  'Học tập & Nghiên cứu',
  'Kiến thức AI & Lưu web',
  'Hình ảnh & Media',
  'Tài liệu chung',
] as const;

const FOLDER_THEMES: Record<string, FolderTheme> = {
  'Học tập & Nghiên cứu': {
    iconBg: 'bg-brand-soft',
    iconText: 'text-brand-text',
    badgeBg: 'bg-brand-soft border-brand-border',
    badgeText: 'text-brand-text',
  },
  'Tài chính & Hóa đơn': {
    iconBg: 'bg-success-soft',
    iconText: 'text-success-text',
    badgeBg: 'bg-success-soft border-success-border',
    badgeText: 'text-success-text',
  },
  'Hợp đồng & Pháp lý': {
    iconBg: 'bg-process-soft',
    iconText: 'text-process-text',
    badgeBg: 'bg-process-soft border-process-border',
    badgeText: 'text-process-text',
  },
  'Nhân sự & Hồ sơ': {
    iconBg: 'bg-warning-soft',
    iconText: 'text-warning-text',
    badgeBg: 'bg-warning-soft border-warning-border',
    badgeText: 'text-warning-text',
  },
  'Dự án & Kỹ thuật': {
    iconBg: 'bg-process-soft',
    iconText: 'text-process-text',
    badgeBg: 'bg-process-soft border-process-border',
    badgeText: 'text-process-text',
  },
  'Kiến thức AI & Lưu web': {
    iconBg: 'bg-brand-soft',
    iconText: 'text-brand-text',
    badgeBg: 'bg-brand-soft border-brand-border',
    badgeText: 'text-brand-text',
  },
  'Hình ảnh & Media': {
    iconBg: 'bg-high-soft',
    iconText: 'text-high-text',
    badgeBg: 'bg-high-soft border-high-border',
    badgeText: 'text-high-text',
  },
  'Tài liệu chung': {
    iconBg: 'bg-surface-muted',
    iconText: 'text-ink-secondary',
    badgeBg: 'bg-surface-muted border-border-subtle',
    badgeText: 'text-ink-secondary',
  },
};

export const VAULT_STATUS_META: Record<
  VaultStatus,
  { label: string; badgeStatus: StatusColorKey }
> = {
  verified: { label: 'Đã xác minh', badgeStatus: 'healthy' },
  quarantined: { label: 'Đã cách ly', badgeStatus: 'tampered' },
  pending_scan: { label: 'Cần rà soát', badgeStatus: 'warning' },
};

export function getFolderName(doc?: Document | null): string {
  return doc?.folderPath?.trim() || 'Tài liệu chung';
}

export function getFolderTheme(folderName: string): FolderTheme {
  return FOLDER_THEMES[folderName] ?? FOLDER_THEMES['Tài liệu chung'];
}

export function getFolderChoices(currentFolder?: string): string[] {
  const base: string[] = [...SMART_FOLDERS];
  if (currentFolder && !base.includes(currentFolder)) {
    return [currentFolder, ...base];
  }
  return base;
}

export function getAiConfidencePercent(doc?: Document | null): number | null {
  const raw = doc?.metadata?.aiConfidence;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw > 0 && raw <= 1) return Math.round(raw * 100);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function isNeedsClassificationReview(doc?: Document | null): boolean {
  return doc?.metadata?.needsClassificationReview === true;
}

export function getClassificationSourceLabel(doc?: Document | null): string {
  const raw =
    typeof doc?.metadata?.classifiedBy === 'string'
      ? doc.metadata.classifiedBy.toLowerCase()
      : typeof doc?.metadata?.classifierMode === 'string'
        ? doc.metadata.classifierMode.toLowerCase()
        : '';
  if (raw.includes('groq')) {
    return 'AI Groq';
  }
  return 'Quy tắc tự động';
}

export function getVaultStatus(doc: Document): VaultStatus {
  const customStatus = doc.metadata?.vaultStatus;
  if (
    customStatus === 'verified' ||
    customStatus === 'quarantined' ||
    customStatus === 'pending_scan'
  ) {
    return customStatus;
  }

  if (
    doc.integrityStatus === 'tampered' ||
    doc.integrityStatus === 'missing' ||
    doc.status === 'archived'
  ) {
    return 'quarantined';
  }

  if (!doc.lastIntegrityCheckAt || doc.healthScore < 80) {
    return 'pending_scan';
  }

  return 'verified';
}

export function getFileExtension(doc: Document): string {
  const parts = doc.originalFileName.split('.');
  if (parts.length > 1) {
    return parts[parts.length - 1].toUpperCase();
  }
  const mimePart = doc.mimeType.split('/')[1];
  return (mimePart ?? 'FILE').toUpperCase();
}

export function isCsvDocument(doc?: Document | null): boolean {
  if (!doc) return false;
  const ext = getFileExtension(doc).toLowerCase();
  const mime = (doc.mimeType || '').toLowerCase();
  return ext === 'csv' || mime === 'text/csv' || mime === 'application/csv';
}

export function detectPreviewKind(doc: Document): PreviewKind {
  const mime = (doc.mimeType || '').toLowerCase();
  const ext = getFileExtension(doc).toLowerCase();
  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)
  ) {
    return 'image';
  }
  if (
    mime.startsWith('text/') ||
    mime === 'application/json' ||
    mime === 'application/xml' ||
    [
      'txt',
      'md',
      'json',
      'csv',
      'xml',
      'log',
      'yaml',
      'yml',
      'html',
      'css',
      'js',
      'ts',
    ].includes(ext)
  ) {
    return 'text';
  }
  return 'unsupported';
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[i]}`;
}

export function shortenHash(hash: string): string {
  if (!hash || hash.length <= 16) return hash || '—';
  return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
}

export function formatDateTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function canEditDoc(doc?: Document | null): boolean {
  if (!doc) return false;
  return (
    doc.accessLevel === 'owner' ||
    doc.accessLevel === 'edit' ||
    doc.accessLevel === 'admin' ||
    Boolean(doc.isOwner)
  );
}

export function canManageDoc(doc?: Document | null, isAdmin = false): boolean {
  if (!doc) return false;
  return (
    doc.accessLevel === 'owner' ||
    doc.accessLevel === 'admin' ||
    Boolean(doc.isOwner) ||
    isAdmin
  );
}

export function canAskAI(doc: Document, userId?: string): boolean {
  return (
    isDocumentId(doc._id) &&
    canChatWithDocument(doc, userId) &&
    isChatDocumentReady(doc)
  );
}

export async function computeFileSha256(file: File): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  const seed = `${file.name}:${file.size}:${file.lastModified}`;
  let hex = '';
  for (let i = 0; i < 64; i += 1) {
    const code = seed.charCodeAt(i % seed.length) ^ (i * 17 + file.size);
    hex += (code & 0xf).toString(16);
  }
  return hex;
}

export async function downloadDocumentFile(doc: Document): Promise<void> {
  const apiBase = getApiBaseUrl();
  const token = getAuthToken();
  const res = await fetch(`${apiBase}/api/documents/${doc._id}/download`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Không thể tải xuống tệp (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = doc.originalFileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function buildFolderSummary(documents: Document[]): FolderSummaryItem[] {
  const map = new Map<string, { count: number; needsReviewCount: number }>();
  for (const doc of documents) {
    const folder = getFolderName(doc);
    const entry = map.get(folder) ?? { count: 0, needsReviewCount: 0 };
    entry.count += 1;
    if (isNeedsClassificationReview(doc)) {
      entry.needsReviewCount += 1;
    }
    map.set(folder, entry);
  }
  return Array.from(map.entries())
    .map(([name, info]) => ({ name, ...info }))
    .sort((a, b) => {
      if (a.name === 'Tài liệu chung') return 1;
      if (b.name === 'Tài liệu chung') return -1;
      return b.count - a.count;
    });
}

export function computeVaultStats(documents: Document[]) {
  let verified = 0;
  let quarantined = 0;
  let pendingScan = 0;
  let needsReview = 0;

  for (const doc of documents) {
    const st = getVaultStatus(doc);
    if (st === 'verified') verified += 1;
    else if (st === 'quarantined') quarantined += 1;
    else pendingScan += 1;
    if (isNeedsClassificationReview(doc)) needsReview += 1;
  }

  return {
    total: documents.length,
    verified,
    quarantined,
    pendingScan,
    needsReview,
  };
}

export async function organizeAllDocuments(fallbackTotal: number) {
  const res = await apiClient.post<{
    totalProcessed?: number;
    folderCounts?: Record<string, number>;
  }>(
    '/documents/organize-all',
    { triggerSource: 'manual' },
    { timeoutMs: 60_000, mockFallback: false },
  );
  emitDataSync('documents-organized');
  const total = res.data?.totalProcessed ?? fallbackTotal;
  const folderCount = Object.keys(res.data?.folderCounts ?? {}).length;
  return { total, folderCount };
}

export async function recoverDocumentById(documentId: string, title: string) {
  const res = await apiClient.post<{ recoveryCode?: string }>(
    `/documents/${documentId}/recover`,
    { reason: `Khôi phục bản gốc 1-Click từ Kho tài liệu cho "${title}"` },
  );
  emitDataSync('document-recovered');
  return res.data?.recoveryCode ?? 'Khôi phục an toàn';
}

export async function resealDocumentById(documentId: string, title: string) {
  const res = await apiClient.post<{ version?: number }>(
    `/documents/${documentId}/reseal`,
    { reason: `Chấp nhận thay đổi và niêm phong lại SHA-256 cho "${title}"` },
  );
  emitDataSync('document-resealed');
  return res.data?.version;
}

export async function quarantineDocumentById(documentId: string) {
  await apiClient.patch(`/documents/${documentId}/health`, {
    integrityStatus: 'tampered',
    healthScore: 25,
  });
  emitDataSync('document-quarantined');
}
