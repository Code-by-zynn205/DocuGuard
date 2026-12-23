import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Document,
  DocumentDocument,
  DocumentStatus,
  HealthDeduction,
  HealthStatus,
  IntegrityStatus,
} from '../../database/schemas/document.schema.js';
import {
  Incident,
  IncidentDocument,
  IncidentSeverity,
  IncidentStatus,
  IncidentType,
} from '../../database/schemas/incident.schema.js';
import {
  Recovery,
  RecoveryDocument,
  RecoveryStatus,
} from '../../database/schemas/recovery.schema.js';
import {
  HealthSnapshot,
  HealthSnapshotDocument,
} from '../../database/schemas/health-snapshot.schema.js';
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
import {
  GoogleWorkspaceService,
  type IntegrityTamperEvent,
} from '../google/google-workspace.service.js';
import {
  buildVisibleDocumentsFilter,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';

@Injectable()
export class HealthScannerService {
  private readonly logger = new Logger(HealthScannerService.name);

  constructor(
    @InjectModel(Document.name)
    private readonly documentModel: Model<DocumentDocument>,
    @InjectModel(Incident.name)
    private readonly incidentModel: Model<IncidentDocument>,
    @InjectModel(HealthSnapshot.name)
    private readonly snapshotModel: Model<HealthSnapshotDocument>,
    @InjectModel(AutomationLog.name)
    private readonly automationLogModel: Model<AutomationLogDocument>,
    private readonly n8nClient: N8nClient,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly googleWorkspace?: GoogleWorkspaceService,
    @Optional() @InjectModel(Recovery.name) private readonly recoveryModel?: Model<RecoveryDocument>,
  ) {}

  private resolveLocalFilePath(storedPath: string): string | null {
    if (storedPath && fs.existsSync(storedPath)) {
      return storedPath;
    }
    if (!storedPath) return null;
    const localCandidate = path.resolve(
      process.cwd(),
      'storage',
      'documents',
      path.basename(storedPath),
    );
    return fs.existsSync(localCandidate) ? localCandidate : null;
  }

  private getRecommendedAction(doc: DocumentDocument): string {
    if (doc.integrityStatus === IntegrityStatus.TAMPERED) {
      return 'Khôi phục an toàn ngay từ bản sao lưu SHA-256 (Safe Recovery)';
    }
    if (doc.integrityStatus === IntegrityStatus.MISSING || doc.isMissing) {
      return 'Tệp vật lý bị thiếu — Cần khôi phục bản sao lưu';
    }
    if (doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now()) {
      return 'Tài liệu đã hết hạn — Cần gia hạn hoặc lưu trữ';
    }
    if (doc.healthScore < 80) {
      return 'Kiểm tra và bổ sung metadata / phụ lục còn thiếu';
    }
    return 'An toàn — Không cần can thiệp';
  }

  private mapScanResult(doc: DocumentDocument) {
    const hashMatch =
      doc.integrityStatus === IntegrityStatus.INTACT && !doc.isMissing;
    const scannedIso = (
      doc.lastHealthScanAt ||
      doc.lastIntegrityCheckAt ||
      (doc as any).updatedAt ||
      new Date()
    ).toISOString();
    const actionText = this.getRecommendedAction(doc);

    return {
      _id: doc._id.toString(),
      documentId: doc._id.toString(),
      title: doc.title,
      documentTitle: doc.title,
      department: doc.department,
      category: doc.category,
      originalFileName: doc.originalFileName,
      healthScore: doc.healthScore,
      healthStatus: doc.healthStatus,
      integrityStatus: doc.integrityStatus,
      expectedHash: doc.backupHash || doc.fileHash,
      actualHash:
        doc.integrityStatus === IntegrityStatus.TAMPERED
          ? `mismatch-${doc.fileHash.slice(0, 12)}`
          : doc.fileHash,
      hashMatch,
      intact: hashMatch,
      isConfidential: Boolean(doc.isConfidential),
      deductions: doc.healthDeductions || [],
      lastScannedAt: scannedIso,
      scannedAt: scannedIso,
      recommendedAction: actionText,
      message: actionText,
    };
  }

  private computeHealth(params: {
    description?: string;
    expiresAt?: Date | null;
    fileSize: number;
    integrityStatus: IntegrityStatus;
    isMissing: boolean;
    hasMissingAppendix?: boolean;
  }): { score: number; status: HealthStatus; deductions: HealthDeduction[] } {
    let score = 100;
    const deductions: HealthDeduction[] = [];
    const now = new Date();

    if (params.integrityStatus === IntegrityStatus.TAMPERED) {
      score -= 65;
      deductions.push({
        rule: 'INTEGRITY_TAMPERED',
        reason: 'Sai lệch mã băm SHA-256 — Phát hiện chỉnh sửa trái phép',
        pointsDeducted: 65,
        detectedAt: now,
      });
    } else if (params.integrityStatus === IntegrityStatus.MISSING || params.isMissing) {
      score -= 70;
      deductions.push({
        rule: 'MISSING_FILE',
        reason: 'Không tìm thấy tệp vật lý trên vùng lưu trữ',
        pointsDeducted: 70,
        detectedAt: now,
      });
    }

    if (!params.description || params.description.trim() === '') {
      score -= 10;
      deductions.push({
        rule: 'MISSING_DESCRIPTION',
        reason: 'Thiếu mô tả chi tiết cho tài liệu',
        pointsDeducted: 10,
        detectedAt: now,
      });
    }

    if (params.expiresAt) {
      const daysLeft = Math.ceil(
        (new Date(params.expiresAt).getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      if (daysLeft <= 0) {
        score -= 30;
        deductions.push({
          rule: 'EXPIRED',
          reason: 'Tài liệu đã quá hạn hiệu lực',
          pointsDeducted: 30,
          detectedAt: now,
        });
      } else if (daysLeft <= 30) {
        score -= 15;
        deductions.push({
          rule: 'EXPIRING_SOON',
          reason: `Tài liệu sắp hết hạn trong ${daysLeft} ngày`,
          pointsDeducted: 15,
          detectedAt: now,
        });
      }
    }

    if (params.fileSize === 0) {
      score -= 25;
      deductions.push({
        rule: 'EMPTY_FILE',
        reason: 'Tệp rỗng (0 bytes)',
        pointsDeducted: 25,
        detectedAt: now,
      });
    }

    if (params.hasMissingAppendix) {
      score -= 15;
      deductions.push({
        rule: 'MISSING_APPENDIX',
        reason: 'Thiếu phụ lục đính kèm bắt buộc',
        pointsDeducted: 15,
        detectedAt: now,
      });
    }

    const boundedScore = Math.max(0, Math.min(100, score));
    const status =
      boundedScore >= 80
        ? HealthStatus.HEALTHY
        : boundedScore >= 50
          ? HealthStatus.WARNING
          : HealthStatus.CRITICAL;

    return { score: boundedScore, status, deductions };
  }

  async getResults(
    filters?: { status?: string; search?: string },
    viewer?: DocumentViewer,
  ) {
    const query: Record<string, unknown> = { status: { $ne: DocumentStatus.DELETED } };
    if (filters?.status && filters.status !== 'all') {
      if (filters.status === 'tampered') {
        query.integrityStatus = IntegrityStatus.TAMPERED;
      } else {
        query.healthStatus = filters.status;
      }
    }
    if (filters?.search && filters.search.trim()) {
      const regex = new RegExp(filters.search.trim(), 'i');
      query.$or = [{ title: regex }, { department: regex }, { originalFileName: regex }];
    }

    const visibilityFilter = buildVisibleDocumentsFilter(viewer);
    const mergedQuery =
      Object.keys(visibilityFilter).length > 0
        ? { $and: [query, visibilityFilter] }
        : query;

    const docs = await this.documentModel
      .find(mergedQuery)
      .sort({ createdAt: -1 })
      .exec();

    return docs.map((doc) => this.mapScanResult(doc));
  }

  async getSummary(viewer?: DocumentViewer) {
    const visibilityFilter = buildVisibleDocumentsFilter(viewer);
    const docs = await this.documentModel
      .find({ status: { $ne: DocumentStatus.DELETED }, ...visibilityFilter })
      .select('healthScore healthStatus integrityStatus lastHealthScanAt updatedAt')
      .exec();

    const totalScanned = docs.length;
    const averageScore =
      totalScanned > 0
        ? Math.round(docs.reduce((sum, d) => sum + (d.healthScore ?? 0), 0) / totalScanned)
        : 0;

    const healthyCount = docs.filter((d) => d.healthStatus === HealthStatus.HEALTHY).length;
    const warningCount = docs.filter((d) => d.healthStatus === HealthStatus.WARNING).length;
    const criticalCount = docs.filter((d) => d.healthStatus === HealthStatus.CRITICAL).length;
    const tamperedCount = docs.filter(
      (d) =>
        d.integrityStatus === IntegrityStatus.TAMPERED ||
        d.integrityStatus === IntegrityStatus.MISSING,
    ).length;

    const latestScan = docs
      .map((d) => d.lastHealthScanAt || (d as any).updatedAt)
      .filter(Boolean)
      .sort((a: Date, b: Date) => new Date(b).getTime() - new Date(a).getTime())[0];

    return {
      totalScanned,
      averageScore,
      healthyCount,
      warningCount,
      criticalCount,
      tamperedCount,
      lastScanAt: latestScan ? new Date(latestScan).toISOString() : undefined,
    };
  }

  private async isAutoRecoverEnabled(): Promise<boolean> {
    try {
      const settings = await this.documentModel.db
        .collection('system_settings')
        .findOne({ _id: 'global_settings' as any });
      return Boolean(settings?.autoRecoverOnTamper);
    } catch {
      return false;
    }
  }

  private async upsertDiskIntegrityIncident(params: {
    doc: DocumentDocument;
    title: string;
    description: string;
    type: IncidentType;
    timelineNote: string;
  }): Promise<IncidentDocument> {
    const existing = await this.incidentModel
      .findOne({
        documentId: params.doc._id,
        status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (existing) {
      existing.title = params.title;
      existing.description = params.description;
      existing.severity = IncidentSeverity.CRITICAL;
      existing.type = params.type;
      existing.timeline.push({
        action: 'RE_DETECTED',
        note: params.timelineNote,
        timestamp: new Date(),
      });
      await existing.save();
      return existing;
    }

    const incidentCode = `INC-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
    return this.incidentModel.create({
      incidentCode,
      documentId: params.doc._id,
      title: params.title,
      severity: IncidentSeverity.CRITICAL,
      type: params.type,
      status: IncidentStatus.OPEN,
      description: params.description,
      timeline: [
        {
          action: 'CREATED',
          note: params.timelineNote,
          timestamp: new Date(),
        },
      ],
    });
  }

  private async stageDiskPendingRecovery(params: {
    doc: DocumentDocument;
    incidentId: Types.ObjectId;
    reason: string;
    expectedHash: string;
    corruptedHash: string;
  }): Promise<{ recoveryId?: string; recoveryCode?: string; approvalToken?: string }> {
    if (!this.recoveryModel) return {};

    const existing = await this.recoveryModel
      .findOne({
        documentId: params.doc._id,
        status: RecoveryStatus.PENDING_APPROVAL,
      })
      .sort({ createdAt: -1 })
      .exec();

    if (existing) {
      existing.incidentId = params.incidentId;
      existing.reason = params.reason;
      existing.sourceBackupPath = params.doc.backupFilePath || existing.sourceBackupPath;
      existing.sourceBackupHash = params.expectedHash;
      existing.corruptedFileHash = params.corruptedHash;
      if (!existing.approvalToken) {
        existing.approvalToken = crypto.randomBytes(24).toString('hex');
      }
      await existing.save();
      const idStr = existing._id.toString();
      return {
        recoveryId: idStr,
        recoveryCode: `RCV-${idStr.slice(-6).toUpperCase()}`,
        approvalToken: existing.approvalToken,
      };
    }

    const approvalToken = crypto.randomBytes(24).toString('hex');
    const created = await this.recoveryModel.create({
      documentId: params.doc._id,
      incidentId: params.incidentId,
      status: RecoveryStatus.PENDING_APPROVAL,
      reason: params.reason,
      sourceBackupPath: params.doc.backupFilePath || params.doc.filePath,
      sourceBackupHash: params.expectedHash,
      corruptedFileHash: params.corruptedHash,
      isConfidentialDocument: Boolean(params.doc.isConfidential),
      requestedBy: params.doc.uploadedBy || new Types.ObjectId(),
      approvalToken,
      approvalRequestedAt: new Date(),
    });
    const idStr = created._id.toString();
    return {
      recoveryId: idStr,
      recoveryCode: `RCV-${idStr.slice(-6).toUpperCase()}`,
      approvalToken,
    };
  }

  private async inspectLocalDiskIntegrity(
    docs: DocumentDocument[],
    skipDocumentIds: Set<string>,
    triggerSource: string,
  ): Promise<{
    checkedCount: number;
    tamperedCount: number;
    missingCount: number;
    events: IntegrityTamperEvent[];
  }> {
    let checkedCount = 0;
    let tamperedCount = 0;
    let missingCount = 0;
    const events: IntegrityTamperEvent[] = [];

    for (const doc of docs) {
      if (skipDocumentIds.has(doc._id.toString())) {
        continue;
      }
      checkedCount += 1;
      const prevMeta = (doc.metadata ?? {}) as Record<string, any>;
      const expected = doc.backupHash || doc.fileHash;
      const resolvedPath = this.resolveLocalFilePath(doc.filePath);

      if (resolvedPath) {
        const buffer = fs.readFileSync(resolvedPath);
        const actualHash = crypto.createHash('sha256').update(buffer).digest('hex');

        if (actualHash !== expected) {
          tamperedCount += 1;
          const alreadyAlerted = prevMeta.lastAlertedTamperMarker === actualHash;

          doc.fileHash = actualHash;
          doc.fileSize = buffer.length;
          doc.integrityStatus = IntegrityStatus.TAMPERED;
          doc.isMissing = false;
          const health = this.computeHealth({
            description: doc.description,
            expiresAt: doc.expiresAt,
            fileSize: buffer.length,
            integrityStatus: IntegrityStatus.TAMPERED,
            isMissing: false,
            hasMissingAppendix: doc.hasMissingAppendix,
          });
          doc.healthScore = health.score;
          doc.healthStatus = health.status;
          doc.healthDeductions = health.deductions;
          doc.lastIntegrityCheckAt = new Date();
          doc.metadata = {
            ...prevMeta,
            lastAlertedTamperMarker: actualHash,
            lastTamperSource: 'local_storage',
          };
          doc.markModified('metadata');
          await doc.save();

          if (!alreadyAlerted) {
            const description = `Phát hiện tệp "${doc.title}" (${doc.originalFileName}) bị chỉnh sửa trực tiếp trên bộ lưu trữ ngoài web DocuGuard. SHA-256 gốc (${expected.slice(0, 16)}...) ≠ SHA-256 thực tế (${actualHash.slice(0, 16)}...).`;
            const incident = await this.upsertDiskIntegrityIncident({
              doc,
              title: `Phát hiện chỉnh sửa trái phép ngoài hệ thống: ${doc.title}`,
              description,
              type: IncidentType.INTEGRITY_VIOLATION,
              timelineNote: `Giám sát tự động (${triggerSource}) phát hiện sai lệch SHA-256 trên ổ đĩa lưu trữ`,
            });
            const rec = await this.stageDiskPendingRecovery({
              doc,
              incidentId: incident._id,
              reason: `Khôi phục sau phát hiện chỉnh sửa tệp trái phép trên ổ đĩa (${incident.incidentCode})`,
              expectedHash: expected,
              corruptedHash: actualHash,
            });
            await this.auditService?.logAction({
              action: AuditAction.DOCUMENT_TAMPER_DETECTED,
              entityType: AuditEntityType.DOCUMENT,
              entityId: doc._id,
              entityName: doc.title,
              actorEmail: doc.ownerEmail,
              actorName: 'Hệ thống giám sát toàn vẹn 24/7',
              severity: 'critical',
              description,
            });
            events.push({
              incidentId: incident._id.toString(),
              incidentCode: incident.incidentCode,
              recoveryId: rec.recoveryId,
              recoveryCode: rec.recoveryCode,
              approvalToken: rec.approvalToken,
              documentId: doc._id.toString(),
              title: doc.title,
              originalFileName: doc.originalFileName,
              expectedHash: expected,
              actualHash,
              ownerEmail: doc.ownerEmail || '',
              actorEmail: 'external-storage-change',
              severity: 'critical',
              source: 'local_storage',
              description,
            });
          }
        } else {
          const wasDiskTampered =
            (doc.integrityStatus !== IntegrityStatus.INTACT || doc.isMissing) &&
            prevMeta.lastTamperSource !== 'google_drive';
          if (wasDiskTampered) {
            doc.fileHash = actualHash;
            doc.integrityStatus = IntegrityStatus.INTACT;
            doc.isMissing = false;
            const health = this.computeHealth({
              description: doc.description,
              expiresAt: doc.expiresAt,
              fileSize: buffer.length,
              integrityStatus: IntegrityStatus.INTACT,
              isMissing: false,
              hasMissingAppendix: doc.hasMissingAppendix,
            });
            doc.healthScore = health.score;
            doc.healthStatus = health.status;
            doc.healthDeductions = health.deductions;
            doc.metadata = {
              ...prevMeta,
              lastAlertedTamperMarker: undefined,
              lastTamperSource: undefined,
            };
            doc.markModified('metadata');
            await doc.save();

            await this.incidentModel.updateMany(
              {
                documentId: doc._id,
                status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
                type: { $in: [IncidentType.INTEGRITY_VIOLATION, IncidentType.MISSING_FILE] },
              },
              {
                $set: {
                  status: IncidentStatus.RESOLVED,
                  resolvedAt: new Date(),
                  resolutionNotes:
                    'Tự động đóng: tệp lưu trữ đã khớp trở lại 100% với mã SHA-256 niêm phong.',
                },
                $push: {
                  timeline: {
                    action: 'AUTO_RESOLVED',
                    note: 'Giám sát tự động xác nhận tệp trên ổ đĩa đã nguyên vẹn trở lại',
                    timestamp: new Date(),
                  },
                },
              },
            );
          }
        }
      } else if (doc.filePath && !doc.driveFileId) {
        missingCount += 1;
        const marker = 'disk_missing';
        const alreadyAlerted = prevMeta.lastAlertedTamperMarker === marker;

        doc.integrityStatus = IntegrityStatus.MISSING;
        doc.isMissing = true;
        const health = this.computeHealth({
          description: doc.description,
          expiresAt: doc.expiresAt,
          fileSize: doc.fileSize,
          integrityStatus: IntegrityStatus.MISSING,
          isMissing: true,
          hasMissingAppendix: doc.hasMissingAppendix,
        });
        doc.healthScore = health.score;
        doc.healthStatus = health.status;
        doc.healthDeductions = health.deductions;
        doc.lastIntegrityCheckAt = new Date();
        doc.metadata = {
          ...prevMeta,
          lastAlertedTamperMarker: marker,
          lastTamperSource: 'local_storage',
        };
        doc.markModified('metadata');
        await doc.save();

        if (!alreadyAlerted) {
          const description = `Tệp vật lý "${doc.title}" (${doc.originalFileName}) không còn tồn tại trên bộ lưu trữ máy chủ. Bản sao lưu sạch vẫn khả dụng để khôi phục 1-Click.`;
          const incident = await this.upsertDiskIntegrityIncident({
            doc,
            title: `Phát hiện thất lạc tệp vật lý: ${doc.title}`,
            description,
            type: IncidentType.MISSING_FILE,
            timelineNote: `Giám sát tự động (${triggerSource}) phát hiện tệp vật lý bị xóa khỏi bộ lưu trữ`,
          });
          const rec = await this.stageDiskPendingRecovery({
            doc,
            incidentId: incident._id,
            reason: `Khôi phục tệp bị xóa ngoài hệ thống (${incident.incidentCode})`,
            expectedHash: expected,
            corruptedHash: 'MISSING_ON_DISK',
          });
          events.push({
            incidentId: incident._id.toString(),
            incidentCode: incident.incidentCode,
            recoveryId: rec.recoveryId,
            recoveryCode: rec.recoveryCode,
            approvalToken: rec.approvalToken,
            documentId: doc._id.toString(),
            title: doc.title,
            originalFileName: doc.originalFileName,
            expectedHash: expected,
            actualHash: 'MISSING_ON_DISK',
            ownerEmail: doc.ownerEmail || '',
            actorEmail: 'external-storage-delete',
            severity: 'critical',
            source: 'local_storage',
            description,
          });
        }
      }
    }

    return { checkedCount, tamperedCount, missingCount, events };
  }

  /**
   * Giám sát toàn vẹn tự động 24/7 cho MỌI hoàn cảnh:
   * 1. Quét toàn bộ tệp Google Drive đang theo dõi của mọi tài khoản đã kết nối OAuth.
   * 2. Quét toàn bộ tệp vật lý lưu trên đĩa máy chủ.
   * 3. Trả về danh sách sự kiện sai lệch mới phát hiện (để n8n WF-08 đẩy sang WF-02 gửi Gmail + AI SOC,
   *    hoặc Backend tự đẩy sang WF-02 khi gọi trực tiếp).
   */
  async runContinuousIntegrityWatch(options?: {
    triggerSource?: string;
    dispatchViaN8n?: boolean;
    includeDriveDiscovery?: boolean;
  }) {
    const startedAt = new Date();
    const triggerSource = options?.triggerSource || 'n8n_continuous_watch';
    const dispatchViaN8n = options?.dispatchViaN8n ?? true;

    const driveSummary = this.googleWorkspace
      ? await this.googleWorkspace.watchAllConnectedUsersDrive({
          includeDiscovery: options?.includeDriveDiscovery ?? true,
          dispatchAlert: false,
        })
      : {
          usersScanned: 0,
          filesChecked: 0,
          createdCount: 0,
          verifiedCount: 0,
          tamperedCount: 0,
          missingCount: 0,
          events: [] as IntegrityTamperEvent[],
          perUser: [],
        };

    const driveFlaggedDocIds = new Set(driveSummary.events.map((e) => e.documentId));

    const allActiveDocs = await this.documentModel
      .find({ status: { $ne: DocumentStatus.DELETED } })
      .exec();

    const diskSummary = await this.inspectLocalDiskIntegrity(
      allActiveDocs,
      driveFlaggedDocIds,
      triggerSource,
    );

    const publicWebBase = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000').replace(/\/+$/, '');
    const publicApiBase =
      publicWebBase.includes('localhost:3000') || publicWebBase.includes('127.0.0.1:3000')
        ? `http://localhost:${process.env.PORT || '3001'}`
        : publicWebBase;

    const detectedEvents: IntegrityTamperEvent[] = [
      ...driveSummary.events,
      ...diskSummary.events,
    ].map((ev) => ({
      ...ev,
      webIncidentUrl:
        ev.webIncidentUrl || `${publicWebBase}/incidents?incidentId=${ev.incidentId}`,
      quickRecoverUrl:
        ev.quickRecoverUrl ||
        (ev.approvalToken
          ? `${publicApiBase}/api/recovery/email-action?token=${encodeURIComponent(ev.approvalToken)}&action=approve`
          : `${publicWebBase}/recovery`),
    }));
    const autoRecover = await this.isAutoRecoverEnabled();

    if (dispatchViaN8n && detectedEvents.length > 0 && this.googleWorkspace) {
      for (const event of detectedEvents) {
        await this.googleWorkspace.dispatchTamperAlert(event);
      }
    }

    const durationMs = Math.max(1, Date.now() - startedAt.getTime());

    return {
      status: 'completed',
      triggerSource,
      autoRecover,
      durationMs,
      checkedAt: new Date().toISOString(),
      drive: {
        usersScanned: driveSummary.usersScanned,
        filesChecked: driveSummary.filesChecked,
        createdCount: driveSummary.createdCount,
        verifiedCount: driveSummary.verifiedCount,
        tamperedCount: driveSummary.tamperedCount,
        missingCount: driveSummary.missingCount,
        perUser: driveSummary.perUser,
      },
      localStorage: {
        filesChecked: diskSummary.checkedCount,
        tamperedCount: diskSummary.tamperedCount,
        missingCount: diskSummary.missingCount,
      },
      detectedCount: detectedEvents.length,
      detectedEvents,
    };
  }

  async runFullScan(
    triggerSource: TriggerSource | string = TriggerSource.MANUAL,
    viewer?: DocumentViewer,
  ) {
    const startedAt = new Date();

    // Trước khi tính sức khỏe cục bộ, chủ động kiểm tra luôn các tệp Google Drive của người dùng (hoặc toàn bộ nếu hệ thống quét)
    let driveEvents: IntegrityTamperEvent[] = [];
    if (this.googleWorkspace) {
      try {
        if (viewer && viewer.id !== 'n8n-service') {
          const userModel = this.documentModel.db.collection('users');
          const userDoc = await userModel.findOne(
            viewer.id && Types.ObjectId.isValid(viewer.id)
              ? { _id: new Types.ObjectId(viewer.id) }
              : { email: viewer.email?.toLowerCase() },
          );
          if (userDoc && (userDoc.googleRefreshToken || userDoc.googleAccessToken)) {
            const driveRes = await this.googleWorkspace.syncUserDrive({
              userId: String(userDoc._id),
              email: String(userDoc.email || ''),
            });
            this.logger.debug(
              `HealthScanner đồng bộ Drive (${driveRes.email}): quét ${driveRes.scannedFiles}, lệch ${driveRes.tamperedCount}`,
            );
          }
        } else {
          const allDrive = await this.googleWorkspace.watchAllConnectedUsersDrive({
            includeDiscovery: false,
            dispatchAlert: true,
          });
          driveEvents = allDrive.events;
        }
      } catch (err: any) {
        this.logger.debug(`Bỏ qua kiểm tra Drive trong runFullScan: ${err?.message}`);
      }
    }

    const visibilityFilter =
      viewer && viewer.id !== 'n8n-service'
        ? buildVisibleDocumentsFilter(viewer, 'accessible')
        : {};
    const docs = await this.documentModel
      .find({ status: { $ne: DocumentStatus.DELETED }, ...visibilityFilter })
      .exec();

    const driveFlaggedDocIds = new Set(driveEvents.map((e) => e.documentId));
    const diskCheck = await this.inspectLocalDiskIntegrity(
      docs,
      driveFlaggedDocIds,
      String(triggerSource),
    );
    if (diskCheck.events.length > 0 && this.googleWorkspace) {
      for (const ev of diskCheck.events) {
        await this.googleWorkspace.dispatchTamperAlert(ev);
      }
    }

    let incidentsCreatedCount = driveEvents.length + diskCheck.events.length;
    const results = [];

    for (const doc of docs) {
      const health = this.computeHealth({
        description: doc.description,
        expiresAt: doc.expiresAt,
        fileSize: doc.fileSize,
        integrityStatus: doc.integrityStatus,
        isMissing: doc.isMissing,
        hasMissingAppendix: doc.hasMissingAppendix,
      });

      doc.healthScore = health.score;
      doc.healthStatus = health.status;
      doc.healthDeductions = health.deductions;
      doc.lastHealthScanAt = new Date();
      await doc.save();

      const isExpired = Boolean(
        doc.expiresAt && new Date(doc.expiresAt).getTime() <= Date.now(),
      );
      const hasRisk =
        doc.integrityStatus === IntegrityStatus.TAMPERED ||
        doc.integrityStatus === IntegrityStatus.MISSING ||
        doc.isMissing ||
        doc.healthScore < 50 ||
        isExpired;

      if (hasRisk) {
        const existingIncident = await this.incidentModel
          .findOne({
            documentId: doc._id,
            status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
          })
          .exec();

        if (!existingIncident) {
          const incidentCode = `INC-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
          const isIntegrity = doc.integrityStatus !== IntegrityStatus.INTACT || doc.isMissing;
          await this.incidentModel.create({
            incidentCode,
            documentId: doc._id,
            title: isIntegrity
              ? `Vi phạm toàn vẹn SHA-256: ${doc.title}`
              : isExpired
                ? `Tài liệu quá hạn hiệu lực: ${doc.title}`
                : `Cảnh báo điểm sức khỏe thấp (${doc.healthScore}/100): ${doc.title}`,
            severity: isIntegrity
              ? IncidentSeverity.CRITICAL
              : doc.healthScore < 50
                ? IncidentSeverity.CRITICAL
                : IncidentSeverity.HIGH,
            type: isIntegrity
              ? doc.integrityStatus === IntegrityStatus.MISSING || doc.isMissing
                ? IncidentType.MISSING_FILE
                : IncidentType.INTEGRITY_VIOLATION
              : isExpired
                ? IncidentType.EXPIRING_SOON
                : IncidentType.LOW_HEALTH_SCORE,
            status: IncidentStatus.OPEN,
            description:
              health.deductions.map((d) => d.reason).join('; ') ||
              'Phát hiện bất thường khi quét sức khỏe tài liệu toàn diện',
            timeline: [
              {
                action: 'CREATED',
                note: `Tự động tạo từ Health Scanner (${triggerSource})`,
                timestamp: new Date(),
              },
            ],
          });
          incidentsCreatedCount += 1;
        }
      } else if (doc.healthScore >= 80 && doc.integrityStatus === IntegrityStatus.INTACT && !doc.isMissing) {
        // Tài liệu đã đạt chuẩn an toàn -> tự động đóng các sự cố tự động cũ còn mở
        await this.incidentModel.updateMany(
          {
            documentId: doc._id,
            status: IncidentStatus.OPEN,
            type: {
              $in: [
                IncidentType.INTEGRITY_VIOLATION,
                IncidentType.MISSING_FILE,
                IncidentType.LOW_HEALTH_SCORE,
                IncidentType.EXPIRING_SOON,
              ],
            },
          },
          {
            $set: {
              status: IncidentStatus.RESOLVED,
              resolvedAt: new Date(),
              resolutionNotes:
                'Tự động đóng bởi Health Scanner: tài liệu đã đạt chuẩn toàn vẹn SHA-256 và điểm sức khỏe an toàn.',
            },
            $push: {
              timeline: {
                action: 'AUTO_RESOLVED',
                note: 'Health Scanner xác nhận tài liệu đã khỏe mạnh và nguyên vẹn SHA-256',
                timestamp: new Date(),
              },
            },
          },
        );
      }

      results.push(this.mapScanResult(doc));
    }

    const totalScanned = docs.length;
    const healthyCount = docs.filter((d) => d.healthStatus === HealthStatus.HEALTHY).length;
    const warningCount = docs.filter((d) => d.healthStatus === HealthStatus.WARNING).length;
    const criticalCount = docs.filter((d) => d.healthStatus === HealthStatus.CRITICAL).length;
    const tamperedCount = docs.filter(
      (d) => d.integrityStatus !== IntegrityStatus.INTACT,
    ).length;
    const averageScore =
      totalScanned > 0
        ? Math.round(docs.reduce((sum, d) => sum + d.healthScore, 0) / totalScanned)
        : 0;

    // Lưu snapshot ngày hôm nay
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const openIncidents = await this.incidentModel.countDocuments({
      status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
    });
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const expiringIn30DaysDocuments = await this.documentModel.countDocuments({
      status: DocumentStatus.ACTIVE,
      expiresAt: { $lte: in30Days },
    });

    const topRiskRadar = docs
      .slice()
      .sort((a, b) => a.healthScore - b.healthScore)
      .slice(0, 5)
      .map((d) => ({
        documentId: new Types.ObjectId(d._id),
        title: d.title,
        department: d.department,
        healthScore: d.healthScore,
        primaryRiskReason:
          d.healthDeductions?.[0]?.reason || this.getRecommendedAction(d),
      }));

    await this.snapshotModel
      .findOneAndUpdate(
        { snapshotDate: today },
        {
          $set: {
            snapshotDate: today,
            overallHealthScore: averageScore,
            totalDocuments: totalScanned,
            healthyDocuments: healthyCount,
            warningDocuments: warningCount,
            criticalDocuments: criticalCount,
            openIncidents,
            expiringIn30DaysDocuments,
            topRiskRadar,
          },
        },
        { upsert: true, new: true },
      )
      .exec();

    const completedAt = new Date();
    const validTrigger = Object.values(TriggerSource).includes(triggerSource as TriggerSource)
      ? (triggerSource as TriggerSource)
      : TriggerSource.MANUAL;

    await this.automationLogModel.create({
      workflowType: WorkflowType.HEALTH_SCANNER,
      workflowName: 'DocuGuard — Quét Sức Khỏe & Toàn Vẹn Định Kỳ',
      triggerSource: validTrigger,
      status: WorkflowExecutionStatus.SUCCESS,
      scannedDocumentsCount: totalScanned,
      healthyCount,
      warningCount,
      criticalCount,
      incidentsCreatedCount,
      startedAt,
      completedAt,
      durationMs: Math.max(1, completedAt.getTime() - startedAt.getTime()),
      payload: { averageScore, tamperedCount },
    });

    await this.auditService?.logAction({
      action: AuditAction.WORKFLOW_HEALTH_SCAN,
      entityType: AuditEntityType.WORKFLOW,
      entityName: 'Health Scanner Full Scan',
      actorName: validTrigger === TriggerSource.MANUAL ? 'Quản trị viên DocuGuard' : 'Hệ thống tự động',
      severity: tamperedCount > 0 || criticalCount > 0 ? 'warning' : 'info',
      description: `Đã quét ${totalScanned} tài liệu — Điểm TB: ${averageScore}/100, Nguy hiểm: ${criticalCount}, Sai lệch SHA-256: ${tamperedCount}`,
    });

    this.n8nClient
      .triggerHealthScan({
        _skipAutomationLog: true,
        triggerSource: validTrigger,
        totalScanned,
        averageScore,
        tamperedCount,
        incidentsCreatedCount,
      })
      .catch((err) => {
        this.logger.debug(`n8n health scan webhook optional notify failed: ${err?.message}`);
      });

    return {
      totalScanned,
      averageScore,
      healthyCount,
      warningCount,
      criticalCount,
      tamperedCount,
      incidentsCreatedCount,
      scannedAt: completedAt.toISOString(),
      results,
    };
  }
}

