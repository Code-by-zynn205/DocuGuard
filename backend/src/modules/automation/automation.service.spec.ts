import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AutomationService } from './automation.service.js';
import { WorkflowType } from '../../database/schemas/automation-log.schema.js';

describe('AutomationService - n8n Workflow Triggers', () => {
  let service: AutomationService;
  let workflowsCol: any;
  let documentsCol: any;
  let usersCol: any;
  let mockLogModel: any;
  let mockN8nClient: any;

  const sampleDoc = {
    _id: { toString: () => '6af77f8846bf5f8c38e73823' },
    title: 'Hợp đồng bảo mật NDA',
    ownerEmail: 'vyltn.23ite@vku.udn.vn',
    isConfidential: true,
  };

  beforeEach(() => {
    workflowsCol = {
      countDocuments: vi.fn().mockResolvedValue(4),
      insertMany: vi.fn(),
      findOne: vi.fn(),
      updateOne: vi.fn().mockResolvedValue({}),
      find: vi.fn().mockReturnValue({
        toArray: vi.fn().mockResolvedValue([]),
      }),
    };
    documentsCol = {
      findOne: vi.fn().mockResolvedValue(sampleDoc),
    };
    usersCol = {
      findOne: vi.fn().mockResolvedValue({ email: 'vyltn.23ite@vku.udn.vn' }),
    };

    const mockConnection: any = {
      collection: vi.fn((name: string) => {
        if (name === 'automation_workflows') return workflowsCol;
        if (name === 'documents') return documentsCol;
        if (name === 'users') return usersCol;
        return {};
      }),
    };

    mockLogModel = {
      create: vi.fn().mockResolvedValue({}),
      find: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          limit: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };

    mockN8nClient = {
      triggerHealthScan: vi.fn().mockResolvedValue(true),
      triggerIncidentWorkflow: vi.fn().mockResolvedValue(true),
      triggerSafeRecovery: vi.fn().mockResolvedValue(true),
      triggerWebClipper: vi.fn().mockResolvedValue(true),
      triggerPdfClassify: vi.fn().mockResolvedValue(true),
      triggerInvoiceAudit: vi.fn().mockResolvedValue(true),
      triggerContractExpirySentinel: vi.fn().mockResolvedValue(true),
      triggerErrorDeadLetterGuard: vi.fn().mockResolvedValue(true),
      triggerAutoOrganize: vi.fn().mockResolvedValue(true),
      triggerContinuousIntegrityWatch: vi.fn().mockResolvedValue(true),
      triggerDriveInboxIngest: vi.fn().mockResolvedValue(true),
    };

    service = new AutomationService(mockConnection, mockLogModel, mockN8nClient);
  });

  it('gửi kèm documentId thật khi kích hoạt Safe Recovery', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-safe-recovery',
      name: 'Safe Recovery',
      workflowKey: 'safe-recovery',
      workflowType: WorkflowType.RENEWAL_REMINDER,
      webhookPath: '/webhook/safe-recovery',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-safe-recovery', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerSafeRecovery).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: '6af77f8846bf5f8c38e73823',
        ownerEmail: 'vyltn.23ite@vku.udn.vn',
      }),
    );
  });

  it('gửi payload n8n-automation-test hợp lệ khi kích hoạt Web Clipper', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-web-clipper',
      name: 'Smart Web Clipper AI',
      workflowKey: 'web-clipper',
      workflowType: WorkflowType.WORKFLOW_MONITOR,
      webhookPath: '/webhook/web-clipper',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-web-clipper', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerWebClipper).toHaveBeenCalledWith(
      expect.objectContaining({
        sourcePlatform: 'n8n-automation-test',
        selectedText: expect.any(String),
        userEmail: 'vyltn.23ite@vku.udn.vn',
      }),
    );
  });

  it('báo thất bại trung thực khi webhook n8n không phản hồi', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-incident-resolution',
      name: 'Incident Resolution',
      workflowKey: 'incident-resolution',
      workflowType: WorkflowType.AUTO_REMEDIATION,
      webhookPath: '/webhook/incident-resolution',
      isActive: true,
    });
    mockN8nClient.triggerIncidentWorkflow.mockResolvedValue(false);

    const result = await service.triggerWorkflow('wf-incident-resolution', 'manual');

    expect(result.success).toBe(false);
    expect(String(result.details?.error)).toContain('/webhook/incident-resolution');
  });

  it('gửi documentId thật khi kích hoạt PDF Classify & Auto-Rename', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-pdf-classify',
      name: 'DocuGuard — Phân Loại PDF & Chuẩn Hóa Tên (AI)',
      workflowKey: 'pdf-classify-rename',
      workflowType: WorkflowType.WORKFLOW_MONITOR,
      webhookPath: '/webhook/pdf-classify-rename',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-pdf-classify', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerPdfClassify).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: '6af77f8846bf5f8c38e73823',
        ownerEmail: 'vyltn.23ite@vku.udn.vn',
      }),
    );
  });

  it('gửi documentId hóa đơn khi kích hoạt Invoice AI Audit', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-invoice-audit',
      name: 'DocuGuard — Kế Toán AI Bóc Tách & Kiểm Toán Hóa Đơn',
      workflowKey: 'invoice-audit',
      workflowType: WorkflowType.AUTO_REMEDIATION,
      webhookPath: '/webhook/invoice-audit',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-invoice-audit', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerInvoiceAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        documentId: '6af77f8846bf5f8c38e73823',
        ownerEmail: 'vyltn.23ite@vku.udn.vn',
      }),
    );
  });

  it('kích hoạt Contract Expiry Sentinel với lookaheadDays = 30', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-contract-expiry-sentinel',
      name: 'DocuGuard — Giám Sát Hợp Đồng Hết Hạn & Gia Hạn AI',
      workflowKey: 'contract-expiry-sentinel',
      workflowType: WorkflowType.RENEWAL_REMINDER,
      webhookPath: '/webhook/contract-expiry-sentinel',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-contract-expiry-sentinel', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerContractExpirySentinel).toHaveBeenCalledWith(
      expect.objectContaining({
        lookaheadDays: 30,
        ownerEmail: 'vyltn.23ite@vku.udn.vn',
      }),
    );
  });

  it('ghi nhận Dead-Letter Error Report từ n8n Error Trigger', async () => {
    mockLogModel.create.mockResolvedValue({ _id: 'err-log-1' });

    const res = await service.recordErrorReport({
      workflowId: 'wf-123',
      workflowName: 'DocuGuard Invoice Audit',
      executionId: 'exec-999',
      lastNodeExecuted: 'Groq AI Parser',
      errorMessage: '429 Rate Limit',
    });

    expect(res.recorded).toBe(true);
    expect(mockLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowName: 'DocuGuard Invoice Audit',
        n8nExecutionId: 'exec-999',
        errorDetails: '[Node: Groq AI Parser] 429 Rate Limit',
      }),
    );
  });

  it('kích hoạt WF-06 Google Drive INBOX & OCR qua triggerDriveInboxIngest', async () => {
    workflowsCol.findOne.mockResolvedValue({
      _id: 'wf-06-drive-inbox-ocr',
      name: 'WF-06 — Thu Nhận Tự Động Google Drive INBOX & OCR',
      workflowKey: 'drive-inbox-ingest',
      workflowType: WorkflowType.WORKFLOW_MONITOR,
      webhookPath: '/webhook/drive-inbox-ingest',
      isActive: true,
    });

    const result = await service.triggerWorkflow('wf-06-drive-inbox-ocr', 'manual');

    expect(result.success).toBe(true);
    expect(mockN8nClient.triggerDriveInboxIngest).toHaveBeenCalledWith(
      expect.objectContaining({
        workflowId: 'wf-06-drive-inbox-ocr',
        triggerSource: 'manual',
      }),
    );
  });

  it('tự động đồng bộ đúng 6 workflow chuẩn và dọn các workflow cũ khi onModuleInit chạy', async () => {
    workflowsCol.deleteMany = vi.fn().mockResolvedValue({ deletedCount: 5 });

    await service.onModuleInit();

    expect(workflowsCol.updateOne).toHaveBeenCalledTimes(6);
    expect(workflowsCol.deleteMany).toHaveBeenCalledWith({
      _id: {
        $nin: [
          'wf-01-intelligent-router',
          'wf-02-smart-web-clipper',
          'wf-03-integrity-lifecycle',
          'wf-04-rag-knowledge',
          'wf-05-global-error-guard',
          'wf-06-drive-inbox-ocr',
        ],
      },
    });
  });
});

