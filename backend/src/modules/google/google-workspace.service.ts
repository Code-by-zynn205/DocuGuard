import {
  BadRequestException,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { appConfig } from '../../config/app.config.js';
import { User, UserDocument } from '../../database/schemas/user.schema.js';
import {
  Document,
  DocumentCategory,
  DocumentDocument,
  DocumentStatus,
  DocumentVisibility,
  HealthStatus,
  IntegrityStatus,
} from '../../database/schemas/document.schema.js';
import {
  DocumentVersion,
  DocumentVersionDocument,
} from '../../database/schemas/document-version.schema.js';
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
import { AuditAction, AuditEntityType } from '../../database/schemas/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { N8nClient } from '../../integrations/n8n/n8n.client.js';
import { classifyDocumentByRules } from '../documents/document-organizer.util.js';
import { OcrService } from '../documents/ocr.service.js';
import { extractTextFromPdfBuffer } from '../documents/pdf-text.util.js';

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  md5Checksum?: string;
  headRevisionId?: string;
  trashed?: boolean;
  webViewLink?: string;
  capabilities?: { canEdit?: boolean };
  lastModifyingUser?: { displayName?: string; emailAddress?: string };
}

export interface IntegrityTamperEvent {
  incidentId: string;
  incidentCode: string;
  recoveryId?: string;
  recoveryCode?: string;
  approvalToken?: string;
  documentId: string;
  title: string;
  originalFileName: string;
  expectedHash: string;
  actualHash: string;
  ownerEmail: string;
  actorEmail?: string;
  severity: 'critical' | 'high';
  source: 'google_drive' | 'local_storage';
  description: string;
  driveWebViewLink?: string;
  webIncidentUrl?: string;
  quickRecoverUrl?: string;
}

