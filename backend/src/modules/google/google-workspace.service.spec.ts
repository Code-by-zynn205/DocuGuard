import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { GoogleWorkspaceService } from './google-workspace.service.js';
import { DocumentStatus } from '../../database/schemas/document.schema.js';

describe('GoogleWorkspaceService - Drive INBOX Safety Lock & Ingestion', () => {
  let service: GoogleWorkspaceService;
  let mockUserModel: any;
  let mockDocModel: any;
  let mockVersionModel: any;
  let mockIncidentModel: any;
  let mockN8nClient: any;
  let mockAuditService: any;
  let mockOcrService: any;
  const originalFetch = globalThis.fetch;

  const ownerUserId = new Types.ObjectId();
  const sampleUser: any = {
    _id: ownerUserId,
    email: 'owner@docuguard.io',
    fullName: 'Owner Test',
    googleAccessToken: 'mock-access-token',
    googleTokenExpiresAt: new Date(Date.now() + 3600_000),
    save: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    mockUserModel = {
      findById: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(sampleUser) }),
      findOne: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue(sampleUser),
        sort: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue(sampleUser) }),
      }),
      find: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([sampleUser]) }),
    };

    mockDocModel = {
      findOne: vi.fn(),
      find: vi.fn(),
      countDocuments: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockImplementation(async (payload) => ({
        ...payload,
        _id: new Types.ObjectId(),
      })),
    };

    mockVersionModel = {
      create: vi.fn().mockResolvedValue({}),
    };

    mockIncidentModel = {
      create: vi.fn().mockResolvedValue({}),
    };

    mockN8nClient = {
      triggerAutoOrganize: vi.fn().mockResolvedValue(true),
      triggerIncidentWorkflow: vi.fn().mockResolvedValue(true),
    };

    mockAuditService = {
      logAction: vi.fn().mockResolvedValue({}),
    };

    mockOcrService = {
      extractTextForFile: vi.fn().mockResolvedValue({
        text: 'HOA DON GTGT Viettel IDC 15.000.000 VND',
        usedOcr: true,
        pagesProcessed: 1,
        engine: 'tesseract-vie+eng',
        ocrAvailable: true,
      }),
    };

    service = new GoogleWorkspaceService(
      mockUserModel,
      mockDocModel,
      mockVersionModel,
      mockIncidentModel,
      mockN8nClient,
      mockAuditService,
      undefined,
      mockOcrService,
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('HARD SAFETY LOCK: từ chối di chuyển tệp Drive cũ không có metadata.ingestedFromDriveInbox === true', async () => {
    const legacyDoc = {
      _id: new Types.ObjectId(),
      driveFileId: 'drive-legacy-001',
      ownerEmail: 'owner@docuguard.io',
      uploadedBy: ownerUserId,
      status: DocumentStatus.ACTIVE,
      metadata: {
        driveFileId: 'drive-legacy-001',
      },
    };
    mockDocModel.findOne.mockReturnValue({ exec: vi.fn().mockResolvedValue(legacyDoc) });
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as any;

    const result = await service.moveDriveInboxFile({
      documentId: legacyDoc._id.toString(),
      folderPath: 'Tài chính & Hóa đơn',
    });

    expect(result.moved).toBe(false);
    expect(result.reason).toContain('DocuGuard INBOX');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('ingestDriveInboxForUser chỉ truy vấn đúng thư mục DocuGuard INBOX và chạy OCR cho ảnh chụp', async () => {
    mockDocModel.findOne.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue(null),
        }),
      }),
    });

    const requestedUrls: string[] = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      requestedUrls.push(String(url));
      if (String(url).includes('DocuGuard%20INBOX')) {
        return {
          ok: true,
          json: async () => ({
            files: [
              {
                id: 'inbox-folder-999',
                name: 'DocuGuard INBOX',
                webViewLink: 'https://drive.google.com/drive/folders/inbox-folder-999',
              },
            ],
          }),
        };
      }
      if (String(url).includes('inbox-folder-999')) {
        return {
          ok: true,
          json: async () => ({
            files: [
              {
                id: 'inbox-img-1',
                name: 'hoa-don-chup.jpg',
                mimeType: 'image/jpeg',
                size: '2048',
                webViewLink: 'https://drive.google.com/file/d/inbox-img-1/view',
              },
            ],
          }),
        };
      }
      if (String(url).includes('inbox-img-1?alt=media')) {
        return {
          ok: true,
          arrayBuffer: async () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]).buffer,
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    }) as any;

    const result = await service.ingestDriveInboxForUser(sampleUser);

    expect(result.ingestedCount).toBe(1);
    expect(result.inboxFolderId).toBe('inbox-folder-999');
    expect(result.items[0].ocrUsed).toBe(true);
    expect(mockOcrService.extractTextForFile).toHaveBeenCalledTimes(1);
    expect(mockDocModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        visibility: 'private',
        driveFileId: 'inbox-img-1',
        folderPath: 'Tài liệu chung',
        metadata: expect.objectContaining({
          ingestedFromDriveInbox: true,
          driveInboxParentId: 'inbox-folder-999',
          ocrText: 'HOA DON GTGT Viettel IDC 15.000.000 VND',
        }),
      }),
    );

    // Đảm bảo query liệt kê file CHỈ lọc theo 'inbox-folder-999' in parents
    const listCallUrl = requestedUrls.find((u) => u.includes('in%20parents') || u.includes('in+parents'));
    expect(listCallUrl).toBeTruthy();
    const decodedQuery = new URL(listCallUrl!).searchParams.get('q') || '';
    expect(decodedQuery).toContain("'inbox-folder-999' in parents");
    expect(decodedQuery).toContain("mimeType != 'application/vnd.google-apps.folder'");
    expect(decodedQuery).toContain('trashed = false');
  });

  it('di chuyển tệp hợp lệ có ingestedFromDriveInbox === true sang DocuGuard/Tai-Chinh-Hoa-Don', async () => {
    const inboxDoc: any = {
      _id: new Types.ObjectId(),
      driveFileId: 'inbox-file-777',
      ownerEmail: 'owner@docuguard.io',
      uploadedBy: ownerUserId,
      folderPath: 'Tài chính & Hóa đơn',
      category: 'financial',
      status: DocumentStatus.ACTIVE,
      metadata: {
        ingestedFromDriveInbox: true,
        driveInboxParentId: 'inbox-folder-999',
      },
      markModified: vi.fn(),
      save: vi.fn().mockResolvedValue(undefined),
    };
    mockDocModel.findOne.mockReturnValue({ exec: vi.fn().mockResolvedValue(inboxDoc) });

    let patchCalledUrl = '';
    globalThis.fetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const sUrl = String(url);
      if (sUrl.includes("name%20%3D%20'DocuGuard'")) {
        return { ok: true, json: async () => ({ files: [{ id: 'root-dg-1' }] }) };
      }
      if (sUrl.includes("name%20%3D%20'Tai-Chinh-Hoa-Don'")) {
        return { ok: true, json: async () => ({ files: [{ id: 'sub-fin-2' }] }) };
      }
      if (sUrl.includes('inbox-file-777?fields=id,parents,webViewLink')) {
        return {
          ok: true,
          json: async () => ({
            id: 'inbox-file-777',
            parents: ['inbox-folder-999'],
            webViewLink: 'https://drive.google.com/file/d/inbox-file-777/view',
          }),
        };
      }
      if (init?.method === 'PATCH' && sUrl.includes('inbox-file-777')) {
        patchCalledUrl = sUrl;
        return {
          ok: true,
          json: async () => ({
            id: 'inbox-file-777',
            parents: ['sub-fin-2'],
            webViewLink: 'https://drive.google.com/file/d/inbox-file-777/view',
          }),
        };
      }
      throw new Error(`Unexpected URL: ${sUrl} (${init?.method || 'GET'})`);
    }) as any;

    const result = await service.moveDriveInboxFile({
      documentId: inboxDoc._id.toString(),
      folderPath: 'Tài chính & Hóa đơn',
      needsReview: false,
    });

    expect(result.moved).toBe(true);
    expect(result.targetFolderName).toBe('Tai-Chinh-Hoa-Don');
    expect(patchCalledUrl).toContain('addParents=sub-fin-2');
    expect(patchCalledUrl).toContain('removeParents=inbox-folder-999');
    expect(inboxDoc.metadata.driveMovedFolder).toBe('Tai-Chinh-Hoa-Don');
    expect(inboxDoc.save).toHaveBeenCalledTimes(1);
  });
});
