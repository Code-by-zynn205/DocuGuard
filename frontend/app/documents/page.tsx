'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileCode2,
  FileLock2,
  FileSearch,
  FileText,
  Folder,
  FolderKanban,
  FolderOpen,
  Globe,
  HardDrive,
  Loader2,
  Lock,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  RotateCcw,
  Save,
  Share2,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  UploadCloud,
  Users,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { CsvTableEditor } from '@/components/documents/CsvTableEditor';
import { ShareDocumentModal } from '@/components/documents/ShareDocumentModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import {
  DOCUMENT_CATEGORY_LABELS,
  ROLE_COLORS,
  ROLE_LABELS,
  ROUTES,
  type StatusColorKey,
} from '@/constants';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import { apiClient, getApiBaseUrl, getAuthToken, normalizeApiError } from '@/lib/api';
import { AUTH_CHANGE_EVENT, DOCUGUARD_SYNC_EVENT, emitDataSync, getAuthUser } from '@/lib/auth';
import { canChatWithDocument, chatDocumentHref, citationMatchesDocument, isChatDocumentReady, isDocumentId } from '@/lib/chat-documents';
import type { Document, DocumentCategory, UserRole } from '@/types';
import type { ChatCitation } from '@/types/ai-chat';

type SourceVersion = Pick<ChatCitation, 'versionNumber' | 'fileHash'>;

function CitationPreviewRoute({ documents, loading, onOpen, onError }: {
  documents: Document[] | null;
  loading: boolean;
  onOpen: (document: Document, source?: SourceVersion) => Promise<void>;
  onError: (message: string) => void;
}) {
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
      const document = isDocumentId(previewId) ? documents?.find(({ _id }) => _id === previewId) : undefined;
      if (!document || !canChatWithDocument(document, getAuthUser()?._id)) {
        onError(documents
          ? 'Tài liệu trích dẫn không còn tồn tại hoặc bạn không có quyền truy cập.'
          : 'Chưa thể xác minh quyền truy cập nguồn trích dẫn. Hãy tải lại trang.');
        return;
      }
      const versionNumber = Number(version);
      const source = hash && Number.isSafeInteger(versionNumber) && versionNumber > 0
        ? { versionNumber, fileHash: hash }
        : undefined;
      void onOpen(document, source);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [documents, hash, loading, onError, onOpen, previewId, version]);

  return null;
}

type VaultStatus = 'verified' | 'quarantined' | 'pending_scan';

interface FolderTheme {
  iconBg: string;
  iconText: string;
  badgeBg: string;
  badgeText: string;
}

const FOLDER_THEMES: Record<string, FolderTheme> = {
  'Học tập & Nghiên cứu': {
    iconBg: 'bg-[#E6EEF6] dark:bg-[#222D3D]',
    iconText: 'text-[#36537E] dark:text-[#8FB3E6]',
    badgeBg: 'bg-[#E6EEF6] dark:bg-[#222D3D] border-[#C6D6E8] dark:border-[#33445C]',
    badgeText: 'text-[#2E4A73] dark:text-[#96B8E5]',
  },
  'Tài chính & Hóa đơn': {
    iconBg: 'bg-[#E6F2EC] dark:bg-[#1E332A]',
    iconText: 'text-[#21634A] dark:text-[#86CFAF]',
    badgeBg: 'bg-[#E6F2EC] dark:bg-[#1E332A] border-[#C2DFD0] dark:border-[#2E4D40]',
    badgeText: 'text-[#21634A] dark:text-[#86CFAF]',
  },
  'Hợp đồng & Pháp lý': {
    iconBg: 'bg-[#EAE9F5] dark:bg-[#272638]',
    iconText: 'text-[#45417A] dark:text-[#ABA7DC]',
    badgeBg: 'bg-[#EAE9F5] dark:bg-[#272638] border-[#CECCE6] dark:border-[#3D3B57]',
    badgeText: 'text-[#45417A] dark:text-[#ABA7DC]',
  },
  'Nhân sự & Hồ sơ': {
    iconBg: 'bg-[#F7EFE0] dark:bg-[#332A1D]',
    iconText: 'text-[#8F5312] dark:text-[#E2B474]',
    badgeBg: 'bg-[#F7EFE0] dark:bg-[#332A1D] border-[#E6D4B2] dark:border-[#4F402A]',
    badgeText: 'text-[#8F5312] dark:text-[#E2B474]',
  },
  'Dự án & Kỹ thuật': {
    iconBg: 'bg-[#EFEAF5] dark:bg-[#2D2538]',
    iconText: 'text-[#5C447A] dark:text-[#BDA5DC]',
    badgeBg: 'bg-[#EFEAF5] dark:bg-[#2D2538] border-[#D8CCE6] dark:border-[#453957]',
    badgeText: 'text-[#5C447A] dark:text-[#BDA5DC]',
  },
  'Kiến thức AI & Lưu web': {
    iconBg: 'bg-[#E5F0F5] dark:bg-[#1F2F38]',
    iconText: 'text-[#2B5D75] dark:text-[#8BC2DC]',
    badgeBg: 'bg-[#E5F0F5] dark:bg-[#1F2F38] border-[#C1DCE8] dark:border-[#304A57]',
    badgeText: 'text-[#2B5D75] dark:text-[#8BC2DC]',
  },
  'Hình ảnh & Media': {
    iconBg: 'bg-[#F6E8EE] dark:bg-[#36222B]',
    iconText: 'text-[#8C3D5E] dark:text-[#DCA0B8]',
    badgeBg: 'bg-[#F6E8EE] dark:bg-[#36222B] border-[#E3C4D1] dark:border-[#523442]',
    badgeText: 'text-[#8C3D5E] dark:text-[#DCA0B8]',
  },
  'Tài liệu chung': {
    iconBg: 'bg-[#EAE7E0] dark:bg-[#2A2D33]',
    iconText: 'text-[#57534E] dark:text-[#A8A49B]',
    badgeBg: 'bg-[#EAE7E0] dark:bg-[#2A2D33] border-[#D8D4CA] dark:border-[#3D424D]',
    badgeText: 'text-[#57534E] dark:text-[#A8A49B]',
  },
};

function getFolderTheme(folderName: string): FolderTheme {
  return FOLDER_THEMES[folderName] ?? FOLDER_THEMES['Tài liệu chung'];
}

const STANDARD_SMART_FOLDERS = [
  'Tài chính & Hóa đơn',
  'Hợp đồng & Pháp lý',
  'Nhân sự & Hồ sơ',
  'Dự án & Kỹ thuật',
  'Học tập & Nghiên cứu',
  'Tài liệu chung',
] as const;