@Injectable()
export class GoogleWorkspaceService {
  private readonly logger = new Logger(GoogleWorkspaceService.name);
  private readonly storageDir: string;
  private readonly backupDir: string;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Document.name) private readonly documentModel: Model<DocumentDocument>,
    @InjectModel(DocumentVersion.name)
    private readonly versionModel: Model<DocumentVersionDocument>,
    @InjectModel(Incident.name) private readonly incidentModel: Model<IncidentDocument>,
    private readonly n8nClient: N8nClient,
    @Optional() private readonly auditService?: AuditService,
    @Optional() @InjectModel(Recovery.name) private readonly recoveryModel?: Model<RecoveryDocument>,
    @Optional() private readonly ocrService?: OcrService,
  ) {
    this.storageDir = path.resolve(process.cwd(), appConfig.documentStoragePath);
    this.backupDir = path.resolve(this.storageDir, '..', 'backups');
    fs.mkdirSync(this.storageDir, { recursive: true });
    fs.mkdirSync(this.backupDir, { recursive: true });
  }

  private async resolveGoogleUser(identifier?: { userId?: string; email?: string }): Promise<UserDocument | null> {
    const hasExplicitTarget = Boolean(identifier?.userId || identifier?.email);

    if (identifier?.userId && Types.ObjectId.isValid(identifier.userId)) {
      const byId = await this.userModel.findById(identifier.userId).exec();
      if (byId && (byId.googleAccessToken || byId.googleRefreshToken)) {
        return byId;
      }
    }

    if (identifier?.email) {
      const byEmail = await this.userModel
        .findOne({ email: identifier.email.toLowerCase().trim() })
        .exec();
      if (byEmail && (byEmail.googleAccessToken || byEmail.googleRefreshToken)) {
        return byEmail;
      }
    }

    // Nếu request thuộc về một tài khoản cụ thể chưa kết nối Google, TUYỆT ĐỐI không fallback sang token của người khác
    if (hasExplicitTarget) {
      return null;
    }

    return this.userModel
      .findOne({
        $or: [
          { googleRefreshToken: { $exists: true, $ne: '' } },
          { googleAccessToken: { $exists: true, $ne: '' } },
        ],
      })
      .sort({ updatedAt: -1 })
      .exec();
  }

  private async getValidAccessToken(user: UserDocument): Promise<string> {
    const expiresAt = user.googleTokenExpiresAt ? new Date(user.googleTokenExpiresAt).getTime() : 0;
    const isExpired = !expiresAt || expiresAt <= Date.now() + 60_000;

    if (!isExpired && user.googleAccessToken) {
      return user.googleAccessToken;
    }

    if (user.googleRefreshToken && appConfig.googleClientId && appConfig.googleClientSecret) {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: appConfig.googleClientId,
          client_secret: appConfig.googleClientSecret,
          refresh_token: user.googleRefreshToken,
          grant_type: 'refresh_token',
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as { access_token: string; expires_in?: number };
        user.googleAccessToken = data.access_token;
        user.googleTokenExpiresAt = new Date(Date.now() + (data.expires_in ?? 3600) * 1000);
        await user.save();
        return data.access_token;
      }
    }

    if (user.googleAccessToken) {
      return user.googleAccessToken;
    }

    throw new BadRequestException('Phiên kết nối Google đã hết hạn. Vui lòng đăng nhập lại bằng Google.');
  }

  async getStatus(identifier?: { userId?: string; email?: string }) {
    const googleConfigured = Boolean(appConfig.googleClientId && appConfig.googleClientSecret);
    const user = await this.resolveGoogleUser(identifier);

    const driveDocsCount = user
      ? await this.documentModel.countDocuments({
          status: { $ne: DocumentStatus.DELETED },
          $and: [
            {
              $or: [
                { driveFileId: { $exists: true, $nin: ['', null] } },
                { 'metadata.driveFileId': { $exists: true, $nin: ['', null] } },
              ],
            },
            {
              $or: [
                { uploadedBy: user._id },
                { ownerEmail: user.email.toLowerCase() },
              ],
            },
          ],
        })
      : 0;

    return {
      googleConfigured,
      connected: Boolean(user),
      connectedEmail: user?.email ?? null,
      connectedName: user?.fullName ?? null,
      avatarUrl: user?.avatarUrl ?? null,
      driveSyncedAt: user?.driveSyncedAt ? user.driveSyncedAt.toISOString() : null,
      syncedDocumentsCount: driveDocsCount,
    };
  }

  async listDriveFiles(identifier?: { userId?: string; email?: string }): Promise<DriveFileItem[]> {
    const user = await this.resolveGoogleUser(identifier);
    if (!user) {
      return [];
    }

    const accessToken = await this.getValidAccessToken(user);
    const params = new URLSearchParams({
      pageSize: '25',
      orderBy: 'modifiedTime desc',
      q: "trashed = false and mimeType != 'application/vnd.google-apps.folder' and 'me' in owners",
      fields: 'files(id,name,mimeType,size,modifiedTime,md5Checksum,headRevisionId,trashed,webViewLink,lastModifyingUser,capabilities(canEdit))',
    });

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!res.ok) {
      const errText = await res.text();
      this.logger.warn(`Google Drive API lỗi (${res.status}): ${errText}`);
      throw new BadRequestException('Không thể đọc danh sách tệp từ Google Drive.');
    }

    const data = (await res.json()) as { files?: DriveFileItem[] };
    return data.files ?? [];
  }

  private async downloadDriveFile(
    accessToken: string,
    file: DriveFileItem,
  ): Promise<{ buffer: Buffer; mimeType: string; fileName: string }> {
    const isGoogleDoc = file.mimeType.startsWith('application/vnd.google-apps.');
    const exportMime = file.mimeType === 'application/vnd.google-apps.spreadsheet'
      ? 'text/csv'
      : 'text/plain';

    const url = isGoogleDoc
      ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/export?mimeType=${encodeURIComponent(exportMime)}`
      : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`;

    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      throw new Error(`Không tải được tệp Drive "${file.name}" (${res.status})`);
    }

    const arrayBuffer = await res.arrayBuffer();
    const ext = isGoogleDoc ? (exportMime === 'text/csv' ? '.csv' : '.txt') : '';
    return {
      buffer: Buffer.from(arrayBuffer),
      mimeType: isGoogleDoc ? exportMime : file.mimeType,
      fileName: ext && !file.name.endsWith(ext) ? `${file.name}${ext}` : file.name,
    };
  }

  private inferCategoryFromName(name: string): DocumentCategory {
    const lower = name.toLowerCase();
    if (lower.includes('hop dong') || lower.includes('contract') || lower.includes('nda')) {
      return DocumentCategory.CONTRACT;
    }
    if (lower.includes('hoa don') || lower.includes('invoice') || lower.includes('tai chinh') || lower.includes('bao cao')) {
      return DocumentCategory.FINANCIAL;
    }
    if (lower.includes('luat') || lower.includes('phap') || lower.includes('chinh sach') || lower.includes('policy')) {
      return DocumentCategory.LEGAL;
    }
    if (lower.includes('nhan su') || lower.includes('hr') || lower.includes('cv')) {
      return DocumentCategory.HR;
    }
    if (lower.includes('ky thuat') || lower.includes('api') || lower.includes('spec')) {
      return DocumentCategory.TECHNICAL;
    }
    return DocumentCategory.OPERATIONAL;
  }

  private shouldSkipDriveFile(file: DriveFileItem): boolean {
    const unsupportedTypes = new Set([
      'application/vnd.google-apps.shortcut',
      'application/vnd.google-apps.form',
      'application/vnd.google-apps.map',
      'application/vnd.google-apps.site',
      'application/vnd.google-apps.jam',
    ]);
    if (unsupportedTypes.has(file.mimeType)) {
      return true;
    }
    const maxBytes = 15 * 1024 * 1024;
    if (file.size && Number(file.size) > maxBytes) {
      this.logger.warn(`Bỏ qua tệp Drive quá lớn (>15MB): "${file.name}"`);
      return true;
    }
    return false;
  }

  private async isAutoRecoverOnTamperEnabled(): Promise<boolean> {
    try {
      const settings = await this.userModel.db
        .collection('system_settings')
        .findOne({ _id: 'global_settings' as any });
      return Boolean(settings?.autoRecoverOnTamper);
    } catch {
      return false;
    }
  }

  private async fetchDriveFileMeta(
    accessToken: string,
    driveFileId: string,
  ): Promise<{ status: number; meta?: DriveFileItem }> {
    const fields =
      'id,name,mimeType,size,modifiedTime,md5Checksum,headRevisionId,trashed,webViewLink,lastModifyingUser,capabilities(canEdit)';
    const res = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?fields=${encodeURIComponent(fields)}&supportsAllDrives=true`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) {
      return { status: res.status };
    }
    const meta = (await res.json()) as DriveFileItem;
    return { status: 200, meta };
  }

  private async upsertDriveIncident(params: {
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

  private async stageDrivePendingRecovery(params: {
    doc: DocumentDocument;
    incidentId: Types.ObjectId;
    reason: string;
    expectedHash: string;
    corruptedHash: string;
    requestedBy?: Types.ObjectId;
  }): Promise<{ recoveryId?: string; recoveryCode?: string; approvalToken?: string }> {
    if (!this.recoveryModel) {
      return {};
    }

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
      requestedBy: params.requestedBy || params.doc.uploadedBy || new Types.ObjectId(),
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

  async sendTamperAlertFallbackEmail(event: IntegrityTamperEvent, user?: UserDocument) {
    const publicBase = appConfig.frontendOrigin.replace(/\/+$/, '');
    const sourceLabel =
      event.source === 'google_drive' ? 'Google Drive (chỉnh sửa ngoài web)' : 'Lưu trữ máy chủ';
    const approveUrl = event.approvalToken
      ? `${publicBase}/api/recovery/email-action?token=${encodeURIComponent(event.approvalToken)}&action=approve`
      : `${publicBase}/recovery`;

    return this.sendGmail({
      toEmail: event.ownerEmail,
      subject: `[KHẨN CẤP] DocuGuard phát hiện thay đổi ngoài luồng: ${event.title} (${event.incidentCode})`,
      htmlBody: `
        <div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:22px;border:1px solid #fecdd3;border-radius:12px;background:#fff1f2;color:#0f172a;">
          <h2 style="color:#be123c;margin-top:0;">Cảnh báo Toàn vẹn SHA-256 (${event.incidentCode})</h2>
          <p>Hệ thống giám sát tự động <b>DocuGuard</b> phát hiện tài liệu của tài khoản <b>${event.ownerEmail}</b> bị thay đổi ngoài luồng:</p>
          <ul style="line-height:1.7;">
            <li><b>Tài liệu:</b> ${event.title} (${event.originalFileName})</li>
            <li><b>Nguồn phát hiện:</b> ${sourceLabel}</li>
            <li><b>Người chỉnh sửa cuối:</b> ${event.actorEmail || 'Không xác định'}</li>
            <li><b>SHA-256 bản gốc:</b> <code>${event.expectedHash}</code></li>
            <li><b>SHA-256 thực tế:</b> <code style="color:#be123c;">${event.actualHash}</code></li>
          </ul>
          <p style="margin-top:18px;">
            <a href="${approveUrl}" style="display:inline-block;padding:10px 18px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;margin-right:10px;">Khôi phục bản gốc 1-Click</a>
            <a href="${publicBase}/incidents?incidentId=${event.incidentId}" style="display:inline-block;padding:10px 18px;background:#be123c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">Mở Chi tiết Sự cố</a>
          </p>
        </div>
      `,
      user,
    });
  }

  async dispatchTamperAlert(event: IntegrityTamperEvent, user?: UserDocument): Promise<void> {
    const autoRecover = await this.isAutoRecoverOnTamperEnabled();
    const publicWebBase = appConfig.frontendOrigin.replace(/\/+$/, '');
    const publicApiBase =
      publicWebBase.includes('localhost:3000') || publicWebBase.includes('127.0.0.1:3000')
        ? `http://localhost:${appConfig.port}`
        : publicWebBase;
    const webIncidentUrl =
      event.webIncidentUrl || `${publicWebBase}/incidents?incidentId=${event.incidentId}`;
    const quickRecoverUrl =
      event.quickRecoverUrl ||
      (event.approvalToken
        ? `${publicApiBase}/api/recovery/email-action?token=${encodeURIComponent(event.approvalToken)}&action=approve`
        : `${publicWebBase}/recovery`);

    const delivered = await this.n8nClient
      .triggerIncidentWorkflow({
        incidentId: event.incidentId,
        incidentCode: event.incidentCode,
        recoveryId: event.recoveryId,
        recoveryCode: event.recoveryCode,
        approvalToken: event.approvalToken,
        documentId: event.documentId,
        title: event.title,
        originalFileName: event.originalFileName,
        expectedHash: event.expectedHash,
        actualHash: event.actualHash,
        actorEmail: event.actorEmail || event.ownerEmail,
        ownerEmail: event.ownerEmail,
        severity: event.severity,
        source: event.source,
        description: event.description,
        driveWebViewLink: event.driveWebViewLink,
        webIncidentUrl,
        quickRecoverUrl,
        autoRecover,
      })
      .catch(() => false);

    if (!delivered && event.ownerEmail) {
      await this.sendTamperAlertFallbackEmail(
        { ...event, webIncidentUrl, quickRecoverUrl },
        user,
      ).catch(() => undefined);
    }
  }

  private async evaluateExistingDriveDoc(params: {
    accessToken: string;
    user: UserDocument;
    existing: DocumentDocument;
    meta: DriveFileItem;
    dispatchAlert: boolean;
  }): Promise<{
    outcome: 'verified' | 'tampered' | 'missing' | 'skipped';
    event?: IntegrityTamperEvent;
  }> {
    const { accessToken, user, existing, meta, dispatchAlert } = params;
    const prevMeta = (existing.metadata ?? {}) as Record<string, any>;
    const expectedHash = existing.backupHash || existing.fileHash;
    const ownerEmail = (existing.ownerEmail || user.email || '').toLowerCase();

    if (meta.trashed) {
      const marker = 'drive_trashed';
      // Nếu đã từng cảnh báo hoặc chủ sở hữu đã xác nhận tệp xóa cũ từ trước -> không cảnh báo lặp lại
      if (
        prevMeta.lastAlertedTamperMarker === marker ||
        prevMeta.historicalDriveTrashedAcknowledged === true
      ) {
        return { outcome: 'skipped' };
      }

      existing.integrityStatus = IntegrityStatus.MISSING;
      existing.isMissing = true;
      existing.healthScore = 30;
      existing.healthStatus = HealthStatus.CRITICAL;
      existing.healthDeductions = [
        ...(existing.healthDeductions ?? []).filter(
          (d) => d.rule !== 'MISSING_FILE' && d.rule !== 'INTEGRITY_TAMPERED',
        ),
        {
          rule: 'MISSING_FILE',
          reason: 'Tệp trên Google Drive đã bị chuyển vào thùng rác hoặc xóa ngoài luồng',
          pointsDeducted: 70,
          detectedAt: new Date(),
        },
      ];
      existing.lastIntegrityCheckAt = new Date();
      existing.metadata = {
        ...prevMeta,
        driveModifiedTime: meta.modifiedTime ?? prevMeta.driveModifiedTime,
        driveWebViewLink: meta.webViewLink ?? prevMeta.driveWebViewLink,
        lastModifyingUser: meta.lastModifyingUser?.emailAddress ?? prevMeta.lastModifyingUser,
        lastAlertedTamperMarker: marker,
        lastTamperSource: 'google_drive',
      };
      existing.markModified('metadata');
      await existing.save();

      const actorEmail = meta.lastModifyingUser?.emailAddress || user.email;
      const description = `Tệp "${existing.title}" đã bị xóa hoặc chuyển vào thùng rác trên Google Drive ngoài luồng (tài khoản thao tác: ${actorEmail}). Bản sao lưu sạch vẫn được giữ an toàn trên DocuGuard.`;
      const incident = await this.upsertDriveIncident({
        doc: existing,
        title: `Tệp bị xóa trên Google Drive: ${existing.title}`,
        description,
        type: IncidentType.MISSING_FILE,
        timelineNote: `Giám sát tự động phát hiện tệp bị xóa trên Google Drive bởi ${actorEmail}`,
      });
      const rec = await this.stageDrivePendingRecovery({
        doc: existing,
        incidentId: incident._id,
        reason: `Khôi phục sau khi tệp bị xóa trên Google Drive (${incident.incidentCode})`,
        expectedHash,
        corruptedHash: 'DELETED_ON_GOOGLE_DRIVE',
        requestedBy: user._id,
      });

      await this.auditService?.logAction({
        action: AuditAction.DOCUMENT_TAMPER_DETECTED,
        entityType: AuditEntityType.DOCUMENT,
        entityId: existing._id,
        entityName: existing.title,
        actorId: user._id,
        actorEmail,
        actorName: meta.lastModifyingUser?.displayName || actorEmail,
        severity: 'critical',
        description,
      });

      const event: IntegrityTamperEvent = {
        incidentId: incident._id.toString(),
        incidentCode: incident.incidentCode,
        recoveryId: rec.recoveryId,
        recoveryCode: rec.recoveryCode,
        approvalToken: rec.approvalToken,
        documentId: existing._id.toString(),
        title: existing.title,
        originalFileName: existing.originalFileName,
        expectedHash,
        actualHash: 'DELETED_ON_GOOGLE_DRIVE',
        ownerEmail,
        actorEmail,
        severity: 'critical',
        source: 'google_drive',
        description,
        driveWebViewLink: meta.webViewLink || prevMeta.driveWebViewLink,
      };
      if (dispatchAlert) {
        await this.dispatchTamperAlert(event, user);
      }
      return { outcome: 'missing', event };
    }

    // Fast-path: bỏ qua tải nội dung nếu tệp đang nguyên vẹn và metadata phiên bản trên Drive hoàn toàn không đổi
    const metadataUnchanged =
      existing.integrityStatus === IntegrityStatus.INTACT &&
      !existing.isMissing &&
      Boolean(prevMeta.driveModifiedTime) &&
      Boolean(meta.modifiedTime) &&
      meta.modifiedTime === prevMeta.driveModifiedTime &&
      (!meta.md5Checksum ||
        !prevMeta.driveMd5Checksum ||
        meta.md5Checksum === prevMeta.driveMd5Checksum) &&
      (!meta.headRevisionId ||
        !prevMeta.driveHeadRevisionId ||
        meta.headRevisionId === prevMeta.driveHeadRevisionId);

    if (metadataUnchanged) {
      existing.lastIntegrityCheckAt = new Date();
      await existing.save();
      return { outcome: 'verified' };
    }

    if (this.shouldSkipDriveFile(meta)) {
      return { outcome: 'skipped' };
    }

    const { buffer } = await this.downloadDriveFile(accessToken, meta);
    const currentHash = crypto.createHash('sha256').update(buffer).digest('hex');

    if (currentHash === expectedHash) {
      const wasCompromised =
        existing.integrityStatus !== IntegrityStatus.INTACT || existing.isMissing;
      existing.fileHash = currentHash;
      existing.fileSize = buffer.length;
      existing.integrityStatus = IntegrityStatus.INTACT;
      existing.isMissing = false;
      existing.healthDeductions = (existing.healthDeductions ?? []).filter(
        (d) => d.rule !== 'INTEGRITY_TAMPERED' && d.rule !== 'MISSING_FILE',
      );
      const totalDeducted = existing.healthDeductions.reduce(
        (acc, d) => acc + (d.pointsDeducted || 0),
        0,
      );
      existing.healthScore = Math.max(0, Math.min(100, 100 - totalDeducted));
      existing.healthStatus =
        existing.healthScore >= 80
          ? HealthStatus.HEALTHY
          : existing.healthScore >= 50
            ? HealthStatus.WARNING
            : HealthStatus.CRITICAL;
      existing.lastIntegrityCheckAt = new Date();
      existing.metadata = {
        ...prevMeta,
        driveModifiedTime: meta.modifiedTime ?? prevMeta.driveModifiedTime,
        driveMd5Checksum: meta.md5Checksum ?? prevMeta.driveMd5Checksum,
        driveHeadRevisionId: meta.headRevisionId ?? prevMeta.driveHeadRevisionId,
        driveWebViewLink: meta.webViewLink ?? prevMeta.driveWebViewLink,
        lastModifyingUser: meta.lastModifyingUser?.emailAddress ?? prevMeta.lastModifyingUser,
        lastAlertedTamperMarker: undefined,
        lastTamperSource: undefined,
      };
      existing.markModified('metadata');
      await existing.save();

      if (wasCompromised) {
        await this.incidentModel.updateMany(
          {
            documentId: existing._id,
            status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
            type: { $in: [IncidentType.INTEGRITY_VIOLATION, IncidentType.MISSING_FILE] },
          },
          {
            $set: {
              status: IncidentStatus.RESOLVED,
              resolvedAt: new Date(),
              resolutionNotes:
                'Tự động đóng: nội dung trên Google Drive đã khớp trở lại 100% với mã SHA-256 niêm phong.',
            },
            $push: {
              timeline: {
                action: 'AUTO_RESOLVED',
                note: 'Giám sát tự động xác nhận SHA-256 Google Drive đã nguyên vẹn trở lại',
                timestamp: new Date(),
              },
            },
          },
        );
      }

      return { outcome: 'verified' };
    }

    // PHÁT HIỆN SAI LỆCH SHA-256 THỰC TẾ TRÊN GOOGLE DRIVE!
    // Đồng bộ bản bị chỉnh sửa vào filePath (giữ nguyên backupFilePath sạch 100% để khôi phục 1-Click)
    const targetLocalPath = existing.filePath
      ? existing.filePath.startsWith('/app/')
        ? path.resolve(this.storageDir, path.basename(existing.filePath))
        : existing.filePath
      : path.resolve(this.storageDir, `${Date.now()}-${existing.originalFileName}`);
    try {
      fs.mkdirSync(path.dirname(targetLocalPath), { recursive: true });
      fs.writeFileSync(targetLocalPath, buffer);
    } catch (writeErr: any) {
      this.logger.warn(`Không lưu được bản sao tạm từ Drive cho "${existing.title}": ${writeErr?.message}`);
    }

    const alreadyAlerted = prevMeta.lastAlertedTamperMarker === currentHash;

    const actorEmail = meta.lastModifyingUser?.emailAddress || user.email;
    const actorDisplay = meta.lastModifyingUser?.displayName || actorEmail;

    existing.fileHash = currentHash;
    existing.fileSize = buffer.length;
    existing.integrityStatus = IntegrityStatus.TAMPERED;
    existing.isMissing = false;
    existing.healthDeductions = [
      ...(existing.healthDeductions ?? []).filter(
        (d) => d.rule !== 'INTEGRITY_TAMPERED' && d.rule !== 'MISSING_FILE',
      ),
      {
        rule: 'INTEGRITY_TAMPERED',
        reason: `Nội dung tệp trên Google Drive bị chỉnh sửa ngoài luồng (người sửa: ${actorEmail})`,
        pointsDeducted: 65,
        detectedAt: new Date(),
      },
    ];
    const totalDeducted = existing.healthDeductions.reduce(
      (acc, d) => acc + (d.pointsDeducted || 0),
      0,
    );
    existing.healthScore = Math.max(0, Math.min(100, 100 - totalDeducted));
    existing.healthStatus = HealthStatus.CRITICAL;
    existing.lastIntegrityCheckAt = new Date();
    existing.metadata = {
      ...prevMeta,
      driveModifiedTime: meta.modifiedTime ?? prevMeta.driveModifiedTime,
      driveMd5Checksum: meta.md5Checksum ?? prevMeta.driveMd5Checksum,
      driveHeadRevisionId: meta.headRevisionId ?? prevMeta.driveHeadRevisionId,
      driveWebViewLink: meta.webViewLink ?? prevMeta.driveWebViewLink,
      lastModifyingUser: actorEmail,
      lastAlertedTamperMarker: currentHash,
      lastTamperSource: 'google_drive',
    };
    existing.markModified('metadata');
    await existing.save();

    if (alreadyAlerted) {
      return { outcome: 'tampered' };
    }

    const description = `Phát hiện tài liệu "${existing.title}" bị sửa trực tiếp trên Google Drive ngoài web DocuGuard. Người sửa cuối: ${actorDisplay} (${actorEmail}). SHA-256 gốc (${expectedHash.slice(0, 16)}...) ≠ SHA-256 Google Drive (${currentHash.slice(0, 16)}...).`;

    const incident = await this.upsertDriveIncident({
      doc: existing,
      title: `Phát hiện sửa đổi trên Google Drive: ${existing.title}`,
      description,
      type: IncidentType.INTEGRITY_VIOLATION,
      timelineNote: `Giám sát tự động phát hiện sai lệch SHA-256 trên Google Drive (người sửa: ${actorEmail})`,
    });

    const rec = await this.stageDrivePendingRecovery({
      doc: existing,
      incidentId: incident._id,
      reason: `Chờ xử lý sau phát hiện sửa tệp trực tiếp trên Google Drive (${incident.incidentCode})`,
      expectedHash,
      corruptedHash: currentHash,
      requestedBy: user._id,
    });

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_TAMPER_DETECTED,
      entityType: AuditEntityType.DOCUMENT,
      entityId: existing._id,
      entityName: existing.title,
      actorId: user._id,
      actorEmail,
      actorName: actorDisplay,
      severity: 'critical',
      description: `Phát hiện sửa đổi trực tiếp trên Google Drive "${existing.title}" — lập sự cố ${incident.incidentCode}${rec.recoveryCode ? ` & điểm khôi phục ${rec.recoveryCode}` : ''}`,
    });

    const event: IntegrityTamperEvent = {
      incidentId: incident._id.toString(),
      incidentCode: incident.incidentCode,
      recoveryId: rec.recoveryId,
      recoveryCode: rec.recoveryCode,
      approvalToken: rec.approvalToken,
      documentId: existing._id.toString(),
      title: existing.title,
      originalFileName: existing.originalFileName,
      expectedHash,
      actualHash: currentHash,
      ownerEmail,
      actorEmail,
      severity: 'critical',
      source: 'google_drive',
      description,
      driveWebViewLink: meta.webViewLink || prevMeta.driveWebViewLink,
    };

    if (dispatchAlert) {
      await this.dispatchTamperAlert(event, user);
    }

    return { outcome: 'tampered', event };
  }

  private async syncSingleDriveFile(
    accessToken: string,
    user: UserDocument,
    file: DriveFileItem,
    dispatchAlert = true,
  ): Promise<{
    outcome: 'created' | 'verified' | 'tampered' | 'missing' | 'skipped';
    event?: IntegrityTamperEvent;
  }> {
    if (this.shouldSkipDriveFile(file)) {
      return { outcome: 'skipped' };
    }

    const existing = await this.documentModel
      .findOne({
        driveFileId: file.id,
        $or: [{ uploadedBy: user._id }, { ownerEmail: user.email.toLowerCase() }],
        status: { $ne: DocumentStatus.DELETED },
      })
      .exec();

    if (existing) {
      return this.evaluateExistingDriveDoc({
        accessToken,
        user,
        existing,
        meta: file,
        dispatchAlert,
      });
    }

    const { buffer, mimeType, fileName } = await this.downloadDriveFile(accessToken, file);
    const currentHash = crypto.createHash('sha256').update(buffer).digest('hex');

    const safeBase = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const filePath = path.resolve(this.storageDir, `${stamp}-${safeBase}`);
    const backupFilePath = path.resolve(this.backupDir, `${stamp}-${safeBase}.backup`);
    fs.writeFileSync(filePath, buffer);
    fs.writeFileSync(backupFilePath, buffer);

    const initialFolder = classifyDocumentByRules({
      title: file.name,
      originalFileName: fileName,
      mimeType,
      category: this.inferCategoryFromName(file.name),
    });

    const doc = await this.documentModel.create({
      title: file.name,
      description: `Đồng bộ tự động từ Google Drive (${user.email})`,
      originalFileName: fileName,
      filePath,
      backupFilePath,
      backupHash: currentHash,
      fileHash: currentHash,
      mimeType,
      fileSize: buffer.length,
      category: initialFolder.category,
      department: initialFolder.department,
      folderPath: initialFolder.folderPath,
      autoOrganizedAt: new Date(),
      organizedReason: initialFolder.reason,
      status: DocumentStatus.ACTIVE,
      healthScore: 100,
      healthStatus: HealthStatus.HEALTHY,
      integrityStatus: IntegrityStatus.INTACT,
      lastIntegrityCheckAt: new Date(),
      lastHealthScanAt: new Date(),
      uploadedBy: user._id,
      ownerEmail: user.email,
      driveFileId: file.id,
      tags: Array.from(new Set(['google-drive', 'synced', ...initialFolder.tags])),
      metadata: {
        driveFileId: file.id,
        driveWebViewLink: file.webViewLink,
        driveModifiedTime: file.modifiedTime,
        driveMd5Checksum: file.md5Checksum,
        driveHeadRevisionId: file.headRevisionId,
        lastModifyingUser: file.lastModifyingUser?.emailAddress,
      },
    });

    await this.versionModel.create({
      documentId: doc._id,
      versionNumber: 1,
      originalFileName: fileName,
      filePath,
      fileHash: currentHash,
      fileSize: buffer.length,
      mimeType,
      changeReason: 'Đồng bộ khởi tạo từ Google Drive',
      uploadedBy: user._id,
    });

    this.n8nClient
      .triggerAutoOrganize({
        mode: 'single',
        documentId: String(doc._id),
        title: doc.title,
      })
      .catch(() => undefined);

    return { outcome: 'created' };
  }

  /**
   * Kiểm tra toàn vẹn 100% tài liệu Google Drive đang được theo dõi của 1 tài khoản
   * (kể cả tệp được chia sẻ ngoài danh sách top 25) + tùy chọn đồng bộ tệp mới.
   */
  async watchUserTrackedDrive(
    user: UserDocument,
    options?: { includeDiscovery?: boolean; dispatchAlert?: boolean },
  ) {
    const includeDiscovery = options?.includeDiscovery ?? true;
    const dispatchAlert = options?.dispatchAlert ?? true;
    const accessToken = await this.getValidAccessToken(user);

    const trackedDocs = await this.documentModel
      .find({
        status: { $ne: DocumentStatus.DELETED },
        driveFileId: { $exists: true, $nin: ['', null] },
        $or: [{ uploadedBy: user._id }, { ownerEmail: user.email.toLowerCase() }],
      })
      .exec();

    const checkedDriveIds = new Set<string>();
    let createdCount = 0;
    let verifiedCount = 0;
    let tamperedCount = 0;
    let missingCount = 0;
    const events: IntegrityTamperEvent[] = [];

    const BATCH_SIZE = 5;
    for (let i = 0; i < trackedDocs.length; i += BATCH_SIZE) {
      const batch = trackedDocs.slice(i, i + BATCH_SIZE);
      const batchRes = await Promise.all(
        batch.map(async (doc) => {
          const driveId = doc.driveFileId || String(doc.metadata?.driveFileId || '');
          if (!driveId) return { outcome: 'skipped' as const };
          checkedDriveIds.add(driveId);
          try {
            const { status, meta } = await this.fetchDriveFileMeta(accessToken, driveId);
            if (status === 404) {
              return await this.evaluateExistingDriveDoc({
                accessToken,
                user,
                existing: doc,
                meta: {
                  id: driveId,
                  name: doc.title,
                  mimeType: doc.mimeType,
                  trashed: true,
                },
                dispatchAlert,
              });
            }
            if (status !== 200 || !meta) {
              return { outcome: 'skipped' as const };
            }
            return await this.evaluateExistingDriveDoc({
              accessToken,
              user,
              existing: doc,
              meta,
              dispatchAlert,
            });
          } catch (err: any) {
            this.logger.warn(`Bỏ qua kiểm tra Drive "${doc.title}": ${err?.message}`);
            return { outcome: 'skipped' as const };
          }
        }),
      );

      for (const item of batchRes) {
        if (item.outcome === 'verified') verifiedCount += 1;
        else if (item.outcome === 'tampered') {
          tamperedCount += 1;
          if (item.event) events.push(item.event);
        } else if (item.outcome === 'missing') {
          missingCount += 1;
          if (item.event) events.push(item.event);
        }
      }
    }

    let discoveredFilesCount = 0;
    if (includeDiscovery) {
      try {
        const recentFiles = await this.listDriveFiles({ userId: user._id.toString() });
        const untrackedFiles = recentFiles.filter((f) => !checkedDriveIds.has(f.id));
        discoveredFilesCount = untrackedFiles.length;

        for (let i = 0; i < untrackedFiles.length; i += BATCH_SIZE) {
          const batch = untrackedFiles.slice(i, i + BATCH_SIZE);
          const batchRes = await Promise.all(
            batch.map(async (file) => {
              try {
                return await this.syncSingleDriveFile(accessToken, user, file, dispatchAlert);
              } catch (err: any) {
                this.logger.warn(`Bỏ qua tệp Drive mới "${file.name}": ${err?.message}`);
                return { outcome: 'skipped' as const };
              }
            }),
          );
          for (const item of batchRes) {
            if (item.outcome === 'created') createdCount += 1;
            else if (item.outcome === 'verified') verifiedCount += 1;
            else if (item.outcome === 'tampered') {
              tamperedCount += 1;
              if (item.event) events.push(item.event);
            } else if (item.outcome === 'missing') {
              missingCount += 1;
              if (item.event) events.push(item.event);
            }
          }
        }
      } catch (err: any) {
        this.logger.warn(`Không đọc được danh sách tệp Drive mới của ${user.email}: ${err?.message}`);
      }
    }

    user.driveSyncedAt = new Date();
    await user.save();

    return {
      email: user.email,
      scannedFiles: trackedDocs.length + discoveredFilesCount,
      trackedCheckedCount: trackedDocs.length,
      createdCount,
      verifiedCount,
      tamperedCount,
      missingCount,
      events,
      syncedAt: user.driveSyncedAt.toISOString(),
    };
  }

  /**
   * Quét toàn vẹn Google Drive tự động cho TOÀN BỘ tài khoản đã kết nối OAuth.
   * Mỗi tài khoản được cô lập tuyệt đối: chỉ quét tệp của tài khoản đó và báo về đúng email chủ sở hữu.
   */
  async watchAllConnectedUsersDrive(options?: {
    includeDiscovery?: boolean;
    dispatchAlert?: boolean;
  }) {
    const connectedUsers = await this.userModel
      .find({
        isActive: { $ne: false },
        $or: [
          { googleRefreshToken: { $exists: true, $nin: ['', null] } },
          { googleAccessToken: { $exists: true, $nin: ['', null] } },
        ],
      })
      .exec();

    let filesChecked = 0;
    let createdCount = 0;
    let verifiedCount = 0;
    let tamperedCount = 0;
    let missingCount = 0;
    const events: IntegrityTamperEvent[] = [];
    const perUser: Array<{
      email: string;
      scannedFiles: number;
      tamperedCount: number;
      missingCount: number;
      error?: string;
    }> = [];

    for (const user of connectedUsers) {
      try {
        const res = await this.watchUserTrackedDrive(user, options);
        filesChecked += res.scannedFiles;
        createdCount += res.createdCount;
        verifiedCount += res.verifiedCount;
        tamperedCount += res.tamperedCount;
        missingCount += res.missingCount;
        events.push(...res.events);
        perUser.push({
          email: user.email,
          scannedFiles: res.scannedFiles,
          tamperedCount: res.tamperedCount,
          missingCount: res.missingCount,
        });
      } catch (err: any) {
        this.logger.warn(`Bỏ qua quét Drive cho ${user.email}: ${err?.message}`);
        perUser.push({
          email: user.email,
          scannedFiles: 0,
          tamperedCount: 0,
          missingCount: 0,
          error: err?.message || 'Lỗi kết nối Google Drive',
        });
      }
    }

    return {
      usersScanned: connectedUsers.length,
      filesChecked,
      createdCount,
      verifiedCount,
      tamperedCount,
      missingCount,
      events,
      perUser,
      checkedAt: new Date().toISOString(),
    };
  }

  async syncUserDrive(identifier?: { userId?: string; email?: string }) {
    const user = await this.resolveGoogleUser(identifier);
    if (!user) {
      throw new BadRequestException(
        'Chưa có tài khoản Gmail nào kết nối Google Drive. Vui lòng đăng nhập bằng Google trước.',
      );
    }

    const res = await this.watchUserTrackedDrive(user, {
      includeDiscovery: true,
      dispatchAlert: true,
    });

    await this.auditService?.logAction({
      action: AuditAction.WORKFLOW_HEALTH_SCAN,
      entityType: AuditEntityType.WORKFLOW,
      entityName: 'Google Drive Sync',
      actorId: user._id,
      actorName: user.fullName,
      actorEmail: user.email,
      severity: res.tamperedCount > 0 || res.missingCount > 0 ? 'critical' : 'info',
      description: `Đồng bộ Google Drive (${user.email}): kiểm tra ${res.scannedFiles} tệp, thêm mới ${res.createdCount}, nguyên vẹn ${res.verifiedCount}, cảnh báo sai lệch ${res.tamperedCount + res.missingCount}`,
    });

    return {
      email: res.email,
      scannedFiles: res.scannedFiles,
      createdCount: res.createdCount,
      verifiedCount: res.verifiedCount,
      tamperedCount: res.tamperedCount + res.missingCount,
      syncedAt: res.syncedAt,
    };
  }

  private async ensureDriveFolder(
    accessToken: string,
    name: string,
    parentId?: string,
  ): Promise<string> {
    const safeName = name.replace(/'/g, "\\'");
    const qParts = [
      `name = '${safeName}'`,
      "mimeType = 'application/vnd.google-apps.folder'",
      'trashed = false',
      ...(parentId ? [`'${parentId}' in parents`] : []),
    ];

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)`,
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (searchRes.ok) {
      const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
      if (found.files?.[0]?.id) {
        return found.files[0].id;
      }
    }

    const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    });

    if (!createRes.ok) {
      throw new Error('Không tạo được thư mục trên Google Drive');
    }

    const created = (await createRes.json()) as { id: string };
    return created.id;
  }

  async uploadFileToDrive(params: {
    email?: string;
    userId?: string;
    fileName: string;
    contentBuffer: Buffer;
    mimeType: string;
    categoryFolder?: string;
  }): Promise<{ id: string; webViewLink?: string } | null> {
    const user = await this.resolveGoogleUser({ email: params.email, userId: params.userId });
    if (!user) return null;

    const accessToken = await this.getValidAccessToken(user);
    const rootFolderId = await this.ensureDriveFolder(accessToken, 'DocuGuard');
    const targetFolderId = params.categoryFolder
      ? await this.ensureDriveFolder(accessToken, params.categoryFolder, rootFolderId)
      : rootFolderId;

    const boundary = `docuguard_${Date.now()}`;
    const metadataPart = JSON.stringify({
      name: params.fileName,
      parents: [targetFolderId],
    });

    const preamble = Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadataPart}\r\n--${boundary}\r\nContent-Type: ${params.mimeType}\r\n\r\n`,
      'utf-8',
    );
    const epilogue = Buffer.from(`\r\n--${boundary}--`, 'utf-8');
    const body = Buffer.concat([preamble, params.contentBuffer, epilogue]);

    const res = await fetch(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': `multipart/related; boundary=${boundary}`,
        },
        body,
      },
    );

    if (!res.ok) {
      this.logger.warn(`Upload lên Google Drive thất bại (${res.status})`);
      return null;
    }

    return (await res.json()) as { id: string; webViewLink?: string };
  }

  async sendGmail(params: {
    toEmail?: string;
    subject: string;
    htmlBody: string;
    user?: UserDocument;
  }): Promise<{ sent: boolean; messageId?: string; reason?: string }> {
    const user = params.user ?? (await this.resolveGoogleUser({ email: params.toEmail }));
    if (!user) {
      return {
        sent: false,
        reason: 'Chưa có tài khoản Gmail kết nối OAuth trong hệ thống',
      };
    }

    const recipient = params.toEmail || user.email;
    const accessToken = await this.getValidAccessToken(user);
    const encodedSubject = `=?UTF-8?B?${Buffer.from(params.subject, 'utf-8').toString('base64')}?=`;

    const rawMessage = [
      `To: ${recipient}`,
      `From: ${user.email}`,
      `Subject: ${encodedSubject}`,
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=UTF-8',
      '',
      params.htmlBody,
    ].join('\r\n');

    const encodedRaw = Buffer.from(rawMessage, 'utf-8').toString('base64url');

    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ raw: encodedRaw }),
    });

    if (!res.ok) {
      const errText = await res.text();
      this.logger.warn(`Gmail API lỗi (${res.status}): ${errText}`);
      return { sent: false, reason: `Gmail API lỗi ${res.status}` };
    }

    const data = (await res.json()) as { id: string };
    return { sent: true, messageId: data.id };
  }

  async sendRecoveryApprovalEmail(params: {
    toEmail?: string;
    recoveryCode: string;
    documentTitle: string;
    reason: string;
    approvalToken: string;
    backendPublicUrl?: string;
  }) {
    const base = (params.backendPublicUrl || `http://localhost:${appConfig.port}`).replace(/\/+$/, '');
    const approveUrl = `${base}/api/recovery/email-action?token=${encodeURIComponent(params.approvalToken)}&action=approve`;
    const rejectUrl = `${base}/api/recovery/email-action?token=${encodeURIComponent(params.approvalToken)}&action=reject`;

    return this.sendGmail({
      toEmail: params.toEmail,
      subject: `[DocuGuard] Cần phê duyệt khôi phục tài liệu mật: ${params.documentTitle} (${params.recoveryCode})`,
      htmlBody: `
        <div style="font-family:Arial,sans-serif;max-width:640px;margin:auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="color:#0f172a;margin-top:0;">Yêu cầu Phê duyệt Khôi phục Tài liệu Mật</h2>
          <p>Mã yêu cầu: <b>${params.recoveryCode}</b></p>
          <p>Tài liệu: <b>${params.documentTitle}</b></p>
          <p>Lý do: ${params.reason}</p>
          <div style="margin:24px 0;">
            <a href="${approveUrl}" style="display:inline-block;padding:12px 20px;background:#059669;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;margin-right:12px;">
              ✅ Phê duyệt &amp; Khôi phục ngay
            </a>
            <a href="${rejectUrl}" style="display:inline-block;padding:12px 20px;background:#e11d48;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
              ❌ Từ chối
            </a>
          </div>
          <p style="font-size:12px;color:#64748b;">Hoặc truy cập bảng điều khiển Safe Recovery tại: <a href="${appConfig.frontendOrigin}/recovery">${appConfig.frontendOrigin}/recovery</a></p>
        </div>
      `,
    });
  }

  /**
   * Tải nội dung file trên Google Drive theo fileId (dùng cho phân tích nội dung PDF).
   */
  async downloadDriveFileById(
    driveFileId: string,
    identifier?: { userId?: string; email?: string },
  ): Promise<Buffer | null> {
    if (!driveFileId) {
      return null;
    }
    try {
      const user = await this.resolveGoogleUser(identifier);
      if (!user) {
        return null;
      }
      const accessToken = await this.getValidAccessToken(user);
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10_000),
        },
      );
      if (!res.ok) {
        return null;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  /**
   * Tải nội dung + metadata mới nhất từ Google Drive (dùng khi Chấp nhận & Niêm phong v+1).
   */
  async pullLatestDriveFile(
    driveFileId: string,
    identifier?: { userId?: string; email?: string },
  ): Promise<{
    buffer: Buffer;
    modifiedTime?: string;
    md5Checksum?: string;
    headRevisionId?: string;
    webViewLink?: string;
  } | null> {
    if (!driveFileId) return null;
    try {
      const user = await this.resolveGoogleUser(identifier);
      if (!user) return null;
      const accessToken = await this.getValidAccessToken(user);
      const { status, meta } = await this.fetchDriveFileMeta(accessToken, driveFileId);
      if (status !== 200 || !meta || meta.trashed) return null;
      const { buffer } = await this.downloadDriveFile(accessToken, meta);
      return {
        buffer,
        modifiedTime: meta.modifiedTime,
        md5Checksum: meta.md5Checksum,
        headRevisionId: meta.headRevisionId,
        webViewLink: meta.webViewLink,
      };
    } catch {
      return null;
    }
  }

  /**
   * Ghi đè bản sao lưu gốc sạch trở lại Google Drive khi chủ sở hữu bấm Khôi phục 1-Click.
   */
  async restoreFileContentToDrive(
    driveFileId: string,
    contentBuffer: Buffer,
    mimeType: string,
    identifier?: { userId?: string; email?: string },
  ): Promise<{
    updated: boolean;
    modifiedTime?: string;
    md5Checksum?: string;
    headRevisionId?: string;
    reason?: string;
  }> {
    if (!driveFileId) {
      return { updated: false, reason: 'Không có driveFileId' };
    }
    if (mimeType?.startsWith('application/vnd.google-apps.')) {
      return { updated: false, reason: 'Tệp Google Docs gốc không hỗ trợ ghi đè nhị phân trực tiếp' };
    }
    try {
      const user = await this.resolveGoogleUser(identifier);
      if (!user) {
        return { updated: false, reason: 'Chưa có tài khoản Google OAuth kết nối' };
      }
      const accessToken = await this.getValidAccessToken(user);
      const res = await fetch(
        `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(driveFileId)}?uploadType=media&fields=id,modifiedTime,md5Checksum,headRevisionId&supportsAllDrives=true`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': mimeType || 'application/octet-stream',
          },
          body: new Uint8Array(contentBuffer),
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!res.ok) {
        return { updated: false, reason: `Google Drive API trả về ${res.status}` };
      }
      const data = (await res.json()) as {
        modifiedTime?: string;
        md5Checksum?: string;
        headRevisionId?: string;
      };
      return {
        updated: true,
        modifiedTime: data.modifiedTime,
        md5Checksum: data.md5Checksum,
        headRevisionId: data.headRevisionId,
      };
    } catch (err: any) {
      return { updated: false, reason: err?.message || 'Lỗi khôi phục tệp lên Google Drive' };
    }
  }

  /**
   * Đổi tên file trên Google Drive (an toàn, không ném lỗi nếu file nằm ngoài phạm vi drive.file).
   */
  async renameDriveFile(
    driveFileId: string,
    newName: string,
    identifier?: { userId?: string; email?: string },
  ): Promise<{ updated: boolean; reason?: string }> {
    if (!driveFileId || !newName) {
      return { updated: false, reason: 'Thiếu driveFileId hoặc tên mới' };
    }
    try {
      const user = await this.resolveGoogleUser(identifier);
      if (!user) {
        return { updated: false, reason: 'Chưa có tài khoản Google OAuth kết nối' };
      }
      const accessToken = await this.getValidAccessToken(user);
      const res = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`,
        {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ name: newName }),
          signal: AbortSignal.timeout(8_000),
        },
      );
      if (!res.ok) {
        return { updated: false, reason: `Google Drive API trả về ${res.status}` };
      }
      return { updated: true };
    } catch (err: any) {
      return { updated: false, reason: err?.message || 'Lỗi đổi tên trên Drive' };
    }
  }

  // ──────────────────────────────────────────────────────────────
  // GOOGLE DRIVE INBOX AUTO-INGESTION & SAFE MOVE (WF-06)
  // HARD SAFETY LOCK: Chỉ đọc tệp trong "DocuGuard INBOX" & chỉ di chuyển tệp có metadata.ingestedFromDriveInbox === true
  // ──────────────────────────────────────────────────────────────

  private readonly DRIVE_INBOX_FOLDER_NAME = 'DocuGuard INBOX';

  async ensureDriveInboxFolder(
    accessToken: string,
  ): Promise<{ id: string; webViewLink: string }> {
    const safeName = this.DRIVE_INBOX_FOLDER_NAME.replace(/'/g, "\\'");
    const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${safeName}' and trashed = false`;

    const searchRes = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (searchRes.ok) {
      const found = (await searchRes.json()) as {
        files?: Array<{ id: string; name?: string; webViewLink?: string }>;
      };
      if (found.files?.[0]?.id) {
        const id = found.files[0].id;
        return {
          id,
          webViewLink:
            found.files[0].webViewLink || `https://drive.google.com/drive/folders/${id}`,
        };
      }
    }

    const createRes = await fetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: this.DRIVE_INBOX_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
        signal: AbortSignal.timeout(10_000),
      },
    );

    if (!createRes.ok) {
      throw new BadRequestException('Không tạo được thư mục DocuGuard INBOX trên Google Drive.');
    }

    const created = (await createRes.json()) as { id: string; webViewLink?: string };
    return {
      id: created.id,
      webViewLink: created.webViewLink || `https://drive.google.com/drive/folders/${created.id}`,
    };
  }

  private async listDriveInboxFiles(
    accessToken: string,
    inboxFolderId: string,
    maxFiles = 50,
  ): Promise<DriveFileItem[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(maxFiles || 50)));
    const safeParentId = inboxFolderId.replace(/'/g, "\\'");
    // HARD SAFETY LOCK: Chỉ truy vấn tệp nằm trực tiếp trong DocuGuard INBOX
    const q = `'${safeParentId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`;
    const params = new URLSearchParams({
      pageSize: String(safeLimit),
      orderBy: 'createdTime asc',
      q,
      fields:
        'files(id,name,mimeType,size,modifiedTime,md5Checksum,headRevisionId,trashed,webViewLink,lastModifyingUser)',
    });

    const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      this.logger.warn(`Google Drive INBOX list lỗi (${res.status}): ${errText.slice(0, 200)}`);
      throw new BadRequestException('Không thể đọc danh sách tệp trong DocuGuard INBOX.');
    }

    const data = (await res.json()) as { files?: DriveFileItem[] };
    return data.files ?? [];
  }

  async getDriveInboxStatus(identifier?: { userId?: string; email?: string }) {
    const user = await this.resolveGoogleUser(identifier);
    if (!user) {
      return {
        connected: false,
        inboxFolderId: null,
        inboxFolderName: this.DRIVE_INBOX_FOLDER_NAME,
        inboxWebViewLink: null,
        pendingCount: 0,
        ingestedCount: 0,
      };
    }

    const accessToken = await this.getValidAccessToken(user);
    const inbox = await this.ensureDriveInboxFolder(accessToken);
    const inboxFiles = await this.listDriveInboxFiles(accessToken, inbox.id, 100);

    const eligibleFiles = inboxFiles.filter((f) => !this.shouldSkipDriveFile(f));
    const eligibleIds = eligibleFiles.map((f) => f.id);

    let existingIds = new Set<string>();
    if (eligibleIds.length > 0) {
      const existingDocs = await this.documentModel
        .find({
          status: { $ne: DocumentStatus.DELETED },
          driveFileId: { $in: eligibleIds },
        })
        .select('driveFileId')
        .lean()
        .exec();
      existingIds = new Set(
        existingDocs.map((d) => String(d.driveFileId || '')).filter(Boolean),
      );
    }

    const pendingCount = eligibleIds.filter((fid) => !existingIds.has(fid)).length;

    const ingestedCount = await this.documentModel.countDocuments({
      status: { $ne: DocumentStatus.DELETED },
      'metadata.ingestedFromDriveInbox': true,
      $or: [{ uploadedBy: user._id }, { ownerEmail: user.email.toLowerCase() }],
    });

    return {
      connected: true,
      email: user.email,
      inboxFolderId: inbox.id,
      inboxFolderName: this.DRIVE_INBOX_FOLDER_NAME,
      inboxWebViewLink: inbox.webViewLink,
      pendingCount,
      ingestedCount,
    };
  }

  async ingestDriveInboxForUser(
    user: UserDocument,
    options?: { maxFiles?: number },
  ) {
    const maxFiles = Math.max(1, Math.min(50, Math.floor(options?.maxFiles ?? 20)));
    const accessToken = await this.getValidAccessToken(user);
    const inbox = await this.ensureDriveInboxFolder(accessToken);

    // HARD SAFETY RULE: Chỉ liệt kê tệp trong thư mục DocuGuard INBOX
    const inboxFiles = await this.listDriveInboxFiles(accessToken, inbox.id, maxFiles);

    let skippedCount = 0;
    const items: Array<{
      documentId: string;
      title: string;
      originalFileName: string;
      mimeType: string;
      fileSize: number;
      driveFileId: string;
      ownerEmail: string;
      ocrUsed: boolean;
      ocrCharCount: number;
    }> = [];

    for (const file of inboxFiles) {
      if (this.shouldSkipDriveFile(file)) {
        skippedCount += 1;
        continue;
      }

      const alreadyExists = await this.documentModel
        .findOne({
          driveFileId: file.id,
          status: { $ne: DocumentStatus.DELETED },
        })
        .select('_id')
        .lean()
        .exec();

      if (alreadyExists) {
        skippedCount += 1;
        continue;
      }

      try {
        const { buffer, mimeType, fileName } = await this.downloadDriveFile(accessToken, file);
        if (buffer.length > 15 * 1024 * 1024) {
          skippedCount += 1;
          continue;
        }

        const currentHash = crypto.createHash('sha256').update(buffer).digest('hex');
        const safeBase = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
        const stamp = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        const filePath = path.resolve(this.storageDir, `${stamp}-${safeBase}`);
        const backupFilePath = path.resolve(this.backupDir, `${stamp}-${safeBase}.backup`);

        fs.writeFileSync(filePath, buffer);
        fs.writeFileSync(backupFilePath, buffer);

        let ocrText = '';
        let ocrEngine: string | undefined;
        let ocrUsed = false;

        const lowerMime = (mimeType || '').toLowerCase();
        if (lowerMime.startsWith('image/') && this.ocrService) {
          const ocrRes = await this.ocrService.extractTextForFile(filePath, mimeType);
          if (ocrRes.text) {
            ocrText = ocrRes.text.slice(0, 12000);
            ocrEngine = ocrRes.engine;
            ocrUsed = true;
          }
        } else if (lowerMime === 'application/pdf' || lowerMime.includes('pdf')) {
          const nativeText = extractTextFromPdfBuffer(buffer).trim();
          if (nativeText.length >= 40) {
            ocrText = nativeText.slice(0, 12000);
            ocrEngine = 'pdf-native';
            ocrUsed = false;
          } else if (this.ocrService) {
            const ocrRes = await this.ocrService.extractTextForFile(filePath, mimeType);
            if (ocrRes.text) {
              ocrText = ocrRes.text.slice(0, 12000);
              ocrEngine = ocrRes.engine;
              ocrUsed = true;
            }
          }
        }

        const doc = await this.documentModel.create({
          title: file.name,
          description: `Thu nhận tự động từ Google Drive INBOX (${user.email})`,
          originalFileName: fileName,
          filePath,
          backupFilePath,
          backupHash: currentHash,
          fileHash: currentHash,
          mimeType,
          fileSize: buffer.length,
          category: this.inferCategoryFromName(file.name),
          department: 'Google Drive INBOX',
          folderPath: 'Tài liệu chung',
          status: DocumentStatus.ACTIVE,
          healthScore: 100,
          healthStatus: HealthStatus.HEALTHY,
          integrityStatus: IntegrityStatus.INTACT,
          lastIntegrityCheckAt: new Date(),
          lastHealthScanAt: new Date(),
          uploadedBy: user._id,
          ownerEmail: user.email.toLowerCase(),
          visibility: DocumentVisibility.PRIVATE,
          sharedWith: [],
          driveFileId: file.id,
          tags: Array.from(
            new Set(['google-drive-inbox', ...(ocrUsed ? ['ocr'] : [])]),
          ),
          metadata: {
            driveFileId: file.id,
            driveWebViewLink: file.webViewLink,
            driveModifiedTime: file.modifiedTime,
            driveMd5Checksum: file.md5Checksum,
            driveHeadRevisionId: file.headRevisionId,
            ingestedFromDriveInbox: true,
            driveInboxParentId: inbox.id,
            ocrText: ocrText || undefined,
            ocrUsed: Boolean(ocrText),
            ocrEngine,
            ocrAt: ocrText ? new Date().toISOString() : undefined,
          },
        });

        await this.versionModel.create({
          documentId: doc._id,
          versionNumber: 1,
          originalFileName: fileName,
          filePath,
          fileHash: currentHash,
          fileSize: buffer.length,
          mimeType,
          changeReason: 'Thu nhận tự động từ thư mục Google Drive INBOX',
          uploadedBy: user._id,
        });

        await this.auditService?.logAction({
          action: AuditAction.DOCUMENT_UPLOAD,
          entityType: AuditEntityType.DOCUMENT,
          entityId: doc._id,
          entityName: doc.title,
          actorId: user._id,
          actorEmail: user.email,
          actorName: user.fullName || user.email,
          severity: 'info',
          description: `Thu nhận tự động "${doc.title}" từ Google Drive INBOX${ocrUsed ? ' (đã chạy OCR cục bộ)' : ''}`,
          metadata: {
            ingestedFromDriveInbox: true,
            driveFileId: file.id,
            ocrUsed,
            ocrCharCount: ocrText.length,
          },
        });

        items.push({
          documentId: doc._id.toString(),
          title: doc.title,
          originalFileName: doc.originalFileName,
          mimeType: doc.mimeType,
          fileSize: doc.fileSize,
          driveFileId: file.id,
          ownerEmail: user.email.toLowerCase(),
          ocrUsed: Boolean(ocrText),
          ocrCharCount: ocrText.length,
        });
      } catch (err: any) {
        this.logger.warn(
          `Bỏ qua tệp Drive INBOX "${file.name}" của ${user.email}: ${err?.message}`,
        );
        skippedCount += 1;
      }
    }

    return {
      email: user.email,
      inboxFolderId: inbox.id,
      inboxWebViewLink: inbox.webViewLink,
      ingestedCount: items.length,
      skippedCount,
      items,
    };
  }

  async ingestDriveInbox(
    identifier?: { userId?: string; email?: string },
    options?: { maxFiles?: number },
  ) {
    if (identifier?.userId || identifier?.email) {
      const user = await this.resolveGoogleUser(identifier);
      if (!user) {
        throw new BadRequestException(
          'Tài khoản chưa kết nối Google Drive. Vui lòng đăng nhập Google trước.',
        );
      }
      return this.ingestDriveInboxForUser(user, options);
    }

    const connectedUsers = await this.userModel
      .find({
        isActive: { $ne: false },
        $or: [
          { googleRefreshToken: { $exists: true, $nin: ['', null] } },
          { googleAccessToken: { $exists: true, $nin: ['', null] } },
        ],
      })
      .exec();

    let ingestedCount = 0;
    let skippedCount = 0;
    const allItems: Array<{
      documentId: string;
      title: string;
      originalFileName: string;
      mimeType: string;
      fileSize: number;
      driveFileId: string;
      ownerEmail: string;
      ocrUsed: boolean;
      ocrCharCount: number;
    }> = [];
    const perUser: Array<{
      email: string;
      inboxFolderId?: string;
      ingestedCount: number;
      skippedCount: number;
      error?: string;
    }> = [];

    for (const user of connectedUsers) {
      try {
        const res = await this.ingestDriveInboxForUser(user, options);
        ingestedCount += res.ingestedCount;
        skippedCount += res.skippedCount;
        allItems.push(...res.items);
        perUser.push({
          email: user.email,
          inboxFolderId: res.inboxFolderId,
          ingestedCount: res.ingestedCount,
          skippedCount: res.skippedCount,
        });
      } catch (err: any) {
        this.logger.warn(
          `Bỏ qua thu nhận Drive INBOX cho ${user.email}: ${err?.message}`,
        );
        perUser.push({
          email: user.email,
          ingestedCount: 0,
          skippedCount: 0,
          error: err?.message || 'Lỗi phiên Google OAuth',
        });
      }
    }

    return {
      usersProcessed: connectedUsers.length,
      ingestedCount,
      skippedCount,
      items: allItems,
      perUser,
      checkedAt: new Date().toISOString(),
    };
  }

  private mapFolderPathToDriveFolder(folderPath?: string, category?: string): string {
    const normalizedPath = (folderPath || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
    const normalizedCat = (category || '').toLowerCase();

    if (
      normalizedPath.includes('tai chinh') ||
      normalizedPath.includes('hoa don') ||
      normalizedCat === DocumentCategory.FINANCIAL
    ) {
      return 'Tai-Chinh-Hoa-Don';
    }
    if (
      normalizedPath.includes('hop dong') ||
      normalizedPath.includes('phap ly') ||
      normalizedCat === DocumentCategory.CONTRACT ||
      normalizedCat === DocumentCategory.LEGAL
    ) {
      return 'Hop-Dong-Phap-Ly';
    }
    if (
      normalizedPath.includes('nhan su') ||
      normalizedPath.includes('ho so') ||
      normalizedCat === DocumentCategory.HR
    ) {
      return 'Nhan-Su-Ho-So';
    }
    if (
      normalizedPath.includes('du an') ||
      normalizedPath.includes('ky thuat') ||
      normalizedPath.includes('kien thuc ai') ||
      normalizedCat === DocumentCategory.TECHNICAL
    ) {
      return 'Du-An-Ky-Thuat';
    }
    if (
      normalizedPath.includes('hoc tap') ||
      normalizedPath.includes('nghien cuu') ||
      normalizedCat === DocumentCategory.OPERATIONAL
    ) {
      return 'Hoc-Tap-Nghien-Cuu';
    }
    if (normalizedPath.includes('hinh anh') || normalizedPath.includes('media')) {
      return 'Hinh-Anh-Media';
    }
    return 'Tai-Lieu-Chung';
  }

  async moveDriveInboxFile(params: {
    documentId: string;
    folderPath?: string;
    category?: string;
    needsReview?: boolean;
    requesterId?: string;
    requesterEmail?: string;
    requesterRole?: string;
  }): Promise<{
    moved: boolean;
    documentId?: string;
    driveFileId?: string;
    targetFolderName?: string;
    driveWebViewLink?: string;
    reason?: string;
  }> {
    if (!params?.documentId || !Types.ObjectId.isValid(params.documentId)) {
      return {
        moved: false,
        reason: 'ID tài liệu không hợp lệ.',
      };
    }

    const doc = await this.documentModel
      .findOne({ _id: params.documentId, status: { $ne: DocumentStatus.DELETED } })
      .exec();

    // HARD SAFETY LOCK: Tuyệt đối không di chuyển tệp không được nhập từ DocuGuard INBOX
    if (!doc || !doc.driveFileId || doc.metadata?.ingestedFromDriveInbox !== true) {
      return {
        moved: false,
        reason: 'Chỉ di chuyển tệp được nhập từ DocuGuard INBOX để bảo vệ tệp cũ trên Drive.',
      };
    }

    // Bảo vệ quyền sở hữu khi người dùng thường gọi trực tiếp
    const isSystemOrAdmin =
      !params.requesterId ||
      params.requesterId === 'n8n-service' ||
      params.requesterRole === 'admin';
    if (!isSystemOrAdmin) {
      const sameOwnerId =
        doc.uploadedBy && doc.uploadedBy.toString() === params.requesterId;
      const sameOwnerEmail =
        doc.ownerEmail &&
        params.requesterEmail &&
        doc.ownerEmail.toLowerCase() === params.requesterEmail.toLowerCase();
      if (!sameOwnerId && !sameOwnerEmail) {
        return {
          moved: false,
          reason: 'Bạn không có quyền di chuyển tệp Google Drive của tài khoản khác.',
        };
      }
    }

    const user = await this.resolveGoogleUser({
      userId: doc.uploadedBy?.toString(),
      email: doc.ownerEmail,
    });
    if (!user) {
      return {
        moved: false,
        reason: 'Chủ sở hữu tài liệu chưa kết nối Google Drive OAuth.',
      };
    }

    try {
      const accessToken = await this.getValidAccessToken(user);
      const targetFolderName = params.needsReview
        ? 'Can-Duyet'
        : this.mapFolderPathToDriveFolder(
            params.folderPath || doc.folderPath,
            params.category || doc.category,
          );

      const rootFolderId = await this.ensureDriveFolder(accessToken, 'DocuGuard');
      const targetFolderId = await this.ensureDriveFolder(
        accessToken,
        targetFolderName,
        rootFolderId,
      );

      const metaRes = await fetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.driveFileId)}?fields=id,parents,webViewLink`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: AbortSignal.timeout(10_000),
        },
      );

      if (!metaRes.ok) {
        return {
          moved: false,
          reason: `Không đọc được thư mục cha hiện tại của tệp trên Drive (${metaRes.status}).`,
        };
      }

      const currentMeta = (await metaRes.json()) as {
        id: string;
        parents?: string[];
        webViewLink?: string;
      };
      const currentParents = Array.isArray(currentMeta.parents) ? currentMeta.parents : [];
      const removeParents = currentParents
        .filter((parentId) => parentId !== targetFolderId)
        .join(',');

      const queryParams = new URLSearchParams({
        fields: 'id,parents,webViewLink',
      });
      if (!currentParents.includes(targetFolderId)) {
        queryParams.set('addParents', targetFolderId);
      }
      if (removeParents) {
        queryParams.set('removeParents', removeParents);
      }

      let driveWebViewLink =
        currentMeta.webViewLink || String(doc.metadata?.driveWebViewLink || '');

      if (queryParams.has('addParents') || queryParams.has('removeParents')) {
        const patchRes = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.driveFileId)}?${queryParams.toString()}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({}),
            signal: AbortSignal.timeout(10_000),
          },
        );

        if (!patchRes.ok) {
          return {
            moved: false,
            reason: `Google Drive API từ chối di chuyển tệp (${patchRes.status}).`,
          };
        }

        const updatedMeta = (await patchRes.json()) as {
          id: string;
          parents?: string[];
          webViewLink?: string;
        };
        if (updatedMeta.webViewLink) {
          driveWebViewLink = updatedMeta.webViewLink;
        }
      }

      doc.metadata = {
        ...(doc.metadata || {}),
        driveMovedFolder: targetFolderName,
        driveInboxMovedAt: new Date().toISOString(),
        driveWebViewLink: driveWebViewLink || doc.metadata?.driveWebViewLink,
      };
      doc.markModified('metadata');
      await doc.save();

      return {
        moved: true,
        documentId: doc._id.toString(),
        driveFileId: doc.driveFileId,
        targetFolderName,
        driveWebViewLink: driveWebViewLink || undefined,
      };
    } catch (err: any) {
      return {
        moved: false,
        reason: err?.message || 'Lỗi khi di chuyển tệp từ DocuGuard INBOX trên Drive.',
      };
    }
  }
}

