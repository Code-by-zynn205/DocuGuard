import { describe, it, expect } from 'vitest';
import { Types } from 'mongoose';
import {
  buildVisibleDocumentsFilter,
  canUserAccessDocument,
  canUserEditDocument,
  canUserManageDocument,
  getDocumentAccessLevel,
  isPersonalDriveDocument,
} from './document-visibility.util.js';

describe('document-visibility.util (Private-by-Default + Explicit Sharing)', () => {
  const ownerId = new Types.ObjectId().toString();
  const viewerId = new Types.ObjectId().toString();
  const editorId = new Types.ObjectId().toString();
  const otherAdminId = new Types.ObjectId().toString();

  const ownerUser = { id: ownerId, email: 'vy@vku.udn.vn', role: 'admin' };
  const viewerUser = { id: viewerId, email: 'ha@gmail.com', role: 'viewer' };
  const editorUser = { id: editorId, email: 'an@gmail.com', role: 'viewer' };
  const otherAdmin = { id: otherAdminId, email: 'admin2@company.vn', role: 'admin' };

  it('nhận diện đúng tài liệu Google Drive cá nhân', () => {
    expect(isPersonalDriveDocument({ metadata: { driveFileId: 'drv-2' } })).toBe(true);
    expect(isPersonalDriveDocument({ metadata: { source: 'google_drive' } })).toBe(true);
    expect(isPersonalDriveDocument({ tags: ['google-drive', 'synced'] })).toBe(true);
    expect(isPersonalDriveDocument({ visibility: 'private', metadata: {} })).toBe(false);
  });

  it('ẩn hoàn toàn tài liệu riêng tư (kể cả Web Clipper không gán shared) với tài khoản khác', () => {
    const privateDoc = {
      uploadedBy: new Types.ObjectId(ownerId),
      ownerEmail: 'vy@vku.udn.vn',
      visibility: 'private',
      sharedWith: [],
      metadata: { clippedFromBrowser: true },
    };

    expect(canUserAccessDocument(privateDoc, ownerUser)).toBe(true);
    expect(canUserEditDocument(privateDoc, ownerUser)).toBe(true);
    expect(canUserManageDocument(privateDoc, ownerUser)).toBe(true);

    expect(canUserAccessDocument(privateDoc, viewerUser)).toBe(false);
    expect(canUserEditDocument(privateDoc, viewerUser)).toBe(false);
    expect(canUserManageDocument(privateDoc, viewerUser)).toBe(false);

    // Admin khác cũng không thấy nếu không bật allowAdminAudit
    expect(canUserAccessDocument(privateDoc, otherAdmin)).toBe(false);
    expect(canUserAccessDocument(privateDoc, otherAdmin, { allowAdminAudit: true })).toBe(true);
  });

  it('cho phép tài khoản thường (viewer) toàn quyền trên tài liệu DO CHÍNH HỌ sở hữu', () => {
    const ownDoc = {
      uploadedBy: new Types.ObjectId(viewerId),
      ownerEmail: 'ha@gmail.com',
      visibility: 'private',
      sharedWith: [],
    };

    expect(getDocumentAccessLevel(ownDoc, viewerUser)).toBe('owner');
    expect(canUserAccessDocument(ownDoc, viewerUser)).toBe(true);
    expect(canUserEditDocument(ownDoc, viewerUser)).toBe(true);
    expect(canUserManageDocument(ownDoc, viewerUser)).toBe(true);
  });

  it('phân biệt chặt chẽ quyền Chỉ xem (view) và Chỉnh sửa (edit) trên tài liệu được chia sẻ', () => {
    const sharedDoc = {
      uploadedBy: new Types.ObjectId(ownerId),
      ownerEmail: 'vy@vku.udn.vn',
      visibility: 'private',
      sharedWith: [
        { userId: new Types.ObjectId(viewerId), email: 'ha@gmail.com', permission: 'view' },
        { userId: new Types.ObjectId(editorId), email: 'an@gmail.com', permission: 'edit' },
      ],
    };

    // Viewer được chia sẻ chỉ xem -> xem được, KHÔNG sửa/quản lý được
    expect(getDocumentAccessLevel(sharedDoc, viewerUser)).toBe('view');
    expect(canUserAccessDocument(sharedDoc, viewerUser)).toBe(true);
    expect(canUserEditDocument(sharedDoc, viewerUser)).toBe(false);
    expect(canUserManageDocument(sharedDoc, viewerUser)).toBe(false);

    // Editor được chia sẻ quyền sửa -> xem & sửa được, KHÔNG xóa/đổi chia sẻ
    expect(getDocumentAccessLevel(sharedDoc, editorUser)).toBe('edit');
    expect(canUserAccessDocument(sharedDoc, editorUser)).toBe(true);
    expect(canUserEditDocument(sharedDoc, editorUser)).toBe(true);
    expect(canUserManageDocument(sharedDoc, editorUser)).toBe(false);
  });

  it('chỉ mở toàn tổ chức khi visibility là shared_org', () => {
    const orgSharedDoc = {
      uploadedBy: new Types.ObjectId(ownerId),
      ownerEmail: 'vy@vku.udn.vn',
      visibility: 'shared_org',
      sharedWith: [],
    };

    expect(canUserAccessDocument(orgSharedDoc, viewerUser)).toBe(true);
    expect(canUserEditDocument(orgSharedDoc, viewerUser)).toBe(false);
  });

  it('tạo bộ lọc MongoDB chính xác cho từng phạm vi mine / shared / accessible / org_all', () => {
    expect(buildVisibleDocumentsFilter(undefined)).toEqual({});
    expect(buildVisibleDocumentsFilter({ id: 'n8n-service', role: 'admin' })).toEqual({});

    const mineFilter = buildVisibleDocumentsFilter(viewerUser, 'mine');
    expect(Array.isArray(mineFilter.$or)).toBe(true);

    const sharedFilter = buildVisibleDocumentsFilter(viewerUser, 'shared');
    expect(Array.isArray(sharedFilter.$and)).toBe(true);

    const accessibleFilter = buildVisibleDocumentsFilter(viewerUser, 'accessible');
    expect(Array.isArray(accessibleFilter.$or)).toBe(true);

    // Chỉ Admin mới lấy được org_all = {}
    expect(buildVisibleDocumentsFilter(ownerUser, 'org_all')).toEqual({});
    expect(buildVisibleDocumentsFilter(viewerUser, 'org_all')).toEqual(accessibleFilter);
  });
});
