import { describe, it, expect, beforeEach, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AiChatService } from './ai-chat.service.js';

describe('AiChatService - RAG Security & Permission Scoping', () => {
  let service: AiChatService;
  let mockDocsModel: any;
  let mockUsersModel: any;
  let mockDocumentContext: any;

  beforeEach(() => {
    const mockSessionsModel: any = { createIndexes: vi.fn() };
    const mockMessagesModel: any = { createIndexes: vi.fn() };
    mockDocsModel = {
      findById: vi.fn(),
    };
    mockUsersModel = {
      findById: vi.fn(),
      findOne: vi.fn(),
    };
    mockDocumentContext = {
      ensureIndexes: vi.fn().mockResolvedValue(undefined),
      saveDocumentChunks: vi.fn().mockResolvedValue({
        documentId: 'doc-1',
        title: 'Test',
        chunksIndexed: 2,
        fileHash: 'h1',
        versionNumber: 1,
      }),
      retrieveChunksForRag: vi.fn().mockResolvedValue([]),
      getRagStatus: vi.fn().mockResolvedValue({
        totalEligibleDocs: 3,
        indexedDocs: 3,
        totalChunks: 12,
      }),
      reindexViewerVault: vi.fn(),
    };
    const mockGemini: any = {
      assertAvailable: vi.fn(),
      isDocumentContextAvailable: vi.fn().mockReturnValue(true),
    };

    service = new AiChatService(
      mockSessionsModel,
      mockMessagesModel,
      mockDocsModel,
      mockUsersModel,
      mockDocumentContext,
      mockGemini,
    );
  });

  it('ngăn leo thang đặc quyền: user JWT thường không thể giả mạo targetUserId/targetEmail khi gọi retrieveRag', async () => {
    const callerId = new Types.ObjectId().toString();
    const victimId = new Types.ObjectId().toString();
    const caller = {
      id: callerId,
      email: 'viewer@docuguard.io',
      role: 'viewer',
      fullName: 'Viewer',
    };

    await service.retrieveRag(caller, {
      query: 'hợp đồng mật',
      targetUserId: victimId,
      targetEmail: 'victim@docuguard.io',
      targetRole: 'admin',
      topK: 5,
    });

    expect(mockUsersModel.findById).not.toHaveBeenCalled();
    expect(mockUsersModel.findOne).not.toHaveBeenCalled();
    expect(mockDocumentContext.retrieveChunksForRag).toHaveBeenCalledWith(
      caller,
      { query: 'hợp đồng mật', documentId: undefined, topK: 5 },
      undefined,
    );
  });

  it('cho phép n8n-service tra cứu đúng người dùng đích để cô lập dữ liệu khi gọi retrieveRag', async () => {
    const aliceId = new Types.ObjectId();
    mockUsersModel.findOne.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: aliceId,
            email: 'alice@docuguard.io',
            role: 'viewer',
          }),
        }),
      }),
    });

    await service.retrieveRag(
      {
        id: 'n8n-service',
        email: 'n8n-bot@docuguard.io',
        role: 'admin',
        fullName: 'n8n',
      },
      {
        query: 'ngân sách quý 4',
        targetEmail: 'alice@docuguard.io',
        topK: 4,
      },
    );

    expect(mockDocumentContext.retrieveChunksForRag).toHaveBeenCalledWith(
      {
        id: aliceId.toString(),
        email: 'alice@docuguard.io',
        role: 'viewer',
      },
      { query: 'ngân sách quý 4', documentId: undefined, topK: 4 },
      undefined,
    );
  });

  it('chặn user chỉ có quyền view ghi đè chunks qua saveRagChunks bằng ForbiddenException', async () => {
    const docId = new Types.ObjectId();
    const ownerId = new Types.ObjectId();
    const viewerId = new Types.ObjectId();
    mockDocsModel.findById.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: docId,
          uploadedBy: ownerId,
          ownerEmail: 'owner@docuguard.io',
          visibility: 'private',
          sharedWith: [{ userId: viewerId, email: 'viewer@docuguard.io', permission: 'view' }],
        }),
      }),
    });

    await expect(
      service.saveRagChunks(
        {
          id: viewerId.toString(),
          email: 'viewer@docuguard.io',
          role: 'viewer',
          fullName: 'Viewer',
        },
        {
          documentId: docId.toString(),
          chunks: [{ text: 'Đoạn thử nghiệm' }],
        },
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(mockDocumentContext.saveDocumentChunks).not.toHaveBeenCalled();
  });

  it('cho phép n8n-service lưu chunks qua saveRagChunks', async () => {
    const docId = new Types.ObjectId().toString();
    const res = await service.saveRagChunks(
      {
        id: 'n8n-service',
        email: 'n8n-bot@docuguard.io',
        role: 'admin',
        fullName: 'n8n',
      },
      {
        documentId: docId,
        source: 'n8n-rag-pipeline',
        chunks: [{ text: 'Đoạn nội dung từ pipeline RAG' }],
      },
    );

    expect(res.chunksIndexed).toBe(2);
    expect(mockDocumentContext.saveDocumentChunks).toHaveBeenCalledTimes(1);
  });
});
