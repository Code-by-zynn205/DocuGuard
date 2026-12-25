import { Injectable, Logger, NotFoundException, OnModuleInit, Optional } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Model, Types, type Connection } from 'mongoose';
import {
  AutomationLog,
  AutomationLogDocument,
  TriggerSource,
  WorkflowExecutionStatus,
  WorkflowType,
} from '../../database/schemas/automation-log.schema.js';
import { AuditAction, AuditEntityType } from '../../database/schemas/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { N8nClient } from '../../integrations/n8n/n8n.client.js';
import { HealthScannerService } from '../health-scanner/health-scanner.service.js';

export interface AutomationWorkflowRecord {
  _id: string;
  name: string;
  workflowName?: string;
  workflowKey: string;
  workflowType: WorkflowType;
  description: string;
  isActive: boolean;
  webhookPath: string;
  webhookUrl?: string;
  scheduleCron?: string;
  n8nWorkflowId?: string;
  triggerSource?: string;
  status?: string;
  lastRunAt?: string;
  lastStatus: 'success' | 'failed' | 'running' | 'idle';
  lastDurationMs?: number;
  durationMs?: number;
  startedAt?: string;
  completedAt?: string;
  successCount: number;
  failureCount: number;
  scannedDocumentsCount?: number;
  healthyCount?: number;
  warningCount?: number;
  criticalCount?: number;
  incidentsCreatedCount?: number;
  notificationsSentCount?: number;
  retryCount?: number;
  successRate?: number | null;
}