function getAiConfidencePercent(doc?: Document | null): number | null {
  const raw = doc?.metadata?.aiConfidence;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  if (raw > 0 && raw <= 1) return Math.round(raw * 100);
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function isNeedsClassificationReview(doc?: Document | null): boolean {
  return doc?.metadata?.needsClassificationReview === true;
}

function getClassificationSourceLabel(doc?: Document | null): string {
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

const VAULT_STATUS_META: Record<
  VaultStatus,
  { label: string; badgeStatus: StatusColorKey }
> = {
  verified: { label: 'Verified', badgeStatus: 'healthy' },
  quarantined: { label: 'Quarantined', badgeStatus: 'tampered' },
  pending_scan: { label: 'Pending Scan', badgeStatus: 'warning' },
};

function getVaultStatus(doc: Document): VaultStatus {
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

function getFileExtension(doc: Document): string {
  const parts = doc.originalFileName.split('.');
  if (parts.length > 1) {
    return parts[parts.length - 1].toUpperCase();
  }
  const mimePart = doc.mimeType.split('/')[1];
  return (mimePart ?? 'FILE').toUpperCase();
}

function isCsvDocument(doc?: Document | null): boolean {
  if (!doc) return false;
  const ext = getFileExtension(doc).toLowerCase();
  const mime = (doc.mimeType || '').toLowerCase();
  return ext === 'csv' || mime === 'text/csv' || mime === 'application/csv';
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** i;
  return `${value >= 10 || i === 0 ? value.toFixed(0) : value.toFixed(2)} ${units[i]}`;
}

function shortenHash(hash: string): string {
  if (!hash || hash.length <= 16) return hash || '—';
  return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
}

function formatDateTime(value?: string): string {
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

async function computeFileSha256(file: File): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto?.subtle) {
    const buffer = await file.arrayBuffer();
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  // Fallback mô phỏng mã băm SHA-256 64 ký tự hex khi không có SubtleCrypto
  const seed = `${file.name}:${file.size}:${file.lastModified}`;
  let hex = '';
  for (let i = 0; i < 64; i++) {
    const code = seed.charCodeAt(i % seed.length) ^ (i * 17 + file.size);
    hex += (code & 0xf).toString(16);
  }
  return hex;
}

export default function DocumentsPage() {
  const router = useRouter();
  const toast = useToast();

  // Phạm vi hiển thị kho tài liệu (Mặc định: Tài liệu của tôi | Được chia sẻ với tôi | Admin: Quản trị toàn kho)
  const [vaultScope, setVaultScope] = useState<'mine' | 'shared' | 'all'>('mine');
  const [userRole, setUserRole] = useState<UserRole>('viewer');
  const isAdmin = userRole === 'admin';

  const {
    data: fetchedDocuments,
    loading,
    isMock,
    refetch,
  } = useApi<Document[]>('/documents', {
    params: { scope: vaultScope },
  });

  useEffect(() => {
    const syncRole = () => setUserRole(getAuthUser()?.role ?? 'viewer');
    syncRole();
    window.addEventListener(AUTH_CHANGE_EVENT, syncRole);
    const handleSync = () => void refetch();
    window.addEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, syncRole);
      window.removeEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
    };
  }, [refetch]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const paramScope = new URLSearchParams(window.location.search).get('scope');
    if (paramScope === 'shared' || paramScope === 'mine') {
      setVaultScope(paramScope);
    }
  }, []);

  // Quyền thao tác theo TỪNG tài liệu (mọi tài khoản đều có toàn quyền trên tài liệu của chính mình!)
  const canEditDoc = (doc?: Document | null) => {
    if (!doc) return false;
    return (
      doc.accessLevel === 'owner' ||
      doc.accessLevel === 'edit' ||
      doc.accessLevel === 'admin' ||
      Boolean(doc.isOwner)
    );
  };
  const canManageDoc = (doc?: Document | null) => {
    if (!doc) return false;
    return (
      doc.accessLevel === 'owner' ||
      doc.accessLevel === 'admin' ||
      Boolean(doc.isOwner) ||
      isAdmin
    );
  };

  // Modal Chia sẻ & Thanh Cảnh báo Toàn vẹn Hành động (khi vừa sửa file lệch SHA-256)
  const [shareDoc, setShareDoc] = useState<Document | null>(null);
  const [activeTamperAlert, setActiveTamperAlert] = useState<{
    documentId: string;
    title: string;
    incidentId?: string;
    incidentCode?: string;
    recoveryCode?: string;
  } | null>(null);
  const [alertActionLoading, setAlertActionLoading] = useState<'recover' | 'reseal' | null>(null);

  // Quản lý bổ sung/cập nhật cục bộ (upload mới, cách ly & đã xóa) trên nền dữ liệu từ API
  const [addedDocuments, setAddedDocuments] = useState<Document[]>([]);
  const [quarantinedIds, setQuarantinedIds] = useState<Record<string, boolean>>(
    {},
  );
  const [deletedIds, setDeletedIds] = useState<Record<string, boolean>>({});

  // State cho Modal Sửa tài liệu (2 tab gọn: Nội dung tệp | Thông tin tài liệu)
  const [editDoc, setEditDoc] = useState<Document | null>(null);
  const [editTab, setEditTab] = useState<'content' | 'info'>('info');
  const [editTitle, setEditTitle] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [editCategory, setEditCategory] = useState<DocumentCategory>('other');
  const [editDescription, setEditDescription] = useState('');
  const [editConfidential, setEditConfidential] = useState(false);
  const [editIsTextFile, setEditIsTextFile] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editOriginalContent, setEditOriginalContent] = useState('');
  const [editContentLoading, setEditContentLoading] = useState(false);
  const [editResealBaseline, setEditResealBaseline] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [openMenuDocId, setOpenMenuDocId] = useState<string | null>(null);

  useEffect(() => {
    if (!openMenuDocId) return;
    const closeMenu = () => setOpenMenuDocId(null);
    window.addEventListener('click', closeMenu);
    return () => window.removeEventListener('click', closeMenu);
  }, [openMenuDocId]);

  // State cho Thư mục thông minh, bộ lọc KPI & Tự động sắp xếp
  const [selectedFolder, setSelectedFolder] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | VaultStatus>('all');
  const [organizingAll, setOrganizingAll] = useState(false);
  const tableSectionRef = useRef<HTMLDivElement | null>(null);

  // State cho Modal xác nhận Xóa tài liệu (chỉ Admin)
  const [deleteTargetDoc, setDeleteTargetDoc] = useState<Document | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedHashId, setCopiedHashId] = useState<string | null>(null);
  const [selectedDoc, setSelectedDoc] = useState<Document | null>(null);
  const [overrideFolderPath, setOverrideFolderPath] = useState<string>('Tài liệu chung');
  const [savingFolder, setSavingFolder] = useState(false);
  const [aiActionLoading, setAiActionLoading] = useState<'classify' | 'invoice' | null>(null);

  // State cho File Content Viewer Modal
  const [previewDoc, setPreviewDoc] = useState<Document | null>(null);
  const [previewSource, setPreviewSource] = useState<SourceVersion>();
  const previewRequest = useRef<AbortController | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewKind, setPreviewKind] = useState<'pdf' | 'image' | 'text' | 'unsupported'>('unsupported');
  const [previewBlobUrl, setPreviewBlobUrl] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [copiedPreviewText, setCopiedPreviewText] = useState(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // State cho Upload Modal
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const documents = useMemo(() => {
    const merged = [...addedDocuments, ...(fetchedDocuments ?? [])].filter(
      (doc) => !deletedIds[doc._id],
    );
    return merged.map((doc) =>
      quarantinedIds[doc._id]
        ? {
            ...doc,
            integrityStatus: 'tampered' as const,
            healthScore: Math.min(doc.healthScore, 25),
            healthStatus: 'critical' as const,
            updatedAt: new Date().toISOString(),
            metadata: {
              ...(doc.metadata ?? {}),
              vaultStatus: 'quarantined',
            },
          }
        : doc,
    );
  }, [addedDocuments, fetchedDocuments, quarantinedIds, deletedIds]);

  const folderSummary = useMemo(() => {
    const counts = new Map<string, number>();
    for (const doc of documents) {
      const folder = doc.folderPath?.trim() || 'Tài liệu chung';
      counts.set(folder, (counts.get(folder) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => {
        if (a.name === 'Tài liệu chung') return 1;
        if (b.name === 'Tài liệu chung') return -1;
        return b.count - a.count;
      });
  }, [documents]);

  const displayedDocuments = useMemo(() => {
    if (selectedFolder === 'all') return documents;
    return documents.filter(
      (doc) => (doc.folderPath?.trim() || 'Tài liệu chung') === selectedFolder,
    );
  }, [documents, selectedFolder]);

  const statusFilteredDocs = useMemo(() => {
    if (statusFilter === 'all') return displayedDocuments;
    return displayedDocuments.filter((doc) => getVaultStatus(doc) === statusFilter);
  }, [displayedDocuments, statusFilter]);

  const handleSelectStatusCard = (target: 'all' | VaultStatus) => {
    if (target === 'all') {
      setStatusFilter('all');
      setSelectedFolder('all');
    } else {
      setStatusFilter((prev) => (prev === target ? 'all' : target));
    }
    window.requestAnimationFrame(() => {
      tableSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  const handleOrganizeAll = async () => {
    if (organizingAll) return;
    setOrganizingAll(true);
    try {
      const res = await apiClient.post<{
        totalProcessed?: number;
        updatedCount?: number;
        folderCounts?: Record<string, number>;
      }>(
        '/documents/organize-all',
        { triggerSource: 'manual' },
        { timeoutMs: 60_000, mockFallback: false },
      );
      await refetch();
      const total = res.data?.totalProcessed ?? documents.length;
      const folderNum = Object.keys(res.data?.folderCounts ?? {}).length;
      const msg = `Đã tự động phân loại và sắp xếp ${total} tài liệu vào ${folderNum} thư mục gọn gàng.`;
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

  const vaultStats = useMemo(() => {
    let verified = 0;
    let quarantined = 0;
    let pendingScan = 0;

    for (const doc of documents) {
      const st = getVaultStatus(doc);
      if (st === 'verified') verified += 1;
      else if (st === 'quarantined') quarantined += 1;
      else pendingScan += 1;
    }

    return {
      total: documents.length,
      verified,
      quarantined,
      pendingScan,
    };
  }, [documents]);

  const handleCopyHash = async (doc: Document) => {
    try {
      await navigator.clipboard.writeText(doc.fileHash);
      setCopiedHashId(doc._id);
      toast.success('Đã sao chép mã SHA-256', doc.originalFileName);
      setTimeout(() => {
        setCopiedHashId((current) => (current === doc._id ? null : current));
      }, 1800);
    } catch {
      toast.warning(
        'Không thể truy cập clipboard tự động',
        `Mã SHA-256: ${shortenHash(doc.fileHash)}`,
      );
      setBanner({
        type: 'warning',
        text: `Không thể truy cập clipboard tự động. Mã SHA-256: ${doc.fileHash}`,
      });
    }
  };

  // Giải phóng Object URL khi đóng modal xem nội dung file
  useEffect(() => {
    return () => {
      if (previewBlobUrl) {
        URL.revokeObjectURL(previewBlobUrl);
      }
    };
  }, [previewBlobUrl]);

  useEffect(() => () => previewRequest.current?.abort(), []);

  const closePreviewModal = () => {
    previewRequest.current?.abort();
    previewRequest.current = null;
    setPreviewBlobUrl(null);
    setPreviewSource(undefined);
    const url = new URL(window.location.href);
    if (url.searchParams.has('preview')) {
      url.searchParams.delete('preview');
      url.searchParams.delete('version');
      url.searchParams.delete('hash');
      window.history.replaceState(null, '', url);
    }
    setPreviewDoc(null);
    setPreviewText('');
    setPreviewError(null);
    setCopiedPreviewText(false);
  };

  const detectPreviewKind = useCallback((doc: Document): 'pdf' | 'image' | 'text' | 'unsupported' => {
    const mime = (doc.mimeType || '').toLowerCase();
    const ext = getFileExtension(doc).toLowerCase();
    if (mime === 'application/pdf' || ext === 'pdf') return 'pdf';
    if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'].includes(ext)) {
      return 'image';
    }
    if (
      mime.startsWith('text/') ||
      mime === 'application/json' ||
      mime === 'application/xml' ||
      ['txt', 'md', 'json', 'csv', 'xml', 'log', 'yaml', 'yml', 'html', 'css', 'js', 'ts'].includes(ext)
    ) {
      return 'text';
    }
    return 'unsupported';
  }, []);

  const handleOpenPreview = useCallback(async (doc: Document, source?: SourceVersion) => {
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setPreviewBlobUrl(null);
    setPreviewSource(source);
    setPreviewDoc(doc);
    setPreviewError(null);
    setPreviewText('');
    setCopiedPreviewText(false);

    const kind = detectPreviewKind(doc);
    setPreviewKind(kind);

    if (kind === 'unsupported') {
      setPreviewLoading(false);
      return;
    }

    setPreviewLoading(true);
    try {
      const apiBase = getApiBaseUrl();
      const token = getAuthToken();

      const res = await fetch(`${apiBase}/api/documents/${doc._id}/content`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });

      if (!res.ok) {
        if (res.status === 404) {
          throw new Error(
            source ? 'Không tìm thấy tệp hiện tại của nguồn trích dẫn.' :
              'Tệp vật lý chưa được lưu trên đĩa (tài liệu mẫu/metadata). Hãy tải lên tệp mới để xem nội dung trực tiếp.',
          );
        }
        throw new Error(`Không thể tải nội dung tệp (HTTP ${res.status}).`);
      }

      if (kind === 'text') {
        const rawText = await res.text();
        if (controller.signal.aborted) return;
        let displayText = rawText;
        if (getFileExtension(doc).toLowerCase() === 'json') {
          try {
            displayText = JSON.stringify(JSON.parse(rawText), null, 2);
          } catch {
            // Giữ nguyên text gốc nếu JSON không chuẩn
          }
        }
        setPreviewText(
          displayText.length > 200_000
            ? `${displayText.slice(0, 200_000)}\n\n... [Đã rút gọn nội dung vượt quá 200KB — vui lòng tải xuống để xem đầy đủ]`
            : displayText,
        );
      } else {
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        const typedBlob =
          kind === 'pdf' && blob.type !== 'application/pdf'
            ? new Blob([blob], { type: 'application/pdf' })
            : blob;
        const url = URL.createObjectURL(typedBlob);
        setPreviewBlobUrl(url);
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setPreviewError(
        err instanceof Error ? err.message : 'Không thể đọc nội dung tệp.',
      );
    } finally {
      if (!controller.signal.aborted) setPreviewLoading(false);
    }
  }, [detectPreviewKind]);

  const handleCitationError = useCallback((message: string) => {
    setBanner({ type: 'error', text: message });
  }, []);

  const canAskAI = (document: Document) =>
    isDocumentId(document._id) && canChatWithDocument(document, getAuthUser()?._id) && isChatDocumentReady(document);

  const handleDownload = async (doc: Document) => {
    const apiBase = getApiBaseUrl();

    try {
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
      toast.success('Đã tải xuống tài liệu', doc.originalFileName);
    } catch (err) {
      toast.error(
        'Tải xuống thất bại',
        err instanceof Error ? err.message : 'Tệp vật lý không tồn tại.',
      );
    }
  };

  const handleOpenEdit = async (doc: Document) => {
    if (!canEditDoc(doc)) {
      toast.warning('Chỉ xem', 'Bạn chỉ có quyền xem tài liệu được chia sẻ này.');
      return;
    }
    setEditDoc(doc);
    setEditTitle(doc.title);
    setEditDepartment(doc.department || '');
    setEditCategory(doc.category || 'other');
    setEditDescription(doc.description || '');
    setEditConfidential(Boolean(doc.isConfidential));

    const isText = detectPreviewKind(doc) === 'text';
    setEditIsTextFile(isText);
    setEditTab(isText ? 'content' : 'info');
    setEditContent('');
    setEditOriginalContent('');
    setEditResealBaseline(false);

    if (isText) {
      setEditContentLoading(true);
      try {
        const apiBase = getApiBaseUrl();
        const token = getAuthToken();
        const res = await fetch(`${apiBase}/api/documents/${doc._id}/content`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
          const text = await res.text();
          setEditContent(text);
          setEditOriginalContent(text);
        }
      } catch {
        // Không chặn sửa metadata nếu tệp vật lý chưa tồn tại
      } finally {
        setEditContentLoading(false);
      }
    }
  };

  const handleQuickRecover = async (documentId: string, title: string) => {
    setAlertActionLoading('recover');
    try {
      const res = await apiClient.post<{ recoveryCode?: string; message?: string }>(
        `/documents/${documentId}/recover`,
        { reason: `Khôi phục bản gốc 1-Click từ Kho tài liệu cho "${title}"` },
      );
      setQuarantinedIds((prev) => {
        const next = { ...prev };
        delete next[documentId];
        return next;
      });
      setActiveTamperAlert((prev) => (prev?.documentId === documentId ? null : prev));
      await refetch();
      emitDataSync('document-recovered');
      toast.success(
        'Khôi phục bản gốc thành công',
        `"${title}" đã trở về nguyên vẹn SHA-256 (${res.data?.recoveryCode ?? 'Safe Recovery'}) và tự động đóng sự cố.`,
      );
      setBanner({
        type: 'success',
        text: `Đã khôi phục bản gốc sạch cho "${title}" — Sự cố liên quan đã tự động đóng và chuông cảnh báo đã cập nhật.`,
      });
    } catch (err) {
      toast.error('Khôi phục thất bại', normalizeApiError(err));
    } finally {
      setAlertActionLoading(null);
    }
  };

  const handleQuickReseal = async (documentId: string, title: string) => {
    setAlertActionLoading('reseal');
    try {
      const res = await apiClient.post<{ version?: number; message?: string }>(
        `/documents/${documentId}/reseal`,
        { reason: `Chấp nhận thay đổi và niêm phong lại SHA-256 cho "${title}"` },
      );
      setQuarantinedIds((prev) => {
        const next = { ...prev };
        delete next[documentId];
        return next;
      });
      setActiveTamperAlert((prev) => (prev?.documentId === documentId ? null : prev));
      await refetch();
      emitDataSync('document-resealed');
      toast.success(
        `Đã niêm phong bản gốc v${res.data?.version ?? ''}`,
        `Đã chấp nhận nội dung mới của "${title}" và tự động đóng sự cố cảnh báo.`,
      );
      setBanner({
        type: 'success',
        text: `Đã chấp nhận thay đổi & niêm phong SHA-256 v${res.data?.version ?? ''} cho "${title}".`,
      });
    } catch (err) {
      toast.error('Niêm phong thất bại', normalizeApiError(err));
    } finally {
      setAlertActionLoading(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDoc || !canEditDoc(editDoc)) return;
    setEditSaving(true);
    try {
      const payload: Record<string, unknown> = {
        title: editTitle.trim(),
        department: editDepartment.trim(),
        category: editCategory,
        description: editDescription.trim(),
        ...(canManageDoc(editDoc) ? { isConfidential: editConfidential } : {}),
      };
      const contentModified = editContent !== editOriginalContent;
      if (
        editIsTextFile &&
        !editContentLoading &&
        (contentModified || editResealBaseline)
      ) {
        payload.content = editContent;
        payload.resealBaseline = editResealBaseline;
      }

      const res = await apiClient.patch<
        Document & {
          alertTriggered?: boolean;
          incidentId?: string;
          incidentCode?: string;
          recoveryCode?: string;
        }
      >(`/documents/${editDoc._id}`, payload, {
        mockFallback: false,
        timeoutMs: 30_000,
      });
      await refetch();
      emitDataSync(res.data?.alertTriggered ? 'document-tampered' : 'document-updated');

      if (res.data?.alertTriggered) {
        const inc = res.data.incidentCode ?? 'INC-NEW';
        setActiveTamperAlert({
          documentId: editDoc._id,
          title: editTitle.trim() || editDoc.title,
          incidentId: res.data.incidentId,
          incidentCode: inc,
          recoveryCode: res.data.recoveryCode,
        });
        toast.warning(
          `Cảnh báo sai lệch SHA-256 (${inc})`,
          `Sự cố đã mở ở Chuông cảnh báo & Trung tâm Sự cố, đồng thời chuẩn bị sẵn điểm khôi phục bản gốc.`,
        );
      } else {
        toast.success(
          'Đã cập nhật tài liệu',
          editResealBaseline
            ? `Đã niêm phong bản gốc SHA-256 mới cho "${editTitle}".`
            : `Đã cập nhật thông tin "${editTitle}".`,
        );
        setBanner({
          type: 'success',
          text: `Đã cập nhật tài liệu "${editTitle}" thành công.`,
        });
      }
      setEditDoc(null);
      setSelectedDoc(null);
      if (previewDoc?._id === editDoc._id) {
        closePreviewModal();
      }
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Cập nhật thất bại', msg);
      setBanner({ type: 'error', text: msg });
    } finally {
      setEditSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTargetDoc || !canManageDoc(deleteTargetDoc)) return;
    setDeleting(true);
    try {
      await apiClient.delete(`/documents/${deleteTargetDoc._id}`, {
        mockFallback: false,
      });
      setDeletedIds((prev) => ({ ...prev, [deleteTargetDoc._id]: true }));
      toast.success('Đã xóa tài liệu', `"${deleteTargetDoc.title}" đã được gỡ khỏi kho hoạt động.`);
      setBanner({
        type: 'warning',
        text: `Đã xóa tài liệu "${deleteTargetDoc.title}" khỏi Kho tài liệu.`,
      });
      if (selectedDoc?._id === deleteTargetDoc._id) setSelectedDoc(null);
      if (previewDoc?._id === deleteTargetDoc._id) closePreviewModal();
      setDeleteTargetDoc(null);
      await refetch();
      emitDataSync('document-deleted');
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Xóa tài liệu thất bại', msg);
      setBanner({ type: 'error', text: msg });
    } finally {
      setDeleting(false);
    }
  };

  const handleQuarantine = async (doc: Document) => {
    setQuarantinedIds((prev) => ({ ...prev, [doc._id]: true }));
    try {
      await apiClient.patch(`/documents/${doc._id}/health`, {
        integrityStatus: 'tampered',
        healthScore: 25,
      });
      await refetch();
      emitDataSync('document-quarantined');
    } catch (err) {
      toast.error('Không thể cách ly', normalizeApiError(err));
      return;
    }

    toast.warning(
      'Đã cách ly tài liệu',
      `"${doc.title}" đã được chuyển vào vùng kiểm dịch và lập sự cố bảo mật.`,
    );
    setBanner({
      type: 'warning',
      text: `Đã cách ly tài liệu "${doc.title}" vào vùng kiểm dịch (Quarantined).`,
    });
  };

  const handleOpenDetail = (doc: Document) => {
    setSelectedDoc(doc);
    setOverrideFolderPath(doc.folderPath?.trim() || 'Tài liệu chung');
  };

  const handleUpdateFolder = async (doc: Document) => {
    const targetFolder = overrideFolderPath.trim();
    if (!targetFolder || savingFolder || !canEditDoc(doc)) return;
    setSavingFolder(true);
    try {
      const currentFolder = doc.folderPath?.trim() || 'Tài liệu chung';
      const approveReview = Boolean(
        isNeedsClassificationReview(doc) && targetFolder === currentFolder,
      );
      const res = await apiClient.patch<Document>(
        `/documents/${doc._id}/folder`,
        { folderPath: targetFolder, approveReview },
        { mockFallback: false },
      );
      const updatedDoc = res.data;
      setSelectedDoc(updatedDoc);
      setOverrideFolderPath(updatedDoc.folderPath?.trim() || targetFolder);
      setAddedDocuments((prev) =>
        prev.map((item) => (item._id === doc._id ? updatedDoc : item)),
      );
      await refetch();
      emitDataSync('folder-updated');
      toast.success(
        approveReview ? 'Đã duyệt phân loại thư mục' : 'Đã cập nhật thư mục tài liệu',
        `"${doc.title}" → ${updatedDoc.folderPath || targetFolder}`,
      );
      setBanner({
        type: 'success',
        text: approveReview
          ? `Đã xác nhận phân loại AI cho "${doc.title}" tại thư mục "${updatedDoc.folderPath || targetFolder}".`
          : `Đã chuyển "${doc.title}" sang thư mục "${updatedDoc.folderPath || targetFolder}".`,
      });
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Không thể cập nhật thư mục', msg);
      setBanner({ type: 'error', text: msg });
    } finally {
      setSavingFolder(false);
    }
  };

  const handleRunPdfIntelligence = async (
    doc: Document,
    mode: 'classify' | 'invoice',
  ) => {
    setAiActionLoading(mode);
    try {
      const endpoint =
        mode === 'classify' ? '/documents/pdf-classify' : '/documents/invoice-audit';
      const res = await apiClient.post<Record<string, unknown>>(
        endpoint,
        { documentId: doc._id },
        { timeoutMs: 30_000 },
      );
      const data = res.data;
      await refetch();
      setSelectedDoc(null);

      if (mode === 'classify') {
        const msg = `Chuẩn hóa thành "${String(data?.standardizedFileName ?? doc.originalFileName)}" (${String(data?.docType ?? 'PDF')})${data?.needsReview ? ' — Đã lập Incident cần rà soát' : ''}.`;
        toast.success('Đã phân loại & chuẩn hóa tên PDF AI', msg);
        setBanner({
          type: data?.needsReview ? 'warning' : 'success',
          text: msg,
        });
      } else {
        const amount = Number(data?.totalAmount ?? 0).toLocaleString('vi-VN');
        const msg = data?.isSuspicious
          ? `Cảnh báo hóa đơn rủi ro từ ${String(data?.supplierName ?? 'NCC')} (${amount} VNĐ): ${String(data?.suspicionReason ?? '')}`
          : `Đã nhập sổ hóa đơn ${String(data?.supplierName ?? 'NCC')} — ${amount} VNĐ vào Audit Logs.`;
        if (data?.isSuspicious) {
          toast.warning('Phát hiện hóa đơn rủi ro', msg);
        } else {
          toast.success('Kiểm toán hóa đơn thành công', msg);
        }
        setBanner({
          type: data?.isSuspicious ? 'warning' : 'success',
          text: msg,
        });
      }
    } catch (error) {
      const msg = normalizeApiError(error);
      toast.error('Không thể chạy AI PDF', msg);
      setBanner({ type: 'error', text: msg });
    } finally {
      setAiActionLoading(null);
    }
  };

  const resetUploadModal = () => {
    setSelectedFile(null);
    setDocTitle('');
    setDocDepartment('An toàn thông tin');
    setDocCategory('contract');
    setDocConfidential(false);
    setScanStage('idle');
    setComputedHash('');
    setSimulatedRiskScore(null);
    setUploading(false);
  };

  const startFileAnalysis = async (file: File) => {
    setSelectedFile(file);
    if (!docTitle) {
      setDocTitle(file.name.replace(/\.[^/.]+$/, ''));
    }

    setScanStage('hashing');
    const hash = await computeFileSha256(file);
    setComputedHash(hash);

    setScanStage('scanning');
    await new Promise((resolve) => setTimeout(resolve, 650));

    // Tính điểm rủi ro mô phỏng dựa trên kích thước tệp & phân loại bảo mật
    const risk = file.size === 0 ? 85 : docConfidential ? 18 : 6;
    setSimulatedRiskScore(risk);
    setScanStage('done');
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void startFileAnalysis(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void startFileAnalysis(file);
    }
  };

  const handleConfirmUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) return;

    setUploading(true);
    const now = new Date().toISOString();
    const riskScore = simulatedRiskScore ?? 8;
    const healthScore = Math.max(0, 100 - riskScore);
    const isEmpty = selectedFile.size === 0;
    const vaultStatus: VaultStatus = isEmpty
      ? 'quarantined'
      : riskScore <= 20
        ? 'verified'
        : 'pending_scan';

    const newDocument: Document = {
      _id: `doc_${Date.now()}`,
      title: docTitle.trim() || selectedFile.name,
      description: 'Tài liệu được tải lên và băm SHA-256 qua Document Vault.',
      originalFileName: selectedFile.name,
      filePath: `/storage/documents/${Date.now()}_${selectedFile.name}`,
      backupFilePath: `/storage/backups/${Date.now()}_${selectedFile.name}.backup`,
      backupHash: computedHash,
      mimeType: selectedFile.type || 'application/octet-stream',
      fileSize: selectedFile.size,
      fileHash: computedHash,
      category: docCategory,
      department: docDepartment,
      status: 'active',
      isConfidential: docConfidential,
      healthScore,
      healthStatus:
        healthScore >= 80 ? 'healthy' : healthScore >= 50 ? 'warning' : 'critical',
      healthDeductions: isEmpty
        ? [
            {
              rule: 'EMPTY_FILE',
              reason: 'Tệp tải lên rỗng (0 bytes)',
              pointsDeducted: 50,
              detectedAt: now,
            },
          ]
        : [],
      integrityStatus: isEmpty ? 'tampered' : 'intact',
      lastIntegrityCheckAt: now,
      lastHealthScanAt: now,
      isMissing: false,
      isDuplicate: false,
      duplicateCount: 0,
      requiredAppendices: [],
      attachedAppendices: [],
      missingAppendices: [],
      hasMissingAppendix: false,
      currentVersion: 1,
      renewalRemindersSent: { day30: false, day15: false, day7: false },
      tags: docConfidential ? ['confidential', 'vault'] : ['vault'],
      metadata: { vaultStatus },
      createdAt: now,
      updatedAt: now,
    };

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      formData.append('title', newDocument.title);
      formData.append('department', newDocument.department);
      formData.append('category', newDocument.category);
      formData.append('isConfidential', String(newDocument.isConfidential));

      const res = await apiClient.upload<Document>('/documents', formData, {
        mockFallback: false,
      });
      setVaultScope('mine');
      setAddedDocuments((prev) => [res.data, ...prev]);
      emitDataSync('document-uploaded');
      toast.success(
        'Tải lên & xác thực SHA-256 thành công',
        newDocument.originalFileName,
      );
      setBanner({
        type: 'success',
        text: `Đã tải lên "${newDocument.originalFileName}" vào mục Tài liệu của tôi (Riêng tư) và tự động phân loại thư mục.`,
      });
      setUploadModalOpen(false);
      resetUploadModal();
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Upload tài liệu thất bại', msg);
      setBanner({
        type: 'error',
        text: msg,
      });
      setUploading(false);
    }
  };

  const columns: DataTableColumn<Document>[] = [
    {
      key: 'originalFileName',
      header: 'Tài liệu',
      render: (doc) => {
        const folderName = doc.folderPath?.trim() || 'Tài liệu chung';
        const folderTheme = getFolderTheme(folderName);
        const needsReview = isNeedsClassificationReview(doc);
        const aiConfidence = getAiConfidencePercent(doc);
        return (
          <button
            type="button"
            onClick={() => void handleOpenPreview(doc)}
            title="Bấm để xem nội dung tệp"
            className="group flex items-center gap-3 min-w-[200px] max-w-[360px] text-left cursor-pointer"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E6EEF6] dark:bg-[#222D3D] text-[#36537E] dark:text-[#8FB3E6] group-hover:bg-[#D8E5F2] dark:group-hover:bg-[#2B394F] transition-colors">
              {doc.isConfidential ? (
                <FileLock2 className="h-4.5 w-4.5" />
              ) : isCsvDocument(doc) ? (
                <Table2 className="h-4.5 w-4.5" />
              ) : (
                <FileText className="h-4.5 w-4.5" />
              )}
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-[14.5px] font-semibold text-[#24231F] dark:text-[#EAE8E3] group-hover:text-[#36537E] dark:group-hover:text-[#8FB3E6] group-hover:underline underline-offset-4 transition-colors max-w-[220px] xl:max-w-[270px]">
                  {doc.title}
                </p>
                {doc.isOwner === false ? (
                  <span
                    title={`Được chia sẻ bởi ${doc.ownerEmail || 'chủ sở hữu'}`}
                    className={[
                      'inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 text-[10.5px] font-semibold',
                      doc.accessLevel === 'edit'
                        ? 'bg-[#E6F2EC] dark:bg-[#1E332A] border-[#C2DFD0] dark:border-[#2E4D40] text-[#21634A] dark:text-[#86CFAF]'
                        : 'bg-[#E6EEF6] dark:bg-[#222D3D] border-[#C6D6E8] dark:border-[#33445C] text-[#2E4A73] dark:text-[#96B8E5]',
                    ].join(' ')}
                  >
                    <Users className="mr-0.5 h-3 w-3" />
                    {doc.accessLevel === 'edit' ? 'Được chia sẻ · Sửa' : 'Được chia sẻ · Xem'}
                  </span>
                ) : doc.visibility === 'shared_org' ? (
                  <span
                    title="Đang chia sẻ toàn tổ chức (mọi tài khoản được chỉ xem)"
                    className="inline-flex shrink-0 items-center rounded-md bg-[#E6F2EC] dark:bg-[#1E332A] border border-[#C2DFD0] dark:border-[#2E4D40] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#21634A] dark:text-[#86CFAF]"
                  >
                    <Globe className="mr-0.5 h-3 w-3" />
                    Toàn tổ chức
                  </span>
                ) : (doc.sharedWith?.length ?? 0) > 0 ? (
                  <span
                    title={`Đã chia sẻ với ${doc.sharedWith?.length} người`}
                    className="inline-flex shrink-0 items-center rounded-md bg-[#E6EEF6] dark:bg-[#222D3D] border border-[#C6D6E8] dark:border-[#33445C] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#2E4A73] dark:text-[#96B8E5]"
                  >
                    <Users className="mr-0.5 h-3 w-3" />
                    Chia sẻ ({doc.sharedWith?.length})
                  </span>
                ) : (
                  <span
                    title="Tài liệu riêng tư — chỉ bạn nhìn thấy cho tới khi bạn bấm Chia sẻ"
                    className="inline-flex shrink-0 items-center rounded-md bg-[#EAE7E0] dark:bg-[#2A2D33] border border-[#D8D4CA] dark:border-[#3D424D] px-1.5 py-0.5 text-[10.5px] font-medium text-[#57534E] dark:text-[#A8A49B]"
                  >
                    <Lock className="mr-0.5 h-2.5 w-2.5" />
                    Riêng tư
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B665E] dark:text-[#969288]">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${folderTheme.badgeBg} ${folderTheme.badgeText}`}
                >
                  <FolderOpen className="h-3 w-3 shrink-0" />
                  {folderName}
                </span>
                {needsReview && (
                  <span
                    title="Độ tin cậy phân loại tự động thấp — cần bạn xem và xác nhận thư mục"
                    className="inline-flex items-center gap-1 rounded-md border border-[#E6D4B2] dark:border-[#4F402A] bg-[#F7EFE0] dark:bg-[#332A1D] px-2 py-0.5 text-[11px] font-semibold text-[#8F5312] dark:text-[#E2B474]"
                  >
                    <Sparkles className="h-3 w-3 shrink-0" />
                    Chờ duyệt thư mục
                    {aiConfidence !== null ? ` · ${aiConfidence}%` : ''}
                  </span>
                )}
                <span className="font-mono font-medium">
                  {getFileExtension(doc)} • {formatBytes(doc.fileSize)}
                </span>
                <span>• v{doc.currentVersion}</span>
              </div>
            </div>
          </button>
        );
      },
    },
    {
      key: 'vaultStatus',
      header: 'Trạng thái',
      render: (doc) => {
        const vaultStatus = getVaultStatus(doc);
        const meta = VAULT_STATUS_META[vaultStatus];
        const statusText =
          vaultStatus === 'verified'
            ? 'Đã xác minh'
            : vaultStatus === 'quarantined'
              ? 'Đã cách ly'
              : 'Cần rà soát';
        return (
          <div className="flex flex-col items-start gap-1 whitespace-nowrap">
            <Badge
              status={meta.badgeStatus}
              showDot
              pulse={vaultStatus === 'quarantined'}
            >
              {statusText}
            </Badge>
            <span className="font-mono text-xs text-[#6B665E] dark:text-[#969288] tabular-nums">
              Điểm an toàn: {doc.healthScore}/100
            </span>
          </div>
        );
      },
    },
    {
      key: 'updatedAt',
      header: 'Cập nhật',
      render: (doc) => (
        <span className="font-mono text-[13px] text-[#57534E] dark:text-[#A8A49B] whitespace-nowrap">
          {formatDateTime(doc.updatedAt)}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      render: (doc, rowIndex) => {
        const isQuarantined = getVaultStatus(doc) === 'quarantined';
        const isMenuOpen = openMenuDocId === doc._id;
        const rowCanEdit = canEditDoc(doc);
        const rowCanManage = canManageDoc(doc);
        const needsReview = isNeedsClassificationReview(doc);
        const openUpward =
          statusFilteredDocs.length > 2 &&
          rowIndex >= statusFilteredDocs.length - 2;
        return (
          <div className="relative flex items-center justify-end gap-1 whitespace-nowrap">
            <Button
              variant="primary"
              size="sm"
              onClick={() => void handleOpenPreview(doc)}
              title="Xem trực tiếp nội dung tệp"
              leftIcon={<FileSearch className="h-3.5 w-3.5" />}
            >
              Xem
            </Button>
            {rowCanEdit && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleOpenEdit(doc)}
                title="Sửa thông tin & nội dung tệp"
                leftIcon={<Pencil className="h-3.5 w-3.5" />}
              >
                Sửa
              </Button>
            )}
            {rowCanManage && (
              <button
                type="button"
                onClick={() => setShareDoc(doc)}
                title="Chia sẻ tài liệu cho người khác"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4D0C5] dark:border-[#3D434F] bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#36537E] dark:text-[#8FB3E6] hover:bg-[#E6EEF6] dark:hover:bg-[#242E3E] transition-colors cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" />
              </button>
            )}
            <div className="relative">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenMenuDocId(isMenuOpen ? null : doc._id);
                }}
                aria-label={`Thêm thao tác cho ${doc.title}`}
                aria-expanded={isMenuOpen}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#D4D0C5] dark:border-[#3D434F] bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#57534E] dark:text-[#C5C2B9] hover:bg-[#EFECE5] dark:hover:bg-[#343943] transition-colors cursor-pointer"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {isMenuOpen && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className={[
                    'absolute right-0 z-30 w-56 overflow-hidden rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#FAF9F5] dark:bg-[#23262C] p-1.5 shadow-xl text-left',
                    openUpward ? 'bottom-9' : 'top-9',
                  ].join(' ')}
                >
                  {needsReview && rowCanEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        handleOpenDetail(doc);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#8F5312] dark:text-[#E2B474] hover:bg-[#F7EFE0] dark:hover:bg-[#332A1D] cursor-pointer"
                    >
                      <Sparkles className="h-4 w-4" />
                      Duyệt thư mục
                    </button>
                  )}
                  {!needsReview && rowCanEdit && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        handleOpenDetail(doc);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#36537E] dark:text-[#8FB3E6] hover:bg-[#E6EEF6] dark:hover:bg-[#242E3E] cursor-pointer"
                    >
                      <FolderOpen className="h-4 w-4" />
                      Đổi / Duyệt thư mục
                    </button>
                  )}
                  {rowCanManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        setShareDoc(doc);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#36537E] dark:text-[#8FB3E6] hover:bg-[#E6EEF6] dark:hover:bg-[#242E3E] cursor-pointer"
                    >
                      <Share2 className="h-4 w-4" />
                      Chia sẻ &amp; Phân quyền
                    </button>
                  )}
                  {isQuarantined && rowCanManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        void handleQuickRecover(doc._id, doc.title);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#21634A] dark:text-[#86CFAF] hover:bg-[#E6F2EC] dark:hover:bg-[#1E332A] cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" />
                      Khôi phục bản gốc 1-Click
                    </button>
                  )}
                  {isQuarantined && rowCanManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        void handleQuickReseal(doc._id, doc.title);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#36537E] dark:text-[#8FB3E6] hover:bg-[#E6EEF6] dark:hover:bg-[#242E3E] cursor-pointer"
                    >
                      <ShieldCheck className="h-4 w-4" />
                      Chấp nhận &amp; Niêm phong v+1
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuDocId(null);
                      handleOpenDetail(doc);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#24231F] dark:text-[#E6E4DF] hover:bg-[#EFECE5] dark:hover:bg-[#2F343D] cursor-pointer"
                  >
                    <Eye className="h-4 w-4 text-[#6B665E]" />
                    Chi tiết &amp; Mã SHA-256
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuDocId(null);
                      void handleCopyHash(doc);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#24231F] dark:text-[#E6E4DF] hover:bg-[#EFECE5] dark:hover:bg-[#2F343D] cursor-pointer"
                  >
                    <Copy className="h-4 w-4 text-[#6B665E]" />
                    Sao chép SHA-256
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenMenuDocId(null);
                      void handleDownload(doc);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#24231F] dark:text-[#E6E4DF] hover:bg-[#EFECE5] dark:hover:bg-[#2F343D] cursor-pointer"
                  >
                    <Download className="h-4 w-4 text-[#6B665E]" />
                    Tải xuống tệp
                  </button>
                  {rowCanManage && (
                    <button
                      type="button"
                      disabled={isQuarantined}
                      onClick={() => {
                        setOpenMenuDocId(null);
                        void handleQuarantine(doc);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#8F5312] dark:text-[#E2B474] hover:bg-[#F7EFE0] dark:hover:bg-[#332A1D] disabled:opacity-45 cursor-pointer"
                    >
                      <ShieldAlert className="h-4 w-4" />
                      {isQuarantined ? 'Đã cách ly' : 'Cách ly kiểm dịch'}
                    </button>
                  )}
                  {rowCanManage && (
                    <div className="my-1 border-t border-[#E5E2D9] dark:border-[#323741]" />
                  )}
                  {rowCanManage && (
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuDocId(null);
                        setDeleteTargetDoc(doc);
                      }}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#9E3542] dark:text-[#E2939D] hover:bg-[#F7E7E9] dark:hover:bg-[#362125] cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                      Xóa tài liệu
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      },
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      <Suspense fallback={null}>
        <CitationPreviewRoute documents={isMock ? null : fetchedDocuments} loading={loading}
          onOpen={handleOpenPreview} onError={handleCitationError} />
      </Suspense>
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-[#24231F] dark:text-[#EAE8E3]">
              Kho tài liệu
            </h1>
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide ${ROLE_COLORS[userRole]}`}
            >
              {ROLE_LABELS[userRole]}
            </span>
          </div>
          <p className="mt-1.5 text-[14.5px] text-[#57534E] dark:text-[#A8A49B]">
            Tài liệu mặc định riêng tư — chỉ người được bạn chia sẻ mới có thể xem hoặc chỉnh sửa.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
            loading={organizingAll}
            onClick={() => void handleOrganizeAll()}
            leftIcon={<FolderKanban className="h-4 w-4 text-[#36537E] dark:text-[#8FB3E6]" />}
          >
            {organizingAll ? 'Đang sắp xếp...' : 'Tự động sắp xếp'}
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => {
              resetUploadModal();
              setUploadModalOpen(true);
            }}
            leftIcon={<Upload className="h-4 w-4" />}
          >
            Tải tài liệu lên
          </Button>
        </div>
      </div>

      {/* Scope Tabs: Tài liệu của tôi | Được chia sẻ với tôi | (Admin) Quản trị toàn kho */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DCD8CE] dark:border-[#2F343D] pb-3">
        <div
          role="tablist"
          aria-label="Phạm vi kho tài liệu"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-[#EAE7E0] dark:bg-[#1A1C20] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={vaultScope === 'mine'}
            onClick={() => {
              setVaultScope('mine');
              setAddedDocuments([]);
              setSelectedFolder('all');
              setStatusFilter('all');
            }}
            className={[
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all cursor-pointer',
              vaultScope === 'mine'
                ? 'bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F] dark:hover:text-[#EAE8E3]',
            ].join(' ')}
          >
            <Lock className="h-3.5 w-3.5 text-[#36537E] dark:text-[#8FB3E6]" />
            Tài liệu của tôi
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={vaultScope === 'shared'}
            onClick={() => {
              setVaultScope('shared');
              setAddedDocuments([]);
              setSelectedFolder('all');
              setStatusFilter('all');
            }}
            className={[
              'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all cursor-pointer',
              vaultScope === 'shared'
                ? 'bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F] dark:hover:text-[#EAE8E3]',
            ].join(' ')}
          >
            <Users className="h-3.5 w-3.5 text-[#21634A] dark:text-[#86CFAF]" />
            Được chia sẻ với tôi
          </button>

          {isAdmin && (
            <button
              type="button"
              role="tab"
              aria-selected={vaultScope === 'all'}
              onClick={() => {
                setVaultScope('all');
                setAddedDocuments([]);
                setSelectedFolder('all');
                setStatusFilter('all');
              }}
              className={[
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all cursor-pointer',
                vaultScope === 'all'
                  ? 'bg-[#FAF9F5] dark:bg-[#2A2E36] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                  : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F] dark:hover:text-[#EAE8E3]',
              ].join(' ')}
            >
              <Globe className="h-3.5 w-3.5 text-[#8F5312] dark:text-[#E2B474]" />
              Quản trị toàn kho
            </button>
          )}
        </div>

        <span className="text-xs text-[#6B665E] dark:text-[#969288]">
          {vaultScope === 'mine'
            ? 'Chỉ hiển thị các tệp do bạn sở hữu'
            : vaultScope === 'shared'
              ? 'Các tệp tài khoản khác đã chủ động chia sẻ cho bạn'
              : 'Toàn bộ tài liệu đang lưu trữ trên hệ thống (chế độ Admin)'}
        </span>
      </div>

      {/* Connected SHA-256 Tamper Alert Action Bar (shows immediately after editing content!) */}
      {activeTamperAlert && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-2xl border border-[#E5C2C7] dark:border-[#523238] bg-[#F7E7E9] dark:bg-[#362125] p-4 text-[#8E2F3B] dark:text-[#F0B4BC] lg:flex-row lg:items-center lg:justify-between"
        >
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#A63A48] text-[#FAF9F5]">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-[#7A232E] dark:text-[#F5C6CC]">
                Phát hiện thay đổi lệch SHA-256 ({activeTamperAlert.incidentCode}) — Sự cố đang MỞ
              </p>
              <p className="text-xs leading-relaxed">
                Nội dung <strong>&ldquo;{activeTamperAlert.title}&rdquo;</strong> khác với bản niêm phong gốc. Hệ thống giám sát đã cập nhật <strong>Chuông cảnh báo</strong>, gửi email và chuẩn bị sẵn điểm khôi phục{' '}
                <code className="rounded bg-black/5 px-1.5 py-0.5 font-mono font-semibold">
                  {activeTamperAlert.recoveryCode ?? 'Safe Recovery'}
                </code>
                . Chọn hướng xử lý ngay bên dưới:
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                router.push(
                  activeTamperAlert.incidentId
                    ? `${ROUTES.INCIDENTS}?incidentId=${activeTamperAlert.incidentId}`
                    : ROUTES.INCIDENTS,
                )
              }
              leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
            >
              Xem sự cố
            </Button>
            <Button
              variant="primary"
              size="sm"
              loading={alertActionLoading === 'recover'}
              onClick={() =>
                void handleQuickRecover(
                  activeTamperAlert.documentId,
                  activeTamperAlert.title,
                )
              }
              leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
            >
              Khôi phục bản gốc 1-Click
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={alertActionLoading === 'reseal'}
              onClick={() =>
                void handleQuickReseal(
                  activeTamperAlert.documentId,
                  activeTamperAlert.title,
                )
              }
              leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
            >
              Chấp nhận &amp; Niêm phong mới
            </Button>
            <button
              type="button"
              onClick={() => setActiveTamperAlert(null)}
              className="px-2 py-1 text-xs font-semibold opacity-75 hover:opacity-100 cursor-pointer"
            >
              Ẩn
            </button>
          </div>
        </div>
      )}

      {/* Status Banner */}
      {banner && (
        <div
          role="status"
          className={[
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium',
            banner.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : banner.type === 'warning'
                ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300'
                : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300',
          ].join(' ')}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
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

      {/* Vault Summary Strip (Interactive Soft Warm Matte Cards — click to filter directly) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-2xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E2D9] dark:divide-[#323741]">
        <StatCard
          title="Tổng tệp trong Kho"
          value={vaultStats.total}
          tone="cyan"
          loading={loading}
          icon={<HardDrive className="h-5 w-5" />}
          subtitle="Bảo vệ SHA-256"
          active={statusFilter === 'all' && selectedFolder === 'all'}
          actionLabel="Xem tất cả"
          onClick={() => handleSelectStatusCard('all')}
        />
        <StatCard
          title="Đã xác minh"
          value={vaultStats.verified}
          tone="emerald"
          loading={loading}
          icon={<ShieldCheck className="h-5 w-5" />}
          subtitle="Nguyên vẹn & an toàn"
          active={statusFilter === 'verified'}
          actionLabel="Lọc an toàn"
          onClick={() => handleSelectStatusCard('verified')}
        />
        <StatCard
          title="Cần rà soát"
          value={vaultStats.pendingScan}
          tone="amber"
          loading={loading}
          icon={<Sparkles className="h-5 w-5" />}
          subtitle="Chờ quét / cảnh báo"
          active={statusFilter === 'pending_scan'}
          actionLabel="Xem cảnh báo"
          onClick={() => handleSelectStatusCard('pending_scan')}
        />
        <StatCard
          title="Đã cách ly"
          value={vaultStats.quarantined}
          tone={vaultStats.quarantined > 0 ? 'rose' : 'default'}
          loading={loading}
          icon={<ShieldAlert className="h-5 w-5" />}
          subtitle="Vùng kiểm dịch"
          active={statusFilter === 'quarantined'}
          actionLabel="Xem kiểm dịch"
          onClick={() => handleSelectStatusCard('quarantined')}
        />
      </div>

      {/* Smart Folders View (Warm Matte Cards) */}
      <section aria-label="Thư mục thông minh" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderKanban className="h-5 w-5 text-[#36537E] dark:text-[#8FB3E6]" />
            <h2 className="text-base font-bold text-[#24231F] dark:text-[#EAE8E3]">
              Thư mục thông minh
            </h2>
            <span className="rounded-full bg-[#E5E2D9] dark:bg-[#2D313A] px-2.5 py-0.5 text-xs font-semibold text-[#44403C] dark:text-[#D4D1C9]">
              {folderSummary.length} thư mục
            </span>
          </div>
          <span className="text-[13px] text-[#6B665E] dark:text-[#969288]">
            Tài liệu mới tải lên hoặc đồng bộ từ Google Drive sẽ tự động vào đúng thư mục
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {/* All Documents Card */}
          <button
            type="button"
            onClick={() => setSelectedFolder('all')}
            className={[
              'flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
              selectedFolder === 'all'
                ? 'border-[#36537E] dark:border-[#6E93C7] bg-[#E6EEF6] dark:bg-[#242E3E]'
                : 'border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] hover:border-[#C8C3B6] dark:hover:border-[#434A57] hover:bg-[#F3F1EC] dark:hover:bg-[#2A2E36]',
            ].join(' ')}
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#36537E] dark:bg-[#4A6FA5] text-[#FAF9F5]">
              <HardDrive className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                Tất cả tài liệu
              </p>
              <p className="mt-0.5 text-xs font-medium text-[#6B665E] dark:text-[#969288] tabular-nums">
                {documents.length} tệp
              </p>
            </div>
          </button>

          {/* Populated Smart Folders */}
          {folderSummary.map((folder) => {
            const isActive = selectedFolder === folder.name;
            const theme = getFolderTheme(folder.name);
            return (
              <button
                key={folder.name}
                type="button"
                onClick={() =>
                  setSelectedFolder(isActive ? 'all' : folder.name)
                }
                className={[
                  'flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                  isActive
                    ? 'border-[#36537E] dark:border-[#6E93C7] bg-[#E6EEF6] dark:bg-[#242E3E]'
                    : 'border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] hover:border-[#C8C3B6] dark:hover:border-[#434A57] hover:bg-[#F3F1EC] dark:hover:bg-[#2A2E36]',
                ].join(' ')}
              >
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${theme.iconBg} ${theme.iconText}`}
                >
                  {isActive ? (
                    <FolderOpen className="h-5 w-5" />
                  ) : (
                    <Folder className="h-5 w-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p
                    title={folder.name}
                    className="truncate text-sm font-semibold text-[#24231F] dark:text-[#EAE8E3]"
                  >
                    {folder.name}
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-[#6B665E] dark:text-[#969288] tabular-nums">
                    {folder.count} tệp
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Contextual KPI Filter Detail Strip + Document Vault DataTable */}
      <div ref={tableSectionRef} className="space-y-3 scroll-mt-20">
        {statusFilter !== 'all' && (
          <div
            className={[
              'flex flex-col gap-3 rounded-xl border px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between',
              statusFilter === 'pending_scan'
                ? 'border-[#E6D4B2] dark:border-[#4F402A] bg-[#F7EFE0] dark:bg-[#332A1D] text-[#7D470E] dark:text-[#EBC288]'
                : statusFilter === 'verified'
                  ? 'border-[#C2DFD0] dark:border-[#2E4D40] bg-[#E6F2EC] dark:bg-[#1E332A] text-[#1D5740] dark:text-[#96DABF]'
                  : 'border-[#E5C2C7] dark:border-[#523238] bg-[#F7E7E9] dark:bg-[#362125] text-[#8E2F3B] dark:text-[#EBA3AC]',
            ].join(' ')}
          >
            <div className="space-y-1">
              <p className="text-sm font-bold">
                {statusFilter === 'pending_scan' &&
                  `Đang lọc ${statusFilteredDocs.length} tài liệu Cần rà soát (điểm sức khỏe < 80 hoặc chưa quét)`}
                {statusFilter === 'verified' &&
                  `Đang lọc ${statusFilteredDocs.length} tài liệu Đã xác minh toàn vẹn SHA-256`}
                {statusFilter === 'quarantined' &&
                  `Vùng kiểm dịch: ${statusFilteredDocs.length} tài liệu đang bị cách ly`}
              </p>
              {statusFilter === 'pending_scan' && statusFilteredDocs.length > 0 && (
                <p className="text-xs opacity-90">
                  Lý do phát hiện:{' '}
                  {Array.from(
                    new Set(
                      statusFilteredDocs.flatMap((d) =>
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
              {statusFilter === 'quarantined' && statusFilteredDocs.length === 0 && (
                <p className="text-xs opacity-90">
                  Không có tệp nào bị chỉnh sửa trái phép hoặc cách ly — toàn bộ kho đang an toàn.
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
                onClick={() => setStatusFilter('all')}
              >
                Hiện tất cả ({documents.length})
              </Button>
            </div>
          </div>
        )}

        <DataTable
          data={displayedDocuments}
          columns={columns}
          loading={loading}
          searchable
          searchPlaceholder="Tìm kiếm tên file, tiêu đề, thư mục hoặc mã SHA-256..."
          searchPredicate={(doc, query) =>
            doc.originalFileName.toLowerCase().includes(query) ||
            doc.title.toLowerCase().includes(query) ||
            doc.department.toLowerCase().includes(query) ||
            (doc.folderPath ?? '').toLowerCase().includes(query) ||
            doc.fileHash.toLowerCase().includes(query)
          }
          filterLabel="Trạng thái"
          filterValue={statusFilter}
          onFilterChange={(val) =>
            setStatusFilter(val as 'all' | VaultStatus)
          }
          filterOptions={[
            { label: 'Đã xác minh', value: 'verified' },
            { label: 'Cần rà soát', value: 'pending_scan' },
            { label: 'Đã cách ly', value: 'quarantined' },
          ]}
          filterPredicate={(doc, filterValue) =>
            getVaultStatus(doc) === filterValue
          }
          toolbarRight={
            selectedFolder !== 'all' ? (
              <button
                type="button"
                onClick={() => setSelectedFolder('all')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D6E8] dark:border-[#33445C] bg-[#E6EEF6] dark:bg-[#222D3D] px-3 py-1.5 text-xs font-semibold text-[#2E4A73] dark:text-[#96B8E5] hover:opacity-90 cursor-pointer"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {selectedFolder} ×
              </button>
            ) : undefined
          }
          emptyTitle={
            statusFilter === 'quarantined'
              ? 'Không có tài liệu nào đang bị cách ly'
              : statusFilter === 'pending_scan'
                ? 'Không có tài liệu nào cần rà soát'
                : selectedFolder !== 'all'
                  ? `Thư mục "${selectedFolder}" chưa có tài liệu`
                  : 'Không tìm thấy tài liệu nào trong Kho'
          }
          emptyDescription={
            statusFilter === 'quarantined'
              ? 'Toàn bộ tài liệu đều đang nguyên vẹn và chưa có tệp nào bị đưa vào vùng kiểm dịch.'
              : 'Tải lên tài liệu mới hoặc bấm Tự động sắp xếp để phân loại tài liệu.'
          }
          emptyAction={
            statusFilter !== 'all' ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStatusFilter('all')}
              >
                Xem toàn bộ Kho tài liệu
              </Button>
            ) : vaultScope === 'mine' ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  resetUploadModal();
                  setUploadModalOpen(true);
                }}
                leftIcon={<Upload className="h-4 w-4" />}
              >
                Tải tài liệu lên
              </Button>
            ) : undefined
          }
        />
      </div>

      {/* Upload Document Modal (Drag & Drop + Simulated SHA-256 & Risk Scan) */}
      <Modal
        isOpen={uploadModalOpen}
        onClose={() => {
          setUploadModalOpen(false);
          resetUploadModal();
        }}
        title="Upload Document vào Vault"
        description="Tệp sẽ được tính dấu vân tay SHA-256 và quét rủi ro bảo mật trước khi lưu trữ."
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
                ? 'border-cyan-500 bg-cyan-500/10'
                : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:border-cyan-500/60',
            ].join(' ')}
          >
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleFileInputChange}
              className="hidden"
            />
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-500/10 text-cyan-600 dark:text-cyan-400">
              <UploadCloud className="h-6 w-6" />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-white">
              {selectedFile
                ? selectedFile.name
                : 'Kéo thả tài liệu vào đây hoặc bấm để chọn file'}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {selectedFile
                ? `${formatBytes(selectedFile.size)} • ${selectedFile.type || 'application/octet-stream'}`
                : 'Hỗ trợ PDF, DOCX, XLSX, JSON, TXT (tự động băm SHA-256)'}
            </p>
          </div>

          {/* Real-time Hashing & Risk Scan Simulation Progress */}
          {scanStage !== 'idle' && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 p-4 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                  <FileCode2 className="h-4 w-4 text-cyan-500" />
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
                    Risk Score: {simulatedRiskScore}/100
                  </Badge>
                )}
              </div>

              {computedHash && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                    SHA-256 Fingerprint
                  </p>
                  <p className="mt-0.5 break-all font-mono text-xs text-cyan-600 dark:text-cyan-400">
                    {computedHash}
                  </p>
                </div>
              )}

              {scanStage === 'done' && (
                <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    Bản sao lưu bảo mật (Safe Backup) sẽ được đồng bộ ngay sau khi lưu.
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Document Metadata Fields */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Tiêu đề tài liệu
              </label>
              <input
                type="text"
                required
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder="Ví dụ: Hợp đồng bảo mật NDA 2026"
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phòng ban sở hữu
              </label>
              <input
                type="text"
                required
                value={docDepartment}
                onChange={(e) => setDocDepartment(e.target.value)}
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Phân loại tài liệu
              </label>
              <select
                value={docCategory}
                onChange={(e) =>
                  setDocCategory(e.target.value as DocumentCategory)
                }
                className="h-9 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/20"
              >
                {Object.entries(DOCUMENT_CATEGORY_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={docConfidential}
              onChange={(e) => setDocConfidential(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-cyan-600 focus:ring-cyan-500"
            />
            <span>
              Đánh dấu <strong>Tài liệu tối mật</strong> (bắt buộc phê duyệt CISO khi khôi phục)
            </span>
          </label>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-slate-800 pt-4">
            <Button
              variant="secondary"
              onClick={() => {
                setUploadModalOpen(false);
                resetUploadModal();
              }}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={uploading}
              disabled={!selectedFile || scanStage !== 'done'}
              leftIcon={<ShieldCheck className="h-4 w-4" />}
            >
              Lưu vào Document Vault
            </Button>
          </div>
        </form>
      </Modal>

      {/* Metadata Detail Modal */}
      <Modal
        isOpen={Boolean(selectedDoc)}
        onClose={() => setSelectedDoc(null)}
        title={selectedDoc?.title}
        description={selectedDoc?.originalFileName}
        size="lg"
        footer={
          selectedDoc && (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {canAskAI(selectedDoc) && (
                <Button variant="secondary" size="sm" onClick={() => router.push(chatDocumentHref(selectedDoc._id))}
                  leftIcon={<MessagesSquare className="size-4" />}>Hỏi AI theo tài liệu</Button>
              )}
              {canManageDoc(selectedDoc) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = selectedDoc;
                    setSelectedDoc(null);
                    setShareDoc(target);
                  }}
                  leftIcon={<Share2 className="h-4 w-4" />}
                >
                  Chia sẻ
                </Button>
              )}
              {canEditDoc(selectedDoc) && (
                <Button
                  variant="secondary"
                  loading={aiActionLoading === 'classify'}
                  disabled={aiActionLoading !== null}
                  onClick={() => void handleRunPdfIntelligence(selectedDoc, 'classify')}
                  leftIcon={<Sparkles className="h-4 w-4" />}
                >
                  Chuẩn hóa tên PDF AI
                </Button>
              )}
              {canEditDoc(selectedDoc) && (
                <Button
                  variant="primary"
                  loading={aiActionLoading === 'invoice'}
                  disabled={aiActionLoading !== null}
                  onClick={() => void handleRunPdfIntelligence(selectedDoc, 'invoice')}
                  leftIcon={<FileText className="h-4 w-4" />}
                >
                  Kiểm toán Hóa đơn AI
                </Button>
              )}
              <Button
                variant="secondary"
                onClick={() => handleDownload(selectedDoc)}
                leftIcon={<Download className="h-4 w-4" />}
              >
                Tải xuống
              </Button>
              {canManageDoc(selectedDoc) && (
                <Button
                  variant="danger"
                  disabled={getVaultStatus(selectedDoc) === 'quarantined'}
                  onClick={() => {
                    void handleQuarantine(selectedDoc);
                    setSelectedDoc(null);
                  }}
                  leftIcon={<ShieldAlert className="h-4 w-4" />}
                >
                  {getVaultStatus(selectedDoc) === 'quarantined'
                    ? 'Đã cách ly'
                    : 'Cách ly tài liệu'}
                </Button>
              )}
              <Button variant="ghost" onClick={() => setSelectedDoc(null)}>
                Đóng
              </Button>
            </div>
          )
        }
      >
        {selectedDoc && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                status={VAULT_STATUS_META[getVaultStatus(selectedDoc)].badgeStatus}
                showDot
              >
                {VAULT_STATUS_META[getVaultStatus(selectedDoc)].label}
              </Badge>
              <Badge status={selectedDoc.integrityStatus} showDot />
              <Badge status={selectedDoc.healthStatus}>
                Health: {selectedDoc.healthScore}/100
              </Badge>
              {selectedDoc.isConfidential && (
                <Badge status="pending_approval">Tài liệu tối mật</Badge>
              )}
            </div>

            {selectedDoc.description && (
              <p className="text-xs leading-relaxed text-[#57534E] dark:text-[#A8A49B]">
                {selectedDoc.description}
              </p>
            )}

            {/* Phân loại AI & Duyệt / Đổi thư mục */}
            {(() => {
              const currentFolder = selectedDoc.folderPath?.trim() || 'Tài liệu chung';
              const aiConfidence = getAiConfidencePercent(selectedDoc);
              const needsReview = isNeedsClassificationReview(selectedDoc);
              const sourceLabel = getClassificationSourceLabel(selectedDoc);
              const folderChoices = (STANDARD_SMART_FOLDERS as readonly string[]).includes(currentFolder)
                ? [...STANDARD_SMART_FOLDERS]
                : [currentFolder, ...STANDARD_SMART_FOLDERS];

              return (
                <div
                  className={[
                    'rounded-xl border p-4 space-y-3 text-[13px]',
                    needsReview
                      ? 'border-[#E6D4B2] dark:border-[#4F402A] bg-[#F7EFE0]/75 dark:bg-[#332A1D]/70'
                      : 'border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C]',
                  ].join(' ')}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles
                        className={
                          needsReview
                            ? 'h-4 w-4 text-[#8F5312] dark:text-[#E2B474]'
                            : 'h-4 w-4 text-[#36537E] dark:text-[#8FB3E6]'
                        }
                      />
                      <h3 className="text-sm font-bold text-[#24231F] dark:text-[#EAE8E3]">
                        Phân loại AI
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {needsReview && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#E6D4B2] dark:border-[#4F402A] bg-[#FAF9F5] dark:bg-[#2A2319] px-2 py-0.5 text-[11px] font-semibold text-[#8F5312] dark:text-[#E2B474]">
                          Chờ duyệt thư mục
                        </span>
                      )}
                      {aiConfidence !== null && (
                        <span className="inline-flex items-center rounded-md border border-[#C6D6E8] dark:border-[#33445C] bg-[#E6EEF6] dark:bg-[#222D3D] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#2E4A73] dark:text-[#96B8E5]">
                          Độ tin cậy {aiConfidence}%
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <p className="text-[11.5px] font-medium text-[#6B665E] dark:text-[#969288]">
                        Thư mục hiện tại
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-[#36537E] dark:text-[#8FB3E6]">
                        <FolderOpen className="h-3.5 w-3.5 shrink-0" />
                        {currentFolder}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11.5px] font-medium text-[#6B665E] dark:text-[#969288]">
                        Độ tin cậy AI
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                        {aiConfidence !== null ? `${aiConfidence}%` : 'Chưa chấm điểm'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11.5px] font-medium text-[#6B665E] dark:text-[#969288]">
                        Nguồn phân loại
                      </p>
                      <p className="mt-0.5 font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                        {sourceLabel}
                      </p>
                    </div>
                    <div className="sm:col-span-3">
                      <p className="text-[11.5px] font-medium text-[#6B665E] dark:text-[#969288]">
                        Lý do
                      </p>
                      <p className="mt-0.5 text-[#3F3C36] dark:text-[#D4D1C9]">
                        {selectedDoc.organizedReason || 'Phân loại tự động theo nội dung tài liệu'}
                      </p>
                    </div>
                  </div>

                  {canEditDoc(selectedDoc) && (
                    <div className="border-t border-[#E5E2D9] dark:border-[#323741] pt-3 space-y-1.5">
                      <label
                        htmlFor="vault-folder-override-select"
                        className="block text-xs font-semibold text-[#24231F] dark:text-[#EAE8E3]"
                      >
                        Đổi / Duyệt thư mục
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <select
                          id="vault-folder-override-select"
                          value={overrideFolderPath}
                          onChange={(e) => setOverrideFolderPath(e.target.value)}
                          disabled={savingFolder}
                          className="h-9 flex-1 rounded-lg border border-[#D4D0C5] dark:border-[#3A404B] bg-[#FAF9F5] dark:bg-[#1C1E22] px-3 text-sm text-[#24231F] dark:text-[#EAE8E3] focus:border-[#36537E] focus:outline-none"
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
                          onClick={() => void handleUpdateFolder(selectedDoc)}
                          leftIcon={<Check className="h-3.5 w-3.5" />}
                        >
                          Xác nhận thư mục
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="grid grid-cols-1 gap-3.5 rounded-xl border border-[#DFDCD3] dark:border-[#323741] bg-[#F2F0EB] dark:bg-[#1C1E22] p-4 text-[13px] sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-[#6B665E] dark:text-[#969288]">Phòng ban</p>
                <p className="mt-1 font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                  {selectedDoc.department}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B665E] dark:text-[#969288]">Phân loại &amp; Phiên bản</p>
                <p className="mt-1 font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                  {DOCUMENT_CATEGORY_LABELS[selectedDoc.category]} • v
                  {selectedDoc.currentVersion}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B665E] dark:text-[#969288]">Định dạng &amp; Dung lượng</p>
                <p className="mt-1 font-mono text-[#24231F] dark:text-[#EAE8E3]">
                  {getFileExtension(selectedDoc)} ({formatBytes(selectedDoc.fileSize)})
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#6B665E] dark:text-[#969288]">Ngày hết hạn</p>
                <p className="mt-1 font-mono text-[#24231F] dark:text-[#EAE8E3]">
                  {formatDateTime(selectedDoc.expiresAt)}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SHA-256 hiện tại</p>
                <p className="mt-1 break-all font-mono text-blue-700 dark:text-blue-400">
                  {selectedDoc.fileHash}
                </p>
              </div>
              {selectedDoc.backupHash && (
                <div className="sm:col-span-2">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">SHA-256 bản sao lưu gốc</p>
                  <p className="mt-1 break-all font-mono text-emerald-700 dark:text-emerald-400">
                    {selectedDoc.backupHash}
                  </p>
                </div>
              )}
              <div className="sm:col-span-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Đường dẫn lưu trữ</p>
                <p className="mt-1 break-all font-mono text-slate-700 dark:text-slate-300">
                  {selectedDoc.filePath}
                </p>
              </div>
            </div>

            {Boolean(selectedDoc.metadata?.pdfClassification || selectedDoc.metadata?.invoiceAudit) && (
              <div className="space-y-2 rounded-xl border border-cyan-500/25 bg-cyan-500/5 p-3.5 text-xs">
                <p className="font-semibold text-cyan-700 dark:text-cyan-300">
                  Kết quả Phân tích &amp; Kiểm toán PDF AI
                </p>
                {Boolean(selectedDoc.metadata?.pdfClassification) && (() => {
                  const meta = selectedDoc.metadata?.pdfClassification as Record<string, unknown>;
                  return (
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-slate-600 dark:text-slate-300">
                      <span>Loại chuẩn: <strong>{String(meta.docType ?? '—')}</strong></span>
                      <span>Công ty: <strong>{String(meta.companyName ?? '—')}</strong></span>
                      <span className="sm:col-span-2 font-mono">
                        Tên chuẩn hóa: {String(meta.standardizedFileName ?? '—')}
                      </span>
                    </div>
                  );
                })()}
                {Boolean(selectedDoc.metadata?.invoiceAudit) && (() => {
                  const inv = selectedDoc.metadata?.invoiceAudit as Record<string, unknown>;
                  return (
                    <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 text-slate-600 dark:text-slate-300">
                      <span>Nhà cung cấp: <strong>{String(inv.supplierName ?? '—')}</strong></span>
                      <span>
                        Tổng tiền:{' '}
                        <strong>
                          {Number(inv.totalAmount ?? 0).toLocaleString('vi-VN')} VNĐ
                        </strong>
                      </span>
                      <span className="sm:col-span-2">
                        Kiểm toán:{' '}
                        <strong className={inv.isSuspicious ? 'text-rose-500' : 'text-emerald-600'}>
                          {inv.isSuspicious ? '⚠️ Rủi ro / Nghi giả mạo' : '✅ Hợp lệ'}
                        </strong>
                        {inv.suspicionReason ? ` — ${String(inv.suspicionReason)}` : ''}
                      </span>
                    </div>
                  );
                })()}
              </div>
            )}

            {selectedDoc.healthDeductions.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-rose-500">
                  Các yếu tố trừ điểm rủi ro ({selectedDoc.healthDeductions.length})
                </h3>
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-rose-500/25 bg-rose-500/5">
                  {selectedDoc.healthDeductions.map((item, idx) => (
                    <div
                      key={`${item.rule}-${idx}`}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <p className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                          {item.rule}
                        </p>
                        <p className="text-slate-600 dark:text-slate-300">
                          {item.reason}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-bold text-rose-600 dark:text-rose-400">
                        -{item.pointsDeducted}đ
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* File Content Viewer Modal */}
      <Modal
        isOpen={Boolean(previewDoc)}
        onClose={closePreviewModal}
        title={previewDoc?.title ?? 'Xem nội dung tệp'}
        description={
          previewDoc
            ? `${previewDoc.originalFileName} • ${getFileExtension(previewDoc)} (${formatBytes(previewDoc.fileSize)})`
            : undefined
        }
        size={isCsvDocument(previewDoc) ? '2xl' : 'xl'}
        footer={
          previewDoc && (
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {canAskAI(previewDoc) && (
                <Button variant="secondary" size="sm" onClick={() => router.push(chatDocumentHref(previewDoc._id))}
                  leftIcon={<MessagesSquare className="size-4" />}>Hỏi AI theo tài liệu</Button>
              )}
              {previewKind === 'text' && previewText && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(previewText);
                      setCopiedPreviewText(true);
                      toast.success('Đã sao chép nội dung tệp', previewDoc.originalFileName);
                      setTimeout(() => setCopiedPreviewText(false), 1800);
                    } catch {
                      toast.warning('Không thể sao chép vào clipboard', '');
                    }
                  }}
                  leftIcon={
                    copiedPreviewText ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )
                  }
                >
                  {copiedPreviewText ? 'Đã sao chép' : 'Sao chép nội dung'}
                </Button>
              )}
              {Boolean(previewDoc.metadata?.driveWebViewLink) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    window.open(
                      String(previewDoc.metadata?.driveWebViewLink),
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Mở Google Drive
                </Button>
              )}
              {previewBlobUrl && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => window.open(previewBlobUrl, '_blank', 'noopener,noreferrer')}
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                >
                  Mở tab mới
                </Button>
              )}
              {canEditDoc(previewDoc) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = previewDoc;
                    closePreviewModal();
                    void handleOpenEdit(target);
                  }}
                  leftIcon={<Pencil className="h-3.5 w-3.5" />}
                >
                  Sửa
                </Button>
              )}
              {canManageDoc(previewDoc) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const target = previewDoc;
                    closePreviewModal();
                    setShareDoc(target);
                  }}
                  leftIcon={<Share2 className="h-3.5 w-3.5" />}
                >
                  Chia sẻ
                </Button>
              )}
              {canManageDoc(previewDoc) && (
                <Button
                  variant="danger"
                  size="sm"
                  onClick={() => setDeleteTargetDoc(previewDoc)}
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                >
                  Xóa
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleDownload(previewDoc)}
                leftIcon={<Download className="h-3.5 w-3.5" />}
              >
                Tải xuống
              </Button>
              <Button variant="ghost" size="sm" onClick={closePreviewModal}>
                Đóng
              </Button>
            </div>
          )
        }
      >
        {previewDoc && (
          <div className="space-y-3">
            {previewSource && !citationMatchesDocument(previewSource, previewDoc) && (
              <p role="status" className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-200">
                Trích dẫn thuộc phiên bản {previewSource.versionNumber}. Bạn đang xem tài liệu hiện tại (phiên bản {previewDoc.currentVersion ?? 1}).
                Đoạn được trích dẫn nằm trong cuộc hội thoại.
              </p>
            )}
            {previewLoading ? (
              <div className="flex h-[55vh] flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-500" />
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Đang tải và giải mã nội dung tệp từ Vault...
                </p>
              </div>
            ) : previewError ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-6 py-12 text-center">
                <ShieldAlert className="h-8 w-8 text-amber-500" />
                <div className="max-w-md space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Không thể hiển thị tệp vật lý
                  </p>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {previewError}
                  </p>
                </div>
                {previewDoc.description && (
                  <div className="mt-2 w-full max-w-lg rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-left text-xs text-slate-600 dark:text-slate-300">
                    <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                      Mô tả lưu trữ
                    </p>
                    <p>{previewDoc.description}</p>
                  </div>
                )}
              </div>
            ) : previewKind === 'pdf' && previewBlobUrl ? (
              <iframe
                src={previewBlobUrl}
                title={`Xem trước ${previewDoc.originalFileName}`}
                className="h-[68vh] w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
              />
            ) : previewKind === 'image' && previewBlobUrl ? (
              <div className="flex max-h-[68vh] items-center justify-center overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950/90 p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewBlobUrl}
                  alt={previewDoc.originalFileName}
                  className="max-h-[62vh] max-w-full rounded-lg object-contain shadow-lg"
                />
              </div>
            ) : previewKind === 'text' ? (
              isCsvDocument(previewDoc) ? (
                <CsvTableEditor
                  mode="view"
                  value={previewText}
                  fileName={previewDoc.originalFileName}
                />
              ) : (
                <div className="overflow-hidden rounded-xl border border-[#DFDCD3] dark:border-[#323741] bg-[#F2F0EB] dark:bg-[#1C1E22]">
                  <div className="flex items-center justify-between border-b border-[#E5E2D9] dark:border-[#323741] bg-[#EFECE5] dark:bg-[#2A2E36] px-4 py-2 font-mono text-xs text-[#57534E] dark:text-[#A8A49B]">
                    <span>{previewDoc.originalFileName}</span>
                    <span>
                      {previewText.split('\n').length} dòng • {previewText.length.toLocaleString('vi-VN')} ký tự
                    </span>
                  </div>
                  <pre className="max-h-[60vh] overflow-auto p-5 font-mono text-[13px] leading-relaxed text-[#24231F] dark:text-[#E6E4DF] whitespace-pre-wrap break-words">
                    {previewText || '(Tệp rỗng)'}
                  </pre>
                </div>
              )
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-6 py-12 text-center">
                <FileText className="h-9 w-9 text-cyan-500" />
                <div className="max-w-md space-y-1">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">
                    Định dạng {getFileExtension(previewDoc)} chưa hỗ trợ xem trực tiếp trên trình duyệt
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Hệ thống hỗ trợ xem trực tiếp PDF, hình ảnh (PNG/JPG/WEBP/SVG) và tệp văn bản (TXT/JSON/CSV/MD/XML/LOG). Vui lòng bấm <strong>Tải xuống</strong> để mở tệp này.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Edit Document Modal (Gọn gàng 2 Tab: Nội dung tệp dạng Bảng tính | Thông tin tài liệu) */}
      <Modal
        isOpen={Boolean(editDoc)}
        onClose={() => setEditDoc(null)}
        title={`Sửa tài liệu: ${editDoc?.title ?? ''}`}
        description={
          editDoc
            ? `${editDoc.originalFileName} • Lưu nội dung mới sẽ tự động cập nhật phiên bản và kiểm tra toàn vẹn SHA-256.`
            : undefined
        }
        size={editIsTextFile ? '2xl' : 'lg'}
      >
        {editDoc && (
          <form onSubmit={handleSaveEdit} className="space-y-5">
            {/* Clean Tab Switcher */}
            {editIsTextFile && (
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E2D9] dark:border-[#323741] pb-3">
                <div className="inline-flex rounded-xl bg-[#EAE7E0] dark:bg-[#1C1E22] p-1">
                  <button
                    type="button"
                    onClick={() => setEditTab('content')}
                    className={[
                      'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold transition-all cursor-pointer',
                      editTab === 'content'
                        ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                        : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F]',
                    ].join(' ')}
                  >
                    {isCsvDocument(editDoc) ? (
                      <Table2 className="h-4 w-4 text-[#36537E] dark:text-[#8FB3E6]" />
                    ) : (
                      <FileText className="h-4 w-4 text-[#36537E] dark:text-[#8FB3E6]" />
                    )}
                    {isCsvDocument(editDoc) ? 'Bảng tính (CSV)' : 'Nội dung tệp'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditTab('info')}
                    className={[
                      'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold transition-all cursor-pointer',
                      editTab === 'info'
                        ? 'bg-[#FAF9F5] dark:bg-[#2D313A] text-[#24231F] dark:text-[#EAE8E3] shadow-2xs'
                        : 'text-[#57534E] dark:text-[#9E9A90] hover:text-[#24231F]',
                    ].join(' ')}
                  >
                    <SlidersHorizontal className="h-4 w-4 text-[#6B665E]" />
                    Thông tin tài liệu
                  </button>
                </div>

                <span className="rounded-lg bg-[#F7EFE0] dark:bg-[#332A1D] border border-[#E6D4B2] dark:border-[#4F402A] px-3 py-1.5 text-xs font-medium text-[#8F5312] dark:text-[#E2B474]">
                  {editResealBaseline
                    ? 'Sẽ niêm phong lại bản gốc SHA-256'
                    : 'Sửa nội dung sẽ tạo cảnh báo kiểm tra SHA-256'}
                </span>
              </div>
            )}

            {/* Tab 1: Nội dung tệp (Bảng tính CSV trực quan hoặc văn bản nền giấy dịu mắt) */}
            {editIsTextFile && editTab === 'content' && (
              <div className="space-y-3">
                {editContentLoading ? (
                  <div className="flex h-56 items-center justify-center rounded-xl border border-[#DFDCD3] dark:border-[#323741] bg-[#F2F0EB] dark:bg-[#1C1E22] text-sm text-[#57534E]">
                    <Loader2 className="mr-2.5 h-5 w-5 animate-spin text-[#36537E]" />
                    Đang tải nội dung tệp...
                  </div>
                ) : isCsvDocument(editDoc) ? (
                  <CsvTableEditor
                    mode="edit"
                    value={editContent}
                    onChange={setEditContent}
                    fileName={editDoc.originalFileName}
                  />
                ) : (
                  <textarea
                    rows={14}
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] p-4 font-mono text-[13px] leading-relaxed text-[#24231F] dark:text-[#E6E4DF] focus:border-[#36537E] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none"
                  />
                )}
              </div>
            )}

            {/* Tab 2: Thông tin tài liệu (Gọn, thoáng, dễ đọc) */}
            {(!editIsTextFile || editTab === 'info') && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-[13px] font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                    Tiêu đề tài liệu
                  </label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] px-3.5 text-sm text-[#24231F] dark:text-[#E6E4DF] focus:border-[#36537E] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                    Phòng ban
                  </label>
                  <input
                    type="text"
                    required
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    className="h-10 w-full rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] px-3.5 text-sm text-[#24231F] dark:text-[#E6E4DF] focus:border-[#36537E] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                    Phân loại
                  </label>
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value as DocumentCategory)}
                    className="h-10 w-full rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] px-3.5 text-sm text-[#24231F] dark:text-[#E6E4DF] focus:border-[#36537E] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none"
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
                  <label className="mb-1.5 block text-[13px] font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                    Mô tả
                  </label>
                  <textarea
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full rounded-xl border border-[#D4D0C5] dark:border-[#3A404B] bg-[#F2F0EB] dark:bg-[#1C1E22] p-3 text-sm text-[#24231F] dark:text-[#E6E4DF] focus:border-[#36537E] focus:bg-[#FAF9F5] dark:focus:bg-[#23262C] focus:outline-none"
                  />
                </div>

                <label className="sm:col-span-2 flex items-center gap-2.5 rounded-xl border border-[#E5E2D9] dark:border-[#323741] bg-[#F2F0EB] dark:bg-[#1C1E22] px-4 py-3 text-[13px] font-medium text-[#3F3C36] dark:text-[#D4D1C9] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editConfidential}
                    onChange={(e) => setEditConfidential(e.target.checked)}
                    className="h-4 w-4 rounded border-[#C8C3B6] text-[#36537E] focus:ring-[#36537E]"
                  />
                  Đánh dấu là tài liệu tối mật (yêu cầu xác nhận 2 lớp qua Email khi khôi phục)
                </label>
              </div>
            )}

            {/* Clean Footer Bar */}
            <div className="flex flex-col gap-3 border-t border-[#E5E2D9] dark:border-[#323741] pt-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                {editIsTextFile && canManageDoc(editDoc) && (
                  <label className="inline-flex items-center gap-2 text-xs text-[#57534E] dark:text-[#A8A49B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editResealBaseline}
                      onChange={(e) => setEditResealBaseline(e.target.checked)}
                      className="h-4 w-4 rounded border-[#C8C3B6] text-[#36537E] focus:ring-[#36537E]"
                    />
                    <span>
                      <strong className="text-[#24231F] dark:text-[#EAE8E3]">Niêm phong bản gốc mới</strong> (không tạo cảnh báo sai lệch)
                    </span>
                  </label>
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <Button variant="secondary" onClick={() => setEditDoc(null)}>
                  Hủy
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  loading={editSaving}
                  leftIcon={<Save className="h-4 w-4" />}
                >
                  Lưu thay đổi
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={Boolean(deleteTargetDoc)}
        onClose={() => setDeleteTargetDoc(null)}
        title="Xác nhận xóa tài liệu"
        description="Thao tác này sẽ chuyển tài liệu khỏi kho hoạt động và ghi nhận vào Nhật ký hoạt động."
        size="sm"
        footer={
          deleteTargetDoc && (
            <>
              <Button variant="secondary" onClick={() => setDeleteTargetDoc(null)}>
                Hủy
              </Button>
              <Button
                variant="danger"
                loading={deleting}
                onClick={() => void handleConfirmDelete()}
                leftIcon={<Trash2 className="h-4 w-4" />}
              >
                Xác nhận xóa
              </Button>
            </>
          )
        }
      >
        {deleteTargetDoc && (
          <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
            <p>
              Bạn có chắc chắn muốn xóa tài liệu{' '}
              <strong className="text-slate-900 dark:text-white">
                {deleteTargetDoc.title}
              </strong>{' '}
              (<code className="font-mono">{deleteTargetDoc.originalFileName}</code>) khỏi kho hoạt động không?
            </p>
          </div>
        )}
      </Modal>

      {/* Share & Permissions Modal (Google Drive Style) */}
      <ShareDocumentModal
        document={shareDoc}
        onClose={() => setShareDoc(null)}
        onUpdated={() => {
          void refetch();
          emitDataSync('document-shared');
        }}
      />
    </div>
  );
}
