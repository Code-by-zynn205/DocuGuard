import { Types } from 'mongoose';

export interface DocumentViewer {
  id?: string;
  email?: string;
  role?: string;
}

export interface DocumentShareLike {
  userId?: unknown;
  email?: string;
  fullName?: string;
  permission?: 'view' | 'edit' | string;
  sharedBy?: unknown;
  sharedByEmail?: string;
  sharedAt?: Date | string;
}

export interface VisibilityCheckableDocument {
  uploadedBy?: unknown;
  ownerEmail?: string;
  visibility?: 'private' | 'shared_org' | string;
  sharedWith?: DocumentShareLike[];
  driveFileId?: string;
  isConfidential?: boolean;
  tags?: string[];
  metadata?: Record<string, unknown>;
}

export type DocumentScope = 'accessible' | 'mine' | 'shared' | 'org_all';
export type DocumentAccessLevel = 'owner' | 'edit' | 'view' | 'admin' | 'none';

/**
 * Xác định một tài liệu có phải là tệp đồng bộ từ Google Drive cá nhân hay không.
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

function extractObjectIdString(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value instanceof Types.ObjectId) return value.toString();
  if (typeof value === 'object') {
    const record = value as { _id?: unknown; id?: unknown; toString?: () => string };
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

  const ownerId = extractObjectIdString(doc.uploadedBy);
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

export function getSharedPermission(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
): 'view' | 'edit' | null {
  if (!viewer || !Array.isArray(doc.sharedWith) || doc.sharedWith.length === 0) {
    return null;
  }

  const normalizedViewerEmail = viewer.email?.trim().toLowerCase();
  for (const entry of doc.sharedWith) {
    const entryUserId = extractObjectIdString(entry.userId);
    const entryEmail = entry.email?.trim().toLowerCase();
    const matched =
      (viewer.id && entryUserId && entryUserId === viewer.id) ||
      (normalizedViewerEmail && entryEmail && entryEmail === normalizedViewerEmail);
    if (matched) {
      return entry.permission === 'edit' ? 'edit' : 'view';
    }
  }

  return null;
}

export function getDocumentAccessLevel(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
  options?: { allowAdminAudit?: boolean },
): DocumentAccessLevel {
  if (!viewer || viewer.id === 'n8n-service') {
    return 'admin';
  }

  if (isDocumentOwner(doc, viewer)) {
    return 'owner';
  }

  const sharedPerm = getSharedPermission(doc, viewer);
  if (sharedPerm === 'edit') {
    return 'edit';
  }
  if (sharedPerm === 'view') {
    return 'view';
  }

  if (doc.visibility === 'shared_org') {
    return 'view';
  }

  if (options?.allowAdminAudit && viewer.role === 'admin') {
    return 'admin';
  }

  return 'none';
}

/**
 * Mô hình Riêng tư mặc định + Chia sẻ có chủ đích (Private-by-Default + Explicit Sharing):
 * - Tài liệu mặc định là 'private': CHỈ chủ sở hữu nhìn thấy.
 * - Người khác CHỈ nhìn thấy khi được chủ sở hữu thêm vào `sharedWith` hoặc chủ động bật `visibility = 'shared_org'`.
 * - Admin hệ thống có thể kiểm toán khi truy cập rõ ràng ở chế độ quản trị (allowAdminAudit).
 */
export function canUserAccessDocument(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
  options?: { allowAdminAudit?: boolean },
): boolean {
  return getDocumentAccessLevel(doc, viewer, options) !== 'none';
}

export function canUserEditDocument(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
): boolean {
  if (!viewer || viewer.id === 'n8n-service') {
    return true;
  }
  if (isDocumentOwner(doc, viewer)) {
    return true;
  }
  if (getSharedPermission(doc, viewer) === 'edit') {
    return true;
  }
  return false;
}

export function canUserManageDocument(
  doc: VisibilityCheckableDocument,
  viewer?: DocumentViewer,
): boolean {
  if (!viewer || viewer.id === 'n8n-service') {
    return true;
  }
  if (isDocumentOwner(doc, viewer)) {
    return true;
  }
  if (viewer.role === 'admin') {
    return true;
  }
  return false;
}

function buildOwnerClauses(viewer: DocumentViewer): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
  if (viewer.id && Types.ObjectId.isValid(viewer.id)) {
    clauses.push({ uploadedBy: new Types.ObjectId(viewer.id) });
  }
  if (viewer.email) {
    const normalizedEmail = viewer.email.trim().toLowerCase();
    clauses.push({ ownerEmail: normalizedEmail });
    clauses.push({ 'metadata.driveOwnerEmail': normalizedEmail });
  }
  return clauses;
}

function buildExplicitShareClauses(viewer: DocumentViewer): Record<string, unknown>[] {
  const clauses: Record<string, unknown>[] = [];
  if (viewer.id && Types.ObjectId.isValid(viewer.id)) {
    clauses.push({ 'sharedWith.userId': new Types.ObjectId(viewer.id) });
  }
  if (viewer.email) {
    const normalizedEmail = viewer.email.trim().toLowerCase();
    clauses.push({ 'sharedWith.email': normalizedEmail });
  }
  clauses.push({ visibility: 'shared_org' });
  return clauses;
}

/**
 * Tạo bộ lọc MongoDB khớp 100% với mô hình Private-by-Default + Explicit Sharing:
 * - scope = 'mine': CHỈ tài liệu của chính người dùng.
 * - scope = 'shared': CHỈ tài liệu người khác chia sẻ cho mình (hoặc chia sẻ toàn tổ chức).
 * - scope = 'org_all': toàn bộ tài liệu tổ chức (CHỈ dành cho Admin; user thường tự fallback về 'accessible').
 * - scope = 'accessible' (mặc định): tài liệu của mình ∪ tài liệu được chia sẻ với mình.
 */
export function buildVisibleDocumentsFilter(
  viewer?: DocumentViewer,
  scope: DocumentScope = 'accessible',
): Record<string, unknown> {
  if (!viewer || viewer.id === 'n8n-service') {
    return {};
  }

  if (scope === 'org_all' && viewer.role === 'admin') {
    return {};
  }

  const ownerClauses = buildOwnerClauses(viewer);
  const shareClauses = buildExplicitShareClauses(viewer);

  if (scope === 'mine') {
    if (ownerClauses.length === 0) {
      return { _id: { $exists: false } };
    }
    return { $or: ownerClauses };
  }

  if (scope === 'shared') {
    if (ownerClauses.length === 0) {
      return { $or: shareClauses };
    }
    return {
      $and: [
        { $nor: ownerClauses },
        { $or: shareClauses },
      ],
    };
  }

  // Mặc định ('accessible'): tài liệu của tôi ∪ tài liệu được chia sẻ với tôi
  const accessibleClauses = [...ownerClauses, ...shareClauses];
  return accessibleClauses.length > 0
    ? { $or: accessibleClauses }
    : { _id: { $exists: false } };
}
