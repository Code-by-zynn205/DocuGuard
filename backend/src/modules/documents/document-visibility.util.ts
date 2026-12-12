import { Types } from 'mongoose';

export interface DocumentViewer {
  id?: string;
  email?: string;
  role?: string;
}

export interface VisibilityCheckableDocument {
  uploadedBy?: unknown;
  ownerEmail?: string;
  driveFileId?: string;
  isConfidential?: boolean;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

/**
 * Xác định một tài liệu có phải là tệp đồng bộ từ Google Drive cá nhân hay không.
 * Lưu ý: Tài liệu kho chung lưu qua Web Clipper có thể có bản sao lưu `driveFileId` ở tầng gốc
 * cùng cờ `metadata.clippedFromBrowser = true`, không bị xem là Drive cá nhân.
 */
export function isPersonalDriveDocument(doc: VisibilityCheckableDocument): boolean {
  const meta = doc.metadata;
  if (meta && typeof meta === 'object') {
    const metaDriveId = meta.driveFileId;
    if (typeof metaDriveId === 'string' && metaDriveId.trim() !== '') {
      return true;
    }
    if (meta.source === 'google_drive') {
      return true;
    }
  }
  if (Array.isArray(doc.tags) && doc.tags.includes('google-drive')) {
    return true;
  }
  return false;
}

function extractOwnerId(uploadedBy: unknown): string | null {
  if (!uploadedBy) return null;
  if (typeof uploadedBy === 'string') return uploadedBy;
  if (uploadedBy instanceof Types.ObjectId) return uploadedBy.toString();
  if (typeof uploadedBy === 'object') {
    const record = uploadedBy as { _id?: unknown; id?: unknown; toString?: () => string };
    if (record._id) return String(record._id);
    if (record.id) return String(record.id);
    if (typeof record.toString === 'function') {
      const str = record.toString();
      if (str && str !== '[object Object]') return str;
    }
  }
  return null;
}

export function isDocumentOwner(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
): boolean {
  if (!viewer) return false;

  const ownerId = extractOwnerId(doc.uploadedBy);
  if (viewer.id && ownerId && ownerId === viewer.id) {
    return true;
  }

  const normalizedViewerEmail = viewer.email?.trim().toLowerCase();
  if (!normalizedViewerEmail) return false;

  const normalizedDocEmail = doc.ownerEmail?.trim().toLowerCase();
  if (normalizedDocEmail && normalizedDocEmail === normalizedViewerEmail) {
    return true;
  }

  const metaEmail =
    typeof doc.metadata?.driveOwnerEmail === 'string'
      ? doc.metadata.driveOwnerEmail.trim().toLowerCase()
      : undefined;
  if (metaEmail && metaEmail === normalizedViewerEmail) {
    return true;
  }

  return false;
}

/**
 * Kiểm tra quyền truy cập tài liệu theo mô hình Kho chung doanh nghiệp + Bảo mật riêng tư:
 * - Tài liệu Google Drive cá nhân: CHỈ chủ sở hữu nhìn thấy / tải / chỉnh sửa.
 * - Tài liệu tối mật (isConfidential = true): CHỈ chủ sở hữu hoặc Admin doanh nghiệp thấy.
 * - Tài liệu kho chung doanh nghiệp: mọi tài khoản đăng nhập hợp lệ đều xem được.
 */
export function canUserAccessDocument(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
): boolean {
  if (!viewer || viewer.id === 'n8n-service') {
    return true;
  }

  if (isPersonalDriveDocument(doc)) {
    return isDocumentOwner(doc, viewer);
  }

  if (doc.isConfidential) {
    return viewer.role === 'admin' || isDocumentOwner(doc, viewer);
  }

  return true;
}

/**
 * Tạo bộ lọc MongoDB khớp 100% với canUserAccessDocument() để áp dụng trực tiếp
 * trên find(), countDocuments(), và aggregate().
 */
export function buildVisibleDocumentsFilter(
  viewer?: DocumentViewer,
): Record<string, unknown> {
  if (!viewer || viewer.id === 'n8n-service') {
    return {};
  }

  const ownerClauses: Record<string, unknown>[] = [];
  if (viewer.id && Types.ObjectId.isValid(viewer.id)) {
    ownerClauses.push({ uploadedBy: new Types.ObjectId(viewer.id) });
  }
  if (viewer.email) {
    const normalizedEmail = viewer.email.trim().toLowerCase();
    ownerClauses.push({ ownerEmail: normalizedEmail });
    ownerClauses.push({ 'metadata.driveOwnerEmail': normalizedEmail });
  }

  const isNotPersonalDrive = {
    $and: [
      {
        $or: [
          { 'metadata.driveFileId': { $exists: false } },
          { 'metadata.driveFileId': null },
          { 'metadata.driveFileId': '' },
        ],
      },
      { 'metadata.source': { $ne: 'google_drive' } },
      { tags: { $ne: 'google-drive' } },
    ],
  };

  const andConditions: Record<string, unknown>[] = [
    // 1. Ẩn toàn bộ tài liệu Google Drive cá nhân của người dùng khác
    ownerClauses.length > 0
      ? { $or: [isNotPersonalDrive, ...ownerClauses] }
      : isNotPersonalDrive,
  ];

  // 2. Ẩn tài liệu tối mật của người khác đối với tài khoản không phải Admin
  if (viewer.role !== 'admin') {
    andConditions.push(
      ownerClauses.length > 0
        ? { $or: [{ isConfidential: { $ne: true } }, ...ownerClauses] }
        : { isConfidential: { $ne: true } },
    );
  }

  return { $and: andConditions };
}