const DEFAULT_WORKFLOWS: AutomationWorkflowRecord[] = [
  {
    _id: 'wf-01-intelligent-router',
    name: 'WF-01 — Phân Loại AI, Chuẩn Hóa PDF & Kiểm Toán Hóa Đơn',
    workflowKey: 'document-auto-organize',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
    description:
      'Tự động phân loại tài liệu vào thư mục thông minh bằng AI, chuẩn hóa tên hồ sơ PDF và kiểm toán phát hiện rủi ro hóa đơn tài chính.',
    isActive: true,
    webhookPath: '/webhook/document-auto-organize',
    scheduleCron: '0 */6 * * *',
    n8nWorkflowId: 'DocuGuardWF0001',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
  {
    _id: 'wf-02-smart-web-clipper',
    name: 'WF-02 — Lưu Tài Liệu Duyệt Web & Facebook AI',
    workflowKey: 'web-clipper',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
    description:
      'Thu thập nội dung người dùng chọn khi lướt web/Facebook, dùng AI phân loại, cảnh báo dữ liệu nhạy cảm, niêm phong SHA-256 và đồng bộ tri thức.',
    isActive: true,
    webhookPath: '/webhook/web-clipper',
    n8nWorkflowId: 'DocuGuardWF0002',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
  {
    _id: 'wf-03-integrity-lifecycle',
    name: 'WF-03 — Bảo Vệ Toàn Vẹn 24/7, Cảnh Báo AI, Khôi Phục & Gia Hạn',
    workflowKey: 'continuous-integrity-watch',
    workflowType: WorkflowType.HEALTH_SCANNER,
    description:
      'Giám sát toàn vẹn SHA-256 liên tục 24/7 trên kho lưu trữ và Google Drive, phát hiện chỉnh sửa ngoài luồng, điều phối khôi phục 1-Click và nhắc gia hạn hợp đồng.',
    isActive: true,
    webhookPath: '/webhook/continuous-integrity-watch',
    scheduleCron: '* * * * *',
    n8nWorkflowId: 'DocuGuardWF0003',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
  {
    _id: 'wf-04-rag-knowledge',
    name: 'WF-04 — Trợ Lý Tri Thức RAG Phân Quyền',
    workflowKey: 'rag-index-document',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
    description:
      'Tự động cắt đoạn, lập chỉ mục tri thức theo quyền sở hữu/chia sẻ và hỗ trợ Trợ lý AI hỏi đáp có trích dẫn chính xác từ tài liệu thật.',
    isActive: true,
    webhookPath: '/webhook/rag-index-document',
    n8nWorkflowId: 'DocuGuardWF0004',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
  {
    _id: 'wf-05-global-error-guard',
    name: 'WF-05 — Giám Sát Lỗi Toàn Cục & Nhật Ký Ngoại Lệ',
    workflowKey: 'error-dead-letter-guard',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
    description:
      'Thu nhận mọi lỗi thực thi phát sinh từ các quy trình tự động hóa, ghi nhận đầy đủ vào Nhật ký Kiểm toán để không bỏ sót sự cố âm thầm.',
    isActive: true,
    webhookPath: '/webhook/error-dead-letter-guard',
    n8nWorkflowId: 'DocuGuardWF0005',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
  {
    _id: 'wf-06-drive-inbox-ocr',
    name: 'WF-06 — Thu Nhận Tự Động Google Drive INBOX & OCR',
    workflowKey: 'drive-inbox-ingest',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
    description:
      'Tự động quét thư mục DocuGuard INBOX trên Google Drive, chạy nhận dạng chữ viết (OCR) cho ảnh chụp/PDF scan, phân loại AI và di chuyển an toàn về thư mục chuẩn.',
    isActive: true,
    webhookPath: '/webhook/drive-inbox-ingest',
    scheduleCron: '*/2 * * * *',
    n8nWorkflowId: 'DocuGuardWF0006',
    lastStatus: 'idle',
    successCount: 0,
    failureCount: 0,
  },
];

const WORKFLOW_KEY_ALIAS_MAP: Record<string, string> = {
  'document-auto-organize': 'wf-01-intelligent-router',
  'pdf-classify-rename': 'wf-01-intelligent-router',
  'invoice-audit': 'wf-01-intelligent-router',
  'web-clipper': 'wf-02-smart-web-clipper',
  'continuous-integrity-watch': 'wf-03-integrity-lifecycle',
  'document-health-scan': 'wf-03-integrity-lifecycle',
  'incident-resolution': 'wf-03-integrity-lifecycle',
  'safe-recovery': 'wf-03-integrity-lifecycle',
  'contract-expiry-sentinel': 'wf-03-integrity-lifecycle',
  'rag-index-document': 'wf-04-rag-knowledge',
  'rag-query': 'wf-04-rag-knowledge',
  'error-dead-letter-guard': 'wf-05-global-error-guard',
  'drive-inbox-ingest': 'wf-06-drive-inbox-ocr',
};

@Injectable()
export class AutomationService implements OnModuleInit {
  private readonly logger = new Logger(AutomationService.name);

  constructor(
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(AutomationLog.name)
    private readonly automationLogModel: Model<AutomationLogDocument>,
    private readonly n8nClient: N8nClient,
    @Optional() private readonly healthScannerService?: HealthScannerService,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  private get collection() {
    return this.connection.collection('automation_workflows');
  }

  private async ensureDefaultWorkflows() {
    const canonicalIds = DEFAULT_WORKFLOWS.map((wf) => wf._id);

    for (const wf of DEFAULT_WORKFLOWS) {
      const {
        _id,
        isActive,
        lastStatus,
        successCount,
        failureCount,
        ...definitionFields
      } = wf;

      await this.collection.updateOne(
        { _id: _id as any },
        {
          $set: {
            ...definitionFields,
            scheduleCron: wf.scheduleCron ?? null,
          },
          $setOnInsert: {
            isActive,
            lastStatus,
            successCount,
            failureCount,
          },
        },
        { upsert: true },
      );
    }

    if (typeof this.collection.deleteMany === 'function') {
      await this.collection.deleteMany({ _id: { $nin: canonicalIds as any } });
    }
  }

  async onModuleInit() {
    try {
      await this.ensureDefaultWorkflows();
    } catch (error: any) {
      this.logger.warn(`Không thể khởi tạo automation_workflows mặc định: ${error?.message}`);
    }
  }

  private async findTargetDocument(
    targetDocumentId?: string,
    preferConfidential = false,
    preferFinancial = false,
  ): Promise<Record<string, any> | null> {
    const docsCollection = this.connection.collection('documents');

    if (targetDocumentId && Types.ObjectId.isValid(targetDocumentId)) {
      const exactDoc = await docsCollection.findOne({
        _id: new Types.ObjectId(targetDocumentId),
        status: { $ne: 'deleted' },
      });
      if (exactDoc) {
        return exactDoc as Record<string, any>;
      }
    }

    if (preferFinancial) {
      const financialDoc = await docsCollection.findOne(
        {
          status: { $ne: 'deleted' },
          $or: [
            { category: 'financial' },
            { title: { $regex: 'hóa đơn|hoa don|invoice|vat', $options: 'i' } },
          ],
        },
        { sort: { updatedAt: -1 } },
      );
      if (financialDoc) {
        return financialDoc as Record<string, any>;
      }
    }

    if (preferConfidential) {
      const confidentialDoc = await docsCollection.findOne(
        { isConfidential: true, status: { $ne: 'deleted' } },
        { sort: { updatedAt: -1 } },
      );
      if (confidentialDoc) {
        return confidentialDoc as Record<string, any>;
      }
    }

    const fallbackDoc = await docsCollection.findOne(
      { status: { $ne: 'deleted' } },
      { sort: { updatedAt: -1 } },
    );
    return (fallbackDoc as Record<string, any> | null) ?? null;
  }

  private async findDefaultOwnerEmail(): Promise<string> {
    const usersCollection = this.connection.collection('users');
    const googleUser = await usersCollection.findOne(
      {
        $or: [
          { googleRefreshToken: { $exists: true, $ne: '' } },
          { googleAccessToken: { $exists: true, $ne: '' } },
        ],
      },
      { sort: { updatedAt: -1 } },
    );
    if (googleUser?.email) {
      return String(googleUser.email);
    }

    const anyUser = await usersCollection.findOne({}, { sort: { updatedAt: -1 } });
    return anyUser?.email ? String(anyUser.email) : '';
  }

  private mapWorkflowRecord(
    wf: AutomationWorkflowRecord,
    logs: AutomationLogDocument[],
  ): AutomationWorkflowRecord {
    const matchingLogs = logs.filter((l) =>
      l.workflowName ? l.workflowName === wf.name : l.workflowType === wf.workflowType,
    );
    const latestLog = matchingLogs[0];
    const successLogs = matchingLogs.filter(
      (l) => l.status === WorkflowExecutionStatus.SUCCESS,
    ).length;
    const failedLogs = matchingLogs.filter(
      (l) =>
        l.status === WorkflowExecutionStatus.FAILED ||
        l.status === WorkflowExecutionStatus.STUCK,
    ).length;

    const successCount = Math.max(wf.successCount ?? 0, successLogs);
    const failureCount = Math.max(wf.failureCount ?? 0, failedLogs);
    const totalRuns = successCount + failureCount;
    const successRate =
      totalRuns > 0 ? Number(((successCount / totalRuns) * 100).toFixed(1)) : null;

    const mappedStatus =
      (latestLog?.status === WorkflowExecutionStatus.STUCK ||
      latestLog?.status === WorkflowExecutionStatus.RETRYING
        ? 'running'
        : latestLog?.status) ??
      wf.lastStatus ??
      'idle';

    const sumLogMetric = (
      selector: (item: AutomationLogDocument) => number | undefined,
    ) => matchingLogs.reduce((acc, item) => acc + (selector(item) ?? 0), 0);

    const startedAt = latestLog?.startedAt?.toISOString() ?? wf.lastRunAt;
    const completedAt = latestLog?.completedAt?.toISOString() ?? wf.lastRunAt;
    const durationMs = latestLog?.durationMs ?? wf.lastDurationMs;

    return {
      _id: String(wf._id),
      name: wf.name,
      workflowName: wf.name,
      workflowKey: wf.workflowKey,
      workflowType: wf.workflowType,
      description: wf.description,
      isActive: Boolean(wf.isActive),
      webhookPath: wf.webhookPath,
      webhookUrl: wf.webhookPath,
      scheduleCron: wf.scheduleCron,
      n8nWorkflowId: wf.n8nWorkflowId,
      triggerSource: latestLog?.triggerSource ?? (wf.scheduleCron ? 'cron' : 'manual'),
      status: mappedStatus,
      lastRunAt: startedAt,
      lastStatus: mappedStatus,
      lastDurationMs: durationMs,
      durationMs,
      startedAt,
      completedAt,
      successCount,
      failureCount,
      scannedDocumentsCount: Math.max(
        wf.scannedDocumentsCount ?? 0,
        sumLogMetric((l) => l.scannedDocumentsCount),
      ),
      healthyCount: Math.max(
        wf.healthyCount ?? 0,
        sumLogMetric((l) => l.healthyCount),
      ),
      warningCount: Math.max(
        wf.warningCount ?? 0,
        sumLogMetric((l) => l.warningCount),
      ),
      criticalCount: Math.max(
        wf.criticalCount ?? 0,
        sumLogMetric((l) => l.criticalCount),
      ),
      incidentsCreatedCount: Math.max(
        wf.incidentsCreatedCount ?? 0,
        sumLogMetric((l) => l.incidentsCreatedCount),
      ),
      notificationsSentCount: Math.max(
        wf.notificationsSentCount ?? 0,
        sumLogMetric((l) => l.notificationsSentCount),
      ),
      retryCount: 0,
      successRate,
    };
  }

  async findAll(): Promise<AutomationWorkflowRecord[]> {
    const canonicalIds = new Set(DEFAULT_WORKFLOWS.map((wf) => wf._id));
    let workflows = (await this.collection.find({}).toArray()) as unknown as AutomationWorkflowRecord[];

    const needsSync =
      workflows.length !== DEFAULT_WORKFLOWS.length ||
      workflows.some((wf) => !canonicalIds.has(String(wf._id)));

    if (needsSync) {
      await this.ensureDefaultWorkflows();
      workflows = (await this.collection.find({}).toArray()) as unknown as AutomationWorkflowRecord[];
    }

    const orderIndex = new Map(DEFAULT_WORKFLOWS.map((wf, idx) => [wf._id, idx]));
    workflows.sort(
      (a, b) =>
        (orderIndex.get(String(a._id)) ?? 99) - (orderIndex.get(String(b._id)) ?? 99),
    );

    // Gộp thêm thống kê từ bảng automation_logs nếu có log mới hơn
    const logs = await this.automationLogModel
      .find({})
      .sort({ startedAt: -1 })
      .limit(100)
      .exec();

    return workflows.map((wf) => this.mapWorkflowRecord(wf, logs));
  }

  async getExecutionHistory(limit = 25) {
    const logs = await this.automationLogModel
      .find({})
      .sort({ startedAt: -1 })
      .limit(limit)
      .exec();

    return logs.map((log) => ({
      _id: String(log._id),
      workflowName: log.workflowName ?? log.workflowType,
      workflowType: log.workflowType,
      n8nWorkflowId: log.n8nWorkflowId,
      n8nExecutionId: log.n8nExecutionId,
      triggerSource: log.triggerSource,
      status: log.status,
      durationMs: log.durationMs,
      scannedDocumentsCount: log.scannedDocumentsCount ?? 0,
      incidentsCreatedCount: log.incidentsCreatedCount ?? 0,
      notificationsSentCount: log.notificationsSentCount ?? 0,
      errorDetails: log.errorDetails,
      startedAt: log.startedAt?.toISOString(),
      completedAt: log.completedAt?.toISOString(),
      payload: log.payload,
    }));
  }

  async recordErrorReport(body: {
    workflowId?: string;
    workflowName?: string;
    executionId?: string;
    lastNodeExecuted?: string;
    errorMessage?: string;
    failedAt?: string;
  }) {
    const startedAt = body.failedAt ? new Date(body.failedAt) : new Date();
    const safeName = body.workflowName || 'DocuGuard n8n Workflow';
    const detailText = `[Node: ${body.lastNodeExecuted || 'unknown'}] ${body.errorMessage || 'Unhandled execution error'}`;

    const created = await this.automationLogModel.create({
      workflowType: WorkflowType.WORKFLOW_MONITOR,
      workflowName: safeName,
      n8nWorkflowId: body.workflowId,
      n8nExecutionId: body.executionId,
      triggerSource: TriggerSource.WEBHOOK,
      status: WorkflowExecutionStatus.FAILED,
      errorDetails: detailText,
      startedAt,
      completedAt: new Date(),
      durationMs: 1,
      payload: body as Record<string, unknown>,
    });

    await this.auditService?.logAction({
      action: AuditAction.WORKFLOW_FAILURE_ALERT,
      entityType: AuditEntityType.WORKFLOW,
      entityName: safeName,
      actorName: 'n8n Global Error Trigger',
      severity: 'critical',
      description: `Dead-Letter Error captured (${body.executionId || 'no-exec-id'}): ${detailText}`,
    });

    return {
      recorded: true,
      logId: String(created?._id ?? ''),
      workflowName: safeName,
    };
  }

  async recordExecutionFromN8n(body: {
    workflowKey?: string;
    workflowName?: string;
    status?: string;
    triggerSource?: string;
    scannedDocumentsCount?: number;
    incidentsCreatedCount?: number;
    notificationsSentCount?: number;
    durationMs?: number;
    payload?: Record<string, unknown>;
  }) {
    const now = new Date();
    const mappedId = body.workflowKey ? WORKFLOW_KEY_ALIAS_MAP[body.workflowKey] : undefined;
    const matchedWf = body.workflowKey
      ? DEFAULT_WORKFLOWS.find(
          (w) => w.workflowKey === body.workflowKey || (mappedId && w._id === mappedId),
        )
      : undefined;
    const safeName = body.workflowName || matchedWf?.name || 'DocuGuard Automation Workflow';
    const isSuccess = (body.status || 'success').toLowerCase() !== 'failed';

    const created = await this.automationLogModel.create({
      workflowType: matchedWf?.workflowType || WorkflowType.WORKFLOW_MONITOR,
      workflowName: safeName,
      n8nWorkflowId: matchedWf?.n8nWorkflowId,
      triggerSource:
        body.triggerSource &&
        Object.values(TriggerSource).includes(body.triggerSource as TriggerSource)
          ? (body.triggerSource as TriggerSource)
          : TriggerSource.WEBHOOK,
      status: isSuccess ? WorkflowExecutionStatus.SUCCESS : WorkflowExecutionStatus.FAILED,
      scannedDocumentsCount: Number(body.scannedDocumentsCount ?? 0),
      incidentsCreatedCount: Number(body.incidentsCreatedCount ?? 0),
      notificationsSentCount: Number(body.notificationsSentCount ?? 0),
      startedAt: now,
      completedAt: now,
      durationMs: Math.max(1, Number(body.durationMs ?? 50)),
      payload: body.payload ?? {},
    });

    if (matchedWf) {
      await this.collection.updateOne(
        { _id: matchedWf._id as any },
        {
          $set: {
            lastRunAt: now.toISOString(),
            lastStatus: isSuccess ? 'success' : 'failed',
            lastDurationMs: Math.max(1, Number(body.durationMs ?? 50)),
          },
          $inc: {
            ...(isSuccess ? { successCount: 1 } : { failureCount: 1 }),
          },
        },
      );
    }

    return {
      recorded: true,
      logId: String(created?._id ?? ''),
      workflowName: safeName,
    };
  }

  async toggleActive(id: string, isActive: boolean) {
    const wf = await this.collection.findOne({ _id: id as any });
    if (!wf) {
      throw new NotFoundException(`Không tìm thấy workflow: ${id}`);
    }

    await this.collection.updateOne(
      { _id: id as any },
      { $set: { isActive: Boolean(isActive), updatedAt: new Date() } },
    );

    await this.auditService?.logAction({
      action: AuditAction.WORKFLOW_HEALTH_SCAN,
      entityType: AuditEntityType.WORKFLOW,
      entityName: String((wf as any).name),
      actorName: 'Quản trị viên DocuGuard',
      severity: 'info',
      description: `${isActive ? 'Kích hoạt' : 'Tạm dừng'} workflow tự động ${(wf as any).name}`,
    });

    const list = await this.findAll();
    return list.find((item) => item._id === id);
  }

  private assertWebhookDelivered(delivered: boolean, webhookPath: string) {
    if (delivered === false) {
      throw new Error(
        `Không thể gọi webhook n8n (${webhookPath}). Hãy kiểm tra workflow đã Publish/Active trên n8n.`,
      );
    }
  }

  async triggerWorkflow(id: string, triggerSource = 'manual', targetDocumentId?: string) {
    const wf = (await this.collection.findOne({ _id: id as any })) as unknown as AutomationWorkflowRecord | null;
    if (!wf) {
      throw new NotFoundException(`Không tìm thấy workflow: ${id}`);
    }

    const startedAt = new Date();
    let success = true;
    let details: Record<string, unknown> = {};
    let incidentsDelta = 0;
    let notificationsDelta = 0;

    try {
      if (wf.workflowKey === 'document-health-scan') {
        if (this.healthScannerService) {
          const scanResult = await this.healthScannerService.runFullScan(triggerSource);
          details = {
            totalScanned: scanResult.totalScanned,
            averageScore: scanResult.averageScore,
            tamperedCount: scanResult.tamperedCount,
          };
        } else {
          const delivered = await this.n8nClient.triggerHealthScan({ triggerSource, workflowId: id });
          this.assertWebhookDelivered(delivered, wf.webhookPath);
          details = { webhookDelivered: true };
        }
      } else if (wf.workflowKey === 'incident-resolution') {
        const targetDoc = await this.findTargetDocument(targetDocumentId, false);
        const ownerEmail = targetDoc?.ownerEmail || (await this.findDefaultOwnerEmail());
        const delivered = await this.n8nClient.triggerIncidentWorkflow({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          documentId: targetDoc ? String(targetDoc._id) : undefined,
          title: targetDoc
            ? `[Automation Test] Kiểm thử xử lý sự cố: ${targetDoc.title}`
            : '[Automation Test] Kiểm thử điều phối sự cố hệ thống',
          description: 'Kích hoạt kiểm thử workflow điều phối xử lý sự cố từ Automation Center',
          severity: 'low',
          ownerEmail,
          autoRecover: false,
          testRun: true,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        incidentsDelta = 1;
        notificationsDelta = 1;
        details = {
          documentId: targetDoc ? String(targetDoc._id) : null,
          ownerEmail,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'safe-recovery') {
        const targetDoc = await this.findTargetDocument(targetDocumentId, true);
        if (!targetDoc) {
          throw new Error('Chưa có tài liệu nào trong Kho tài liệu để thực hiện Safe Recovery.');
        }
        const ownerEmail = targetDoc.ownerEmail || (await this.findDefaultOwnerEmail());
        const delivered = await this.n8nClient.triggerSafeRecovery({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          documentId: String(targetDoc._id),
          ownerEmail,
          testRun: true,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        notificationsDelta = targetDoc.isConfidential ? 1 : 0;
        details = {
          documentId: String(targetDoc._id),
          title: targetDoc.title,
          isConfidential: Boolean(targetDoc.isConfidential),
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'web-clipper') {
        const ownerEmail = await this.findDefaultOwnerEmail();
        const delivered = await this.n8nClient.triggerWebClipper({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          selectedText: 'Kiểm thử kết nối luồng Smart Web Clipper AI từ DocuGuard Automation Center',
          pageTitle: 'DocuGuard Automation Verification',
          sourceUrl: 'http://localhost:3000/automation',
          sourcePlatform: 'n8n-automation-test',
          userEmail: ownerEmail,
          saveToDrive: false,
          notifyGmail: false,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          sourcePlatform: 'n8n-automation-test',
          userEmail: ownerEmail,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'pdf-classify-rename') {
        const targetDoc = await this.findTargetDocument(targetDocumentId, false, false);
        const ownerEmail = targetDoc?.ownerEmail || (await this.findDefaultOwnerEmail());
        const delivered = await this.n8nClient.triggerPdfClassify({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          documentId: targetDoc ? String(targetDoc._id) : undefined,
          ownerEmail,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          documentId: targetDoc ? String(targetDoc._id) : null,
          ownerEmail,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'invoice-audit') {
        const targetDoc = await this.findTargetDocument(targetDocumentId, false, true);
        const ownerEmail = targetDoc?.ownerEmail || (await this.findDefaultOwnerEmail());
        const delivered = await this.n8nClient.triggerInvoiceAudit({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          documentId: targetDoc ? String(targetDoc._id) : undefined,
          ownerEmail,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        notificationsDelta = 1;
        details = {
          documentId: targetDoc ? String(targetDoc._id) : null,
          ownerEmail,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'contract-expiry-sentinel') {
        const ownerEmail = await this.findDefaultOwnerEmail();
        const delivered = await this.n8nClient.triggerContractExpirySentinel({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          ownerEmail,
          lookaheadDays: 30,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        notificationsDelta = 1;
        details = {
          ownerEmail,
          lookaheadDays: 30,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'error-dead-letter-guard') {
        const delivered = await this.n8nClient.triggerErrorDeadLetterGuard({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          workflowName: wf.name,
          executionId: `self-test-${Date.now()}`,
          lastNodeExecuted: 'AutomationCenterSelfCheck',
          errorMessage: 'Kiểm thử kết nối kênh Dead-Letter Error Trigger',
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          deadLetterCheck: true,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'document-auto-organize') {
        const delivered = await this.n8nClient.triggerAutoOrganize({
          _skipAutomationLog: true,
          mode: targetDocumentId ? 'single' : 'all',
          documentId: targetDocumentId,
          triggerSource,
          workflowId: id,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          mode: targetDocumentId ? 'single' : 'all',
          documentId: targetDocumentId ?? null,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'rag-index-document') {
        const targetDoc = await this.findTargetDocument(targetDocumentId, false, false);
        const ownerEmail = targetDoc?.ownerEmail || (await this.findDefaultOwnerEmail());
        const delivered = await this.n8nClient.triggerRagIndex({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
          documentId: targetDoc ? String(targetDoc._id) : undefined,
          title: targetDoc?.title,
          originalFileName: targetDoc?.originalFileName,
          mimeType: targetDoc?.mimeType,
          fileHash: targetDoc?.fileHash,
          versionNumber: targetDoc?.currentVersion ?? 1,
          uploadedBy: targetDoc?.uploadedBy ? String(targetDoc.uploadedBy) : undefined,
          uploadedByEmail: ownerEmail,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          documentId: targetDoc ? String(targetDoc._id) : null,
          ownerEmail,
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'continuous-integrity-watch') {
        const delivered = await this.n8nClient.triggerContinuousIntegrityWatch({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          mode: 'drive_and_disk_watch',
          webhookDelivered: true,
        };
      } else if (wf.workflowKey === 'drive-inbox-ingest') {
        const delivered = await this.n8nClient.triggerDriveInboxIngest({
          _skipAutomationLog: true,
          triggerSource,
          workflowId: id,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = {
          mode: 'drive_inbox_ingest',
          webhookDelivered: true,
        };
      } else {
        const delivered = await this.n8nClient.triggerHealthScan({
          triggerSource,
          workflowId: id,
          monitorCheck: true,
        });
        this.assertWebhookDelivered(delivered, wf.webhookPath);
        details = { webhookDelivered: true };
      }
    } catch (error: any) {
      success = false;
      details = { error: error?.message };
    }

    const completedAt = new Date();
    const durationMs = Math.max(1, completedAt.getTime() - startedAt.getTime());

    // Đối với workflow không phải document-health-scan (runFullScan đã tự ghi log)
    if (wf.workflowKey !== 'document-health-scan') {
      const validTrigger = Object.values(TriggerSource).includes(triggerSource as TriggerSource)
        ? (triggerSource as TriggerSource)
        : TriggerSource.MANUAL;

      await this.automationLogModel.create({
        workflowType: wf.workflowType || WorkflowType.WORKFLOW_MONITOR,
        workflowName: wf.name,
        n8nWorkflowId: wf.n8nWorkflowId,
        triggerSource: validTrigger,
        status: success ? WorkflowExecutionStatus.SUCCESS : WorkflowExecutionStatus.FAILED,
        incidentsCreatedCount: success ? incidentsDelta : 0,
        notificationsSentCount: success ? notificationsDelta : 0,
        errorDetails: success ? undefined : String(details?.error || ''),
        startedAt,
        completedAt,
        durationMs,
        payload: details,
      });

      await this.auditService?.logAction({
        action: AuditAction.WORKFLOW_AUTO_REMEDIATION,
        entityType: AuditEntityType.WORKFLOW,
        entityName: wf.name,
        actorName: 'Quản trị viên DocuGuard',
        severity: success ? 'info' : 'warning',
        description: `Kích hoạt thủ công workflow "${wf.name}" (${success ? 'Thành công' : 'Thất bại'})`,
      });
    }

    await this.collection.updateOne(
      { _id: id as any },
      {
        $set: {
          lastRunAt: completedAt.toISOString(),
          lastStatus: success ? 'success' : 'failed',
          lastDurationMs: durationMs,
        },
        $inc: {
          ...(success ? { successCount: 1 } : { failureCount: 1 }),
          ...(success && incidentsDelta ? { incidentsCreatedCount: incidentsDelta } : {}),
          ...(success && notificationsDelta ? { notificationsSentCount: notificationsDelta } : {}),
        },
      },
    );

    const list = await this.findAll();
    const updated = list.find((item) => item._id === id);

    return {
      success,
      workflow: updated,
      details,
    };
  }
}

