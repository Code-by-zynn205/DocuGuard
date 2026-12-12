import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { DocumentContextService } from './document-context.service.js';
import {
  DocumentStatus,
  IntegrityStatus,
} from '../../database/schemas/document.schema.js';

describe('DocumentContextService - RAG Chunking, Indexing & Retrieval', () => {
  let service: DocumentContextService;
  let mockDocsModel: any;
  let mockChunksModel: any;

  beforeEach(() => {
    mockDocsModel = {
      findOne: vi.fn(),
      find: vi.fn(),
      updateOne: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({}) }),
    };
    mockChunksModel = {
      createIndexes: vi.fn().mockResolvedValue(undefined),
      deleteMany: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue({}) }),
      insertMany: vi.fn().mockResolvedValue([]),
      aggregate: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
      find: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({ exec: vi.fn().mockResolvedValue([]) }),
      }),
    };
    service = new DocumentContextService(mockDocsModel, mockChunksModel);
  });

  it('cắt văn bản dài thành nhiều đoạn có overlap và sinh normalizedTokens không dấu tiếng Việt', () => {
    const paragraph1 = 'Điều 1. Chính sách bảo mật dữ liệu và mã hóa SHA-256 của DocuGuard.\n'.repeat(12);
    const paragraph2 = 'Điều 2. Quy trình khôi phục an toàn Safe Recovery yêu cầu phê duyệt 2 lớp.\n'.repeat(12);
    const text = `${paragraph1}\n${paragraph2}`;

    const chunks = service.chunkPlainText(text, { chunkSize: 400, overlap: 80 });

    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks[0].chunkIndex).toBe(0);
    expect(chunks[0].chunkId).toBe('C1');
    expect(chunks[0].startLine).toBe(1);
    expect(chunks[0].endLine).toBeGreaterThanOrEqual(1);
    expect(chunks[0].normalizedTokens).toContain('chinh');
    expect(chunks[0].normalizedTokens).toContain('sach');
    expect(chunks[0].normalizedTokens).toContain('docuguard');
    // Kiểm tra deduplication trong normalizedTokens
    expect(new Set(chunks[0].normalizedTokens).size).toBe(chunks[0].normalizedTokens.length);
  });

  it('saveDocumentChunks xóa chunk cũ, lưu chunk mới và cập nhật metadata RAG trên Document', async () => {
    const docId = new Types.ObjectId();
    const ownerId = new Types.ObjectId();
    mockDocsModel.findOne.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue({
          _id: docId,
          title: 'Hợp đồng Viettel IDC 2026',
          fileHash: 'abc123hash',
          currentVersion: 2,
          uploadedBy: ownerId,
          ownerEmail: 'owner@docuguard.io',
          status: DocumentStatus.ACTIVE,
          metadata: { aiConfidence: 95 },
        }),
      }),
    });

    const result = await service.saveDocumentChunks({
      documentId: docId.toString(),
      source: 'n8n-rag-pipeline',
      chunks: [
        { text: 'Hợp đồng dịch vụ hạ tầng máy chủ trị giá 120 triệu VNĐ.' },
        { text: 'Thời hạn hợp đồng từ 01/01/2026 đến 31/12/2026.' },
      ],
    });

    expect(result).toEqual({
      documentId: docId.toString(),
      title: 'Hợp đồng Viettel IDC 2026',
      chunksIndexed: 2,
      fileHash: 'abc123hash',
      versionNumber: 2,
    });
    expect(mockChunksModel.deleteMany).toHaveBeenCalledWith({ documentId: docId });
    expect(mockChunksModel.insertMany).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          documentId: docId,
          documentTitle: 'Hợp đồng Viettel IDC 2026',
          chunkIndex: 0,
          chunkId: 'C1',
          source: 'n8n-rag-pipeline',
          ownerId,
          ownerEmail: 'owner@docuguard.io',
        }),
      ]),
      { ordered: true },
    );
    expect(mockDocsModel.updateOne).toHaveBeenCalledWith(
      { _id: docId },
      expect.objectContaining({
        $set: expect.objectContaining({
          'metadata.ragIndexed': true,
          'metadata.ragChunkCount': 2,
          'metadata.ragIndexedHash': 'abc123hash',
          'metadata.ragSource': 'n8n-rag-pipeline',
        }),
      }),
    );
  });

  it('retrieveChunksForRag lọc đúng phạm vi quyền truy cập và xếp hạng BM25 + khớp cụm từ', async () => {
    const viewerId = new Types.ObjectId();
    const docAId = new Types.ObjectId();
    const docBId = new Types.ObjectId();

    mockDocsModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              _id: docAId,
              title: 'Hợp đồng Cloud 2026',
              fileHash: 'hashA',
              currentVersion: 1,
              mimeType: 'text/markdown',
              fileSize: 1024,
              status: DocumentStatus.ACTIVE,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              metadata: { ragIndexed: true, ragIndexedHash: 'hashA' },
            },
            {
              _id: docBId,
              title: 'Lịch trực văn phòng',
              fileHash: 'hashB',
              currentVersion: 1,
              mimeType: 'text/plain',
              fileSize: 512,
              status: DocumentStatus.ACTIVE,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              metadata: { ragIndexed: true, ragIndexedHash: 'hashB' },
            },
          ]),
        }),
      }),
    });

    mockChunksModel.aggregate.mockReturnValue({
      exec: vi.fn().mockResolvedValue([
        { _id: docAId, fileHash: 'hashA', count: 1 },
        { _id: docBId, fileHash: 'hashB', count: 1 },
      ]),
    });

    mockChunksModel.find.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([
          {
            documentId: docAId,
            documentTitle: 'Hợp đồng Cloud 2026',
            fileHash: 'hashA',
            versionNumber: 1,
            chunkIndex: 0,
            chunkId: 'C1',
            text: 'Chi phí thuê máy chủ Cloud năm 2026 là 45 triệu đồng mỗi quý.',
            normalizedTokens: ['chi', 'phi', 'thue', 'may', 'chu', 'cloud', 'nam', '2026', '45', 'trieu', 'dong', 'moi', 'quy'],
            startLine: 1,
            endLine: 3,
          },
          {
            documentId: docBId,
            documentTitle: 'Lịch trực văn phòng',
            fileHash: 'hashB',
            versionNumber: 1,
            chunkIndex: 0,
            chunkId: 'C1',
            text: 'Lịch trực văn phòng thứ Hai và thứ Sáu hàng tuần.',
            normalizedTokens: ['lich', 'truc', 'van', 'phong', 'thu', 'hai', 'va', 'sau', 'hang', 'tuan'],
            startLine: 1,
            endLine: 2,
          },
        ]),
      }),
    });

    const results = await service.retrieveChunksForRag(
      { id: viewerId.toString(), email: 'user@docuguard.io', role: 'viewer' },
      { query: 'Chi phí thuê máy chủ Cloud 2026 là bao nhiêu?', topK: 5 },
    );

    expect(results).toHaveLength(1);
    expect(results[0].chunkId).toBe('S1');
    expect(results[0].documentTitle).toBe('Hợp đồng Cloud 2026');
    expect(results[0].score).toBeGreaterThan(0);
    // Đảm bảo chỉ truy vấn chunk của danh sách tài liệu được phép
    expect(mockChunksModel.find).toHaveBeenCalledWith({
      documentId: { $in: [docAId, docBId] },
    });
  });

  it('chống khớp nhầm trên token năm chung chung "2026" nhưng vẫn khớp chính xác tài liệu chứa Sao Bắc Đẩu & RAG-TOKEN-9941 (R2-BUG-04)', async () => {
    const viewerId = new Types.ObjectId();
    const invoiceDocId = new Types.ObjectId();
    const projectDocId = new Types.ObjectId();
    const query =
      'Ngân sách dự án Sao Bắc Đẩu 2026 và mã kiểm toán RAG-TOKEN-9941 là gì?';

    // Trường hợp 1: Kho chỉ có Hóa đơn Viettel IDC Q4 2026 (chỉ trùng năm 2026) -> PHẢI trả rỗng
    mockDocsModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              _id: invoiceDocId,
              title: 'Hoa don Viettel IDC Q4 2026',
              fileHash: 'hashInv',
              currentVersion: 1,
              mimeType: 'text/plain',
              fileSize: 512,
              status: DocumentStatus.ACTIVE,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              metadata: { ragIndexed: true, ragIndexedHash: 'hashInv' },
            },
          ]),
        }),
      }),
    });
    mockChunksModel.aggregate.mockReturnValue({
      exec: vi.fn().mockResolvedValue([
        { _id: invoiceDocId, fileHash: 'hashInv', count: 1 },
      ]),
    });
    mockChunksModel.find.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([
          {
            documentId: invoiceDocId,
            documentTitle: 'Hoa don Viettel IDC Q4 2026',
            fileHash: 'hashInv',
            versionNumber: 1,
            chunkIndex: 0,
            chunkId: 'C1',
            text: 'Hoa don Viettel IDC Q4 2026 dich vu ha tang may chu 15.500.000 VND.',
            normalizedTokens: ['hoa', 'don', 'viettel', 'idc', 'q4', '2026', 'dich', 'vu', 'ha', 'tang', 'may', 'chu', '15', '500', '000', 'vnd'],
            startLine: 1,
            endLine: 2,
          },
        ]),
      }),
    });

    const falseMatchCheck = await service.retrieveChunksForRag(
      { id: viewerId.toString(), email: 'user@docuguard.io', role: 'viewer' },
      { query, topK: 5 },
    );
    expect(falseMatchCheck).toHaveLength(0);

    // Trường hợp 2: Kho có cả Hóa đơn Viettel IDC Q4 2026 lẫn tài liệu dự án Sao Bắc Đẩu 2026 ... RAG-TOKEN-9941
    mockDocsModel.find.mockReturnValue({
      sort: vi.fn().mockReturnValue({
        lean: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue([
            {
              _id: invoiceDocId,
              title: 'Hoa don Viettel IDC Q4 2026',
              fileHash: 'hashInv',
              currentVersion: 1,
              mimeType: 'text/plain',
              fileSize: 512,
              status: DocumentStatus.ACTIVE,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              metadata: { ragIndexed: true, ragIndexedHash: 'hashInv' },
            },
            {
              _id: projectDocId,
              title: 'Kế hoạch Sao Bắc Đẩu 2026',
              fileHash: 'hashProj',
              currentVersion: 1,
              mimeType: 'text/markdown',
              fileSize: 1024,
              status: DocumentStatus.ACTIVE,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              metadata: { ragIndexed: true, ragIndexedHash: 'hashProj' },
            },
          ]),
        }),
      }),
    });
    mockChunksModel.aggregate.mockReturnValue({
      exec: vi.fn().mockResolvedValue([
        { _id: invoiceDocId, fileHash: 'hashInv', count: 1 },
        { _id: projectDocId, fileHash: 'hashProj', count: 1 },
      ]),
    });
    mockChunksModel.find.mockReturnValue({
      lean: vi.fn().mockReturnValue({
        exec: vi.fn().mockResolvedValue([
          {
            documentId: invoiceDocId,
            documentTitle: 'Hoa don Viettel IDC Q4 2026',
            fileHash: 'hashInv',
            versionNumber: 1,
            chunkIndex: 0,
            chunkId: 'C1',
            text: 'Hoa don Viettel IDC Q4 2026 dich vu ha tang may chu 15.500.000 VND.',
            normalizedTokens: ['hoa', 'don', 'viettel', 'idc', 'q4', '2026', 'dich', 'vu', 'ha', 'tang', 'may', 'chu', '15', '500', '000', 'vnd'],
            startLine: 1,
            endLine: 2,
          },
          {
            documentId: projectDocId,
            documentTitle: 'Kế hoạch Sao Bắc Đẩu 2026',
            fileHash: 'hashProj',
            versionNumber: 1,
            chunkIndex: 0,
            chunkId: 'C1',
            text: 'Ngân sách dự án Sao Bắc Đẩu 2026 là 2,4 tỷ VNĐ. Mã kiểm toán: RAG-TOKEN-9941.',
            normalizedTokens: ['ngan', 'sach', 'du', 'an', 'sao', 'bac', 'dau', '2026', 'la', 'ty', 'vnd', 'ma', 'kiem', 'toan', 'rag', 'token', '9941'],
            startLine: 1,
            endLine: 2,
          },
        ]),
      }),
    });

    const trueMatchCheck = await service.retrieveChunksForRag(
      { id: viewerId.toString(), email: 'user@docuguard.io', role: 'viewer' },
      { query, topK: 5 },
    );
    expect(trueMatchCheck).toHaveLength(1);
    expect(trueMatchCheck[0].documentTitle).toBe('Kế hoạch Sao Bắc Đẩu 2026');
    expect(trueMatchCheck[0].text).toContain('RAG-TOKEN-9941');
  });
});
