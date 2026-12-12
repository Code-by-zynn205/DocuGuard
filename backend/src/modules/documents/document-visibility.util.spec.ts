import { describe, it, expect } from 'vitest';
import { Types } from 'mongoose';
import {
  buildVisibleDocumentsFilter,
  canUserAccessDocument,
  isPersonalDriveDocument,
} from './document-visibility.util.js';

describe('document-visibility.util', () => {
  const ownerId = new Types.ObjectId().toString();
  const otherUserId = new Types.ObjectId().toString();

  const ownerViewer = { id: ownerId, email: 'vy@vku.udn.vn', role: 'admin' };
  const otherViewer = { id: otherUserId, email: 'ha@gmail.com', role: 'viewer' };
  const otherAdmin = { id: otherUserId, email: 'admin2@company.vn', role: 'admin' };

  it('nhận diện đúng tài liệu Google Drive cá nhân và không nhầm với tài liệu kho chung Web Clipper', () => {
    expect(isPersonalDriveDocument({ metadata: { driveFileId: 'drv-2' } })).toBe(true);
    expect(isPersonalDriveDocument({ metadata: { source: 'google_drive' } })).toBe(true);
    expect(isPersonalDriveDocument({ tags: ['google-drive', 'synced'] })).toBe(true);
    // Tài liệu Web Clipper kho chung có driveFileId sao lưu nhưng không thuộc Drive cá nhân
    expect(
      isPersonalDriveDocument({
        driveFileId: 'backup-id',
        metadata: { clippedFromBrowser: true },
        tags: ['web-clipper'],
      }),
    ).toBe(false);
    expect(isPersonalDriveDocument({ isConfidential: false, metadata: {} })).toBe(false);
  });

  it('ẩn tài liệu Google Drive cá nhân với mọi tài khoản khác kể cả admin khác', () => {
    const driveDoc = {
      uploadedBy: new Types.ObjectId(ownerId),
      ownerEmail: 'vy@vku.udn.vn',
      metadata: { driveFileId: 'drive-abc' },
      isConfidential: false,
    };

    expect(canUserAccessDocument(driveDoc, ownerViewer)).toBe(true);
    expect(canUserAccessDocument(driveDoc, otherViewer)).toBe(false);
    expect(canUserAccessDocument(driveDoc, otherAdmin)).toBe(false);
  });

  it('ẩn tài liệu tối mật của người khác với viewer, nhưng cho phép chủ sở hữu và admin', () => {
    const secretDoc = {
      uploadedBy: new Types.ObjectId(ownerId),
      isConfidential: true,
      metadata: {},
    };

    expect(canUserAccessDocument(secretDoc, ownerViewer)).toBe(true);
    expect(canUserAccessDocument(secretDoc, otherAdmin)).toBe(true);
    expect(canUserAccessDocument(secretDoc, otherViewer)).toBe(false);
  });

  it('cho phép mọi người dùng đăng nhập xem tài liệu kho chung doanh nghiệp', () => {
    const sharedDoc = {
      isConfidential: false,
      metadata: {},
    };

    expect(canUserAccessDocument(sharedDoc, ownerViewer)).toBe(true);
    expect(canUserAccessDocument(sharedDoc, otherViewer)).toBe(true);
  });

  it('tạo bộ lọc MongoDB rỗng cho n8n/system và có $and chặt chẽ cho người dùng thường', () => {
    expect(buildVisibleDocumentsFilter(undefined)).toEqual({});
    expect(buildVisibleDocumentsFilter({ id: 'n8n-service', role: 'admin' })).toEqual({});

    const viewerFilter = buildVisibleDocumentsFilter(otherViewer);
    expect(Array.isArray(viewerFilter.$and)).toBe(true);
    expect((viewerFilter.$and as unknown[]).length).toBe(2);

    const adminFilter = buildVisibleDocumentsFilter(ownerViewer);
    expect(Array.isArray(adminFilter.$and)).toBe(true);
    expect((adminFilter.$and as unknown[]).length).toBe(1);
  });
});
