/**
 * n8n.client.ts
 *
 * Client tích hợp với n8n — nơi backend gọi webhook/API của n8n.
 * Tự động ghi nhận mọi lượt thực thi thật vào collection `automation_logs`
 * và cập nhật `automation_workflows` để lịch sử & giám sát luôn đồng bộ thời gian thực.
 */

import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { appConfig } from '../../config/app.config.js';
import {
  AutomationLog,
  AutomationLogDocument,
  TriggerSource,
  WorkflowExecutionStatus,
  WorkflowType,
} from '../../database/schemas/automation-log.schema.js';

interface WorkflowMeta {
  workflowId: string;
  workflowName: string;
  workflowType: WorkflowType;
}

const ENDPOINT_WORKFLOW_MAP: Record<string, WorkflowMeta> = {
  'document-health-scan': {
    workflowId: 'wf-health-scanner',
    workflowName: 'DocuGuard — Quét Sức Khỏe & Toàn Vẹn Định Kỳ',
    workflowType: WorkflowType.HEALTH_SCANNER,
  },
  'incident-resolution': {
    workflowId: 'wf-incident-resolution',
    workflowName: 'DocuGuard — Điều Phối Xử Lý Sự Cố Tự Động',
    workflowType: WorkflowType.AUTO_REMEDIATION,
  },
  'safe-recovery': {
    workflowId: 'wf-safe-recovery',
    workflowName: 'DocuGuard — Khôi Phục An Toàn & Phê Duyệt Gmail 1-Click',
    workflowType: WorkflowType.RENEWAL_REMINDER,
  },
  'web-clipper': {
    workflowId: 'wf-web-clipper',
    workflowName: 'DocuGuard — Smart Web Clipper AI (Google / Facebook)',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
  'pdf-classify-rename': {
    workflowId: 'wf-pdf-classify',
    workflowName: 'DocuGuard — Phân Loại PDF & Chuẩn Hóa Tên (AI)',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
  'invoice-audit': {
    workflowId: 'wf-invoice-audit',
    workflowName: 'DocuGuard — Kế Toán AI Bóc Tách & Kiểm Toán Hóa Đơn',
    workflowType: WorkflowType.AUTO_REMEDIATION,
  },
  'contract-expiry-sentinel': {
    workflowId: 'wf-contract-expiry-sentinel',
    workflowName: 'DocuGuard — Giám Sát Hợp Đồng Hết Hạn & Gia Hạn AI',
    workflowType: WorkflowType.RENEWAL_REMINDER,
  },
  'error-dead-letter-guard': {
    workflowId: 'wf-error-dead-letter-guard',
    workflowName: 'DocuGuard — Global Error Trigger & Dead-Letter Guard (n8n)',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
  'document-auto-organize': {
    workflowId: 'wf-document-auto-organize',
    workflowName: 'DocuGuard — Tự Động Phân Loại & Sắp Xếp Thư Mục Tài Liệu',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
  'rag-index-document': {
    workflowId: 'wf-rag-knowledge',
    workflowName: 'DocuGuard — RAG Lập Chỉ Mục & Hỏi Đáp Tri Thức AI',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
  'rag-query': {
    workflowId: 'wf-rag-knowledge',
    workflowName: 'DocuGuard — RAG Lập Chỉ Mục & Hỏi Đáp Tri Thức AI',
    workflowType: WorkflowType.WORKFLOW_MONITOR,
  },
};

@Injectable()
export class N8nClient {
  private readonly logger = new Logger(N8nClient.name);
  private readonly baseUrl = appConfig.n8nBaseUrl;
  private readonly secret = appConfig.n8nWebhookSecret;

  constructor(
    @Optional()
    @InjectModel(AutomationLog.name)
    private readonly automationLogModel?: Model<AutomationLogDocument>,
    @Optional()
    @InjectConnection()
    private readonly connection?: Connection,
  ) {}

  private getAuthHeaders(): Record<string, string> {
    return {
      'Content-Type': 'application/json',
      'X-DocuGuard-Secret': this.secret,
    };
  }

  private async recordExecution(params: {
    endpointPath: string;
    payload: Record<string, unknown>;
    success: boolean;
    startedAt: Date;
    errorDetails?: string;
    responseSnippet?: string;
  }) {
    if (params.payload._skipAutomationLog === true) {
      return;
    }

    // 6 Flagship n8n workflows tự gọi POST /api/automation/log-execution (hoặc error-report)
    // khi chạy thành công và trả về JSON có status: "completed" hoặc "recorded".
    // Chỉ ghi bản ghi dự phòng tại N8nClient khi thất bại hoặc workflow chưa tự ghi log.
    const snippet = params.responseSnippet ?? '';
    const alreadyLoggedByWorkflow =
      params.success && /"status"\s*:\s*"(completed|recorded)"/.test(snippet);
    if (alreadyLoggedByWorkflow) {
      return;
    }

    const meta = ENDPOINT_WORKFLOW_MAP[params.endpointPath] ?? {
      workflowId: `wf-${params.endpointPath}`,
      workflowName: `DocuGuard — ${params.endpointPath}`,
      workflowType: WorkflowType.WORKFLOW_MONITOR,
    };
    const completedAt = new Date();
    const durationMs = Math.max(1, completedAt.getTime() - params.startedAt.getTime());

    const rawTrigger = String(params.payload.triggerSource || 'event');
    const triggerSource = Object.values(TriggerSource).includes(rawTrigger as TriggerSource)
      ? (rawTrigger as TriggerSource)
      : TriggerSource.WEBHOOK;

    const cleanPayload: Record<string, unknown> = {
      endpointPath: params.endpointPath,
      ...(params.payload.documentId ? { documentId: params.payload.documentId } : {}),
      ...(params.payload.incidentId ? { incidentId: params.payload.incidentId } : {}),
      ...(params.payload.incidentCode ? { incidentCode: params.payload.incidentCode } : {}),
      ...(params.payload.recoveryCode ? { recoveryCode: params.payload.recoveryCode } : {}),
      ...(params.payload.title ? { title: params.payload.title } : {}),
      ...(params.payload.mode ? { mode: params.payload.mode } : {}),
      ...(params.responseSnippet ? { n8nResponse: params.responseSnippet } : {}),
    };

    try {
      await this.automationLogModel?.create({
        workflowType: meta.workflowType,
        workflowName: meta.workflowName,
        triggerSource,
        status: params.success ? WorkflowExecutionStatus.SUCCESS : WorkflowExecutionStatus.FAILED,
        incidentsCreatedCount:
          params.success && params.endpointPath === 'incident-resolution' ? 1 : 0,
        notificationsSentCount:
          params.success &&
          ['incident-resolution', 'safe-recovery', 'contract-expiry-sentinel'].includes(
            params.endpointPath,
          )
            ? 1
            : 0,
        errorDetails: params.success ? undefined : params.errorDetails,
        startedAt: params.startedAt,
        completedAt,
        durationMs,
        payload: cleanPayload,
      });

      await this.connection?.collection('automation_workflows').updateOne(
        { _id: meta.workflowId as any },
        {
          $set: {
            lastRunAt: completedAt.toISOString(),
            lastStatus: params.success ? 'success' : 'failed',
            lastDurationMs: durationMs,
          },
          $inc: {
            ...(params.success ? { successCount: 1 } : { failureCount: 1 }),
            ...(params.success && params.endpointPath === 'incident-resolution'
              ? { incidentsCreatedCount: 1, notificationsSentCount: 1 }
              : {}),
          },
        },
      );
    } catch (err: any) {
      this.logger.debug(`Không thể ghi automation_logs cho ${params.endpointPath}: ${err?.message}`);
    }
  }

  /**
   * Gọi webhook n8n với cơ chế timeout an toàn, không làm nghẽn luồng chính
   * và tự động ghi nhật ký thực thi thật vào MongoDB.
   */
  private async postWebhook(
    endpointPath: string,
    payload: Record<string, unknown>,
    timeoutMs = 25_000,
  ): Promise<boolean> {
    const startedAt = new Date();
    const { _skipAutomationLog, ...outboundPayload } = payload;
    const urlsToTry = [
      `${this.baseUrl}/webhook/${endpointPath}`,
      `${this.baseUrl}/webhook-test/${endpointPath}`,
    ];
    let lastError = 'Không kết nối được webhook n8n';

    for (let i = 0; i < urlsToTry.length; i += 1) {
      const url = urlsToTry[i];
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: this.getAuthHeaders(),
          body: JSON.stringify(outboundPayload),
          signal: controller.signal,
        });

        const rawText = await response.text().catch(() => '');
        const textSnippet = rawText.slice(0, 300);

        if (response.ok) {
          this.logger.log(`[n8n] Gửi webhook thành công tới: ${url}`);
          const alreadyLoggedByWorkflow =
            /"status"\s*:\s*"(completed|recorded)"/.test(rawText);
          if (!alreadyLoggedByWorkflow) {
            await this.recordExecution({
              endpointPath,
              payload,
              success: true,
              startedAt,
              responseSnippet: textSnippet,
            });
          }
          return true;
        }

        lastError = `HTTP ${response.status}: ${textSnippet}`;
        if (response.status !== 404 || i === urlsToTry.length - 1) {
          this.logger.warn(`[n8n] Webhook ${url} phản hồi ${lastError}`);
          await this.recordExecution({
            endpointPath,
            payload,
            success: false,
            startedAt,
            errorDetails: lastError,
          });
          return false;
        }
      } catch (err: any) {
        if (err?.name === 'AbortError') {
          lastError = `Webhook quá thời gian chờ (${timeoutMs}ms)`;
          this.logger.warn(`[n8n] ${url} — ${lastError}`);
          await this.recordExecution({
            endpointPath,
            payload,
            success: false,
            startedAt,
            errorDetails: lastError,
          });
          return false;
        }
        lastError = err?.message || 'Lỗi mạng khi gọi n8n';
      } finally {
        clearTimeout(timeoutId);
      }
    }

    this.logger.warn(
      `[n8n] Không kết nối được webhook: ${endpointPath} tại ${this.baseUrl} (${lastError})`,
    );
    await this.recordExecution({
      endpointPath,
      payload,
      success: false,
      startedAt,
      errorDetails: lastError,
    });
    return false;
  }

  async triggerHealthScan(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('document-health-scan', payload);
  }

  async triggerIncidentWorkflow(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('incident-resolution', payload);
  }

  async triggerSafeRecovery(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('safe-recovery', payload);
  }

  async triggerWebClipper(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('web-clipper', payload);
  }

  async triggerPdfClassify(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('pdf-classify-rename', payload);
  }

  async triggerInvoiceAudit(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('invoice-audit', payload);
  }

  async triggerContractExpirySentinel(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('contract-expiry-sentinel', payload);
  }

  async triggerErrorDeadLetterGuard(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('error-dead-letter-guard', payload);
  }

  async triggerAutoOrganize(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('document-auto-organize', payload);
  }

  async triggerRagIndex(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('rag-index-document', payload);
  }

  async triggerRagQuery(payload: Record<string, unknown>): Promise<boolean> {
    return this.postWebhook('rag-query', payload);
  }
}
