import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Types } from 'mongoose';
import { DocumentsService } from './documents.service.js';
import { IntegrityStatus, HealthStatus, DocumentStatus } from '../../database/schemas/document.schema.js';
import { AuditAction } from '../../database/schemas/audit-log.schema.js';

describe('DocumentsService - Unit Tests', () => {
  let service: DocumentsService;
  let mockDocumentModel: any;
  let mockAuditService: any;

  beforeEach(() => {
    // Mock dependencies
    mockDocumentModel = {
      findById: vi.fn(),
    };
    const mockVersionModel: any = {};
    const mockIncidentModel: any = {};
    const mockRecoveryModel: any = {};
    const mockUserModel: any = {};
    const mockN8nClient: any = {
      triggerHealthScan: vi.fn().mockResolvedValue(undefined),
      triggerIncidentWorkflow: vi.fn().mockResolvedValue(undefined),
      triggerAutoOrganize: vi.fn().mockResolvedValue(undefined),
    };
    mockAuditService = {
      logAction: vi.fn().mockResolvedValue(undefined),
    };

    service = new DocumentsService(
      mockDocumentModel,
      mockVersionModel,
      mockIncidentModel,
      mockRecoveryModel,
      mockUserModel,
      mockN8nClient,
      mockAuditService,
    );
  });

  describe('calculateHealthScore', () => {
    it('cho điểm tối đa 100 cho tài liệu hoàn hảo (có mô tả, dung lượng > 0, nguyên vẹn, hạn xa)', () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 90);

      const result = service.calculateHealthScore({
        description: 'Tài liệu hợp đồng đầy đủ thông tin chi tiết',
        expiresAt: futureDate,
        fileSize: 1024,
        integrityStatus: IntegrityStatus.INTACT,
      });

      expect(result.score).toBe(100);
      expect(result.status).toBe(HealthStatus.HEALTHY);
      expect(result.deductions.length).toBe(0);
    });

    it('trừ 10 điểm khi tài liệu thiếu phần mô tả', () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 90);

      const result = service.calculateHealthScore({
        description: '',
        expiresAt: futureDate,
        fileSize: 1024,
        integrityStatus: IntegrityStatus.INTACT,
      });

      expect(result.score).toBe(90);
      expect(result.status).toBe(HealthStatus.HEALTHY);
      expect(result.deductions.some((d) => d.rule === 'MISSING_DESCRIPTION')).toBe(true);
    });

    it('trừ 35 điểm khi tài liệu đã hết hạn (chuyển sang warning hoặc critical)', () => {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 10);

      const result = service.calculateHealthScore({
        description: 'Mô tả hợp đồng',
        expiresAt: pastDate,
        fileSize: 1024,
        integrityStatus: IntegrityStatus.INTACT,
      });

      expect(result.score).toBe(65);
      expect(result.status).toBe(HealthStatus.WARNING);
      expect(result.deductions.some((d) => d.rule === 'EXPIRED')).toBe(true);
    });

    it('trừ 15 điểm khi tài liệu sắp hết hạn trong vòng 30 ngày', () => {
      const soonDate = new Date();
      soonDate.setDate(soonDate.getDate() + 15);

      const result = service.calculateHealthScore({
        description: 'Mô tả hợp đồng',
        expiresAt: soonDate,
        fileSize: 1024,
        integrityStatus: IntegrityStatus.INTACT,
      });

      expect(result.score).toBe(85);
      expect(result.status).toBe(HealthStatus.HEALTHY);
      expect(result.deductions.some((d) => d.rule === 'EXPIRING_SOON')).toBe(true);
    });

    it('trừ 50 điểm và gán trạng thái critical khi tệp bị xâm phạm toàn vẹn (tampered)', () => {
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 90);

      const result = service.calculateHealthScore({
        description: 'Mô tả hợp đồng',
        expiresAt: futureDate,
        fileSize: 1024,
        integrityStatus: IntegrityStatus.TAMPERED,
      });

      expect(result.score).toBe(50);
      expect(result.status).toBe(HealthStatus.WARNING);
      expect(result.deductions.some((d) => d.rule === 'INTEGRITY_TAMPERED')).toBe(true);
    });

    it('tổng hợp nhiều lỗi khiến điểm rơi xuống critical (< 50)', () => {
      const pastDate = new Date();
      pastDate.setDate(pastDate.getDate() - 10);

      const result = service.calculateHealthScore({
        description: '', // -10
        expiresAt: pastDate, // -35
        fileSize: 0, // -50
        integrityStatus: IntegrityStatus.TAMPERED, // -50
      });

      expect(result.score).toBe(0);
      expect(result.status).toBe(HealthStatus.CRITICAL);
      expect(result.deductions.length).toBe(4);
    });
  });

  describe('updateFolder & applyClassification', () => {
    const createMockDoc = (overrides: Record<string, unknown> = {}) => {
      const doc: any = {
        _id: new Types.ObjectId(),
        title: 'Hồ sơ kế hoạch Q4',
        folderPath: 'Tài liệu chung',
        category: 'other',
        department: 'Chung',
        status: DocumentStatus.ACTIVE,
        visibility: 'private',
        uploadedBy: new Types.ObjectId(),
        ownerEmail: 'owner@docuguard.io',
        sharedWith: [],
        tags: [],
        metadata: {
          aiConfidence: 68,
          needsClassificationReview: true,
          classifiedBy: 'groq-ai-agent',
        },
        markModified: vi.fn(),
        save: vi.fn().mockResolvedValue(undefined),
        toObject() {
          const { markModified, save, toObject, ...rest } = this;
          return { ...rest };
        },
        ...overrides,
      };
      return doc;
    };

    it('chặn người dùng chỉ có quyền view (view-only) đổi thư mục bằng ForbiddenException', async () => {
      const viewerId = new Types.ObjectId().toString();
      const doc = createMockDoc({
        sharedWith: [{ userId: new Types.ObjectId(viewerId), email: 'viewer@docuguard.io', permission: 'view' }],
      });
      mockDocumentModel.findById.mockReturnValue({ exec: vi.fn().mockResolvedValue(doc) });

      await expect(
        service.updateFolder(
          doc._id.toString(),
          { folderPath: 'Tài chính & Hóa đơn' },
          { id: viewerId, email: 'viewer@docuguard.io', role: 'viewer' },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('từ chối folderPath trống bằng BadRequestException', async () => {
      const ownerId = new Types.ObjectId().toString();
      const doc = createMockDoc({ uploadedBy: new Types.ObjectId(ownerId) });
      mockDocumentModel.findById.mockReturnValue({ exec: vi.fn().mockResolvedValue(doc) });

      await expect(
        service.updateFolder(
          doc._id.toString(),
          { folderPath: '   ' },
          { id: ownerId, email: 'owner@docuguard.io', role: 'viewer' },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('cho phép chủ sở hữu xác nhận duyệt phân loại AI và ghi AuditLog document.folder_updated', async () => {
      const ownerId = new Types.ObjectId().toString();
      const doc = createMockDoc({ uploadedBy: new Types.ObjectId(ownerId) });
      mockDocumentModel.findById.mockReturnValue({ exec: vi.fn().mockResolvedValue(doc) });

      const result = await service.updateFolder(
        doc._id.toString(),
        { folderPath: 'Tài chính & Hóa đơn', approveReview: true },
        { id: ownerId, email: 'owner@docuguard.io', role: 'viewer' },
      );

      expect(doc.folderPath).toBe('Tài chính & Hóa đơn');
      expect(doc.organizedReason).toBe('Người dùng đã xác nhận phân loại AI');
      expect(doc.metadata.needsClassificationReview).toBe(false);
      expect(doc.metadata.classificationApprovedBy).toBe('owner@docuguard.io');
      expect(doc.metadata.classificationApprovedAt).toBeTruthy();
      expect(doc.markModified).toHaveBeenCalledWith('metadata');
      expect(doc.save).toHaveBeenCalledTimes(1);
      expect(mockAuditService.logAction).toHaveBeenCalledWith(
        expect.objectContaining({
          action: AuditAction.DOCUMENT_UPDATE,
          metadata: expect.objectContaining({ rawAction: 'document.folder_updated' }),
        }),
      );
      expect(result.folderPath).toBe('Tài chính & Hóa đơn');
      expect(result.isOwner).toBe(true);
    });

    it('cho phép người được chia sẻ quyền edit chọn thư mục thủ công', async () => {
      const editorId = new Types.ObjectId().toString();
      const doc = createMockDoc({
        sharedWith: [{ userId: new Types.ObjectId(editorId), email: 'editor@docuguard.io', permission: 'edit' }],
      });
      mockDocumentModel.findById.mockReturnValue({ exec: vi.fn().mockResolvedValue(doc) });

      const result = await service.updateFolder(
        doc._id.toString(),
        { folderPath: 'Dự án & Kỹ thuật', approveReview: false },
        { id: editorId, email: 'editor@docuguard.io', role: 'viewer' },
      );

      expect(doc.folderPath).toBe('Dự án & Kỹ thuật');
      expect(doc.organizedReason).toBe('Người dùng chọn thư mục thủ công');
      expect(doc.metadata.needsClassificationReview).toBe(false);
      expect(result.accessLevel).toBe('edit');
    });

    it('lưu classifiedBy vào doc.metadata khi applyClassification được gọi từ AI Agent', async () => {
      const doc = createMockDoc({ metadata: {} });
      mockDocumentModel.findById.mockReturnValue({ exec: vi.fn().mockResolvedValue(doc) });

      const result = await service.applyClassification(
        doc._id.toString(),
        {
          folderPath: 'Hợp đồng & Pháp lý',
          confidence: 92,
          needsReview: false,
          classifiedBy: 'groq-ai-agent',
          triggerSource: 'n8n',
        },
        { id: 'n8n-service', email: 'n8n-bot@docuguard.io', role: 'admin' },
      );

      expect(doc.metadata.classifiedBy).toBe('groq-ai-agent');
      expect(doc.metadata.aiConfidence).toBe(92);
      expect(doc.metadata.needsClassificationReview).toBe(false);
      expect(result.classifiedBy).toBe('groq-ai-agent');
    });
  });
});
