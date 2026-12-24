import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger, Optional } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Model, Types, type Connection } from 'mongoose';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Document,
  DocumentDocument,
  DocumentCategory,
  DocumentStatus,
  DocumentVisibility,
  HealthStatus,
  IntegrityStatus,
  HealthDeduction,
  SharePermission,
} from '../../database/schemas/document.schema.js';
import { DocumentVersion, DocumentVersionDocument } from '../../database/schemas/document-version.schema.js';
import { Incident, IncidentDocument, IncidentSeverity, IncidentStatus, IncidentType } from '../../database/schemas/incident.schema.js';
import { Recovery, RecoveryDocument, RecoveryStatus } from '../../database/schemas/recovery.schema.js';
import { User, UserDocument } from '../../database/schemas/user.schema.js';
import { AuditAction, AuditEntityType } from '../../database/schemas/audit-log.schema.js';
import { appConfig } from '../../config/app.config.js';
import { N8nClient } from '../../integrations/n8n/n8n.client.js';
import { AuditService } from '../audit/audit.service.js';
import { GoogleWorkspaceService } from '../google/google-workspace.service.js';
import { CreateDocumentDto, UpdateDocumentHealthDto } from './dto/create-document.dto.js';
import { OcrService } from './ocr.service.js';
import { extractTextFromPdfBuffer } from './pdf-intelligence.service.js';
import {
  classifyDocumentByRules,
  classifyDocumentSmart,
} from './document-organizer.util.js';
import {
  buildVisibleDocumentsFilter,
  canUserAccessDocument,
  canUserEditDocument,
  canUserManageDocument,
  getDocumentAccessLevel,
  isDocumentOwner,
  type DocumentScope,
  type DocumentViewer,
} from './document-visibility.util.js';

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);
  private readonly storageDir: string;
  private readonly backupDir: string;

  constructor(
    @InjectModel(Document.name) private readonly documentModel: Model<DocumentDocument>,
    @InjectModel(DocumentVersion.name) private readonly versionModel: Model<DocumentVersionDocument>,
    @InjectModel(Incident.name) private readonly incidentModel: Model<IncidentDocument>,
    @InjectModel(Recovery.name) private readonly recoveryModel: Model<RecoveryDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    private readonly n8nClient: N8nClient,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly googleWorkspace?: GoogleWorkspaceService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly ocrService?: OcrService,
  ) {
    this.storageDir = path.resolve(process.cwd(), appConfig.documentStoragePath);
    this.backupDir = path.resolve(this.storageDir, '..', 'backups');

    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }
  }

  calculateHealthScore(params: {
    description?: string;
    expiresAt?: Date | null;
    fileSize: number;
    integrityStatus?: IntegrityStatus;
  }): { score: number; status: HealthStatus; deductions: HealthDeduction[] } {
    let score = 100;
    const deductions: HealthDeduction[] = [];
    const now = new Date();

    // Rule 1: Thiếu mô tả tài liệu (-10 điểm)
    if (!params.description || params.description.trim() === '') {
      score -= 10;
      deductions.push({
        rule: 'MISSING_DESCRIPTION',
        reason: 'Tài liệu không có thông tin mô tả chi tiết',
        pointsDeducted: 10,
        detectedAt: now,
      });
    }

    // Rule 2 & 3: Kiểm tra hạn tài liệu
    if (params.expiresAt) {
      const expiresAt = new Date(params.expiresAt);
      const diffMs = expiresAt.getTime() - now.getTime();
      const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

      if (diffMs < 0) {
        // Hết hạn (-35 điểm)
        score -= 35;
        deductions.push({
          rule: 'EXPIRED',
          reason: `Tài liệu đã hết hạn vào ngày ${expiresAt.toLocaleDateString('vi-VN')}`,
          pointsDeducted: 35,
          detectedAt: now,
        });
      } else if (diffDays <= 30) {
        // Sắp hết hạn trong vòng 30 ngày (-15 điểm)
        score -= 15;
        deductions.push({
          rule: 'EXPIRING_SOON',
          reason: `Tài liệu sắp hết hạn trong vòng ${diffDays} ngày tới`,
          pointsDeducted: 15,
          detectedAt: now,
        });
      }
    }

    // Rule 4: Tệp rỗng 0 bytes (-50 điểm)
    if (params.fileSize === 0) {
      score -= 50;
      deductions.push({
        rule: 'EMPTY_FILE',
        reason: 'Tệp tải lên rỗng (0 bytes)',
        pointsDeducted: 50,
        detectedAt: now,
      });
    }

    // Rule 5: Toàn vẹn dữ liệu
    if (params.integrityStatus === IntegrityStatus.TAMPERED) {
      score -= 50;
      deductions.push({
        rule: 'INTEGRITY_TAMPERED',
        reason: 'Phát hiện sai lệch mã băm SHA-256 so với bản gốc',
        pointsDeducted: 50,
        detectedAt: now,
      });
    } else if (params.integrityStatus === IntegrityStatus.MISSING) {
      score -= 60;
      deductions.push({
        rule: 'FILE_MISSING',
        reason: 'Tệp vật lý không tồn tại trên hệ thống lưu trữ',
        pointsDeducted: 60,
        detectedAt: now,
      });
    }

    score = Math.max(0, Math.min(100, score));

    let status = HealthStatus.HEALTHY;
    if (score < 50) {
      status = HealthStatus.CRITICAL;
    } else if (score < 80) {
      status = HealthStatus.WARNING;
    }

    return { score, status, deductions };
  }

  async create(
    file: Express.Multer.File,
    dto: CreateDocumentDto,
    userId?: string,
    ownerEmail?: string,
  ) {
    if (!file) {
      throw new BadRequestException('Vui lòng chọn một tệp để tải lên');
    }

    const sha256 = crypto.createHash('sha256').update(file.buffer).digest('hex');
    const timestamp = Date.now();
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageFileName = `${timestamp}_${safeName}`;
    const filePath = path.join(this.storageDir, storageFileName);

    const backupFileName = `${timestamp}_${safeName}.backup`;
    const backupFilePath = path.join(this.backupDir, backupFileName);

    // Lưu tệp chính
    fs.writeFileSync(filePath, file.buffer);
    // Tạo bản sao lưu an toàn (Safe Recovery)
    fs.writeFileSync(backupFilePath, file.buffer);

    const expiresDate = dto.expiresAt ? new Date(dto.expiresAt) : undefined;
    const issueDate = dto.issueDate ? new Date(dto.issueDate) : new Date();

    const health = this.calculateHealthScore({
      description: dto.description,
      expiresAt: expiresDate,
      fileSize: file.size,
      integrityStatus: IntegrityStatus.INTACT,
    });

    const parsedAppendices = typeof dto.requiredAppendices === 'string'
      ? dto.requiredAppendices.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(dto.requiredAppendices)
      ? dto.requiredAppendices
      : [];

    const parsedTags = typeof dto.tags === 'string'
      ? dto.tags.split(',').map((s) => s.trim()).filter(Boolean)
      : Array.isArray(dto.tags)
      ? dto.tags
      : [];

    const isConfidential = dto.isConfidential === 'true' || dto.isConfidential === true;
    const initialClassification = classifyDocumentByRules({
      title: dto.title,
      originalFileName: file.originalname,
      description: dto.description,
      mimeType: file.mimetype,
      category: dto.category,
    });

    const doc = await this.documentModel.create({
      title: dto.title,
      description: dto.description || '',
      originalFileName: file.originalname,
      filePath,
      backupFilePath,
      backupHash: sha256,
      fileHash: sha256,
      mimeType: file.mimetype,
      fileSize: file.size,
      category: dto.category || initialClassification.category,
      department: dto.department || initialClassification.department,
      folderPath: initialClassification.folderPath,
      autoOrganizedAt: new Date(),
      organizedReason: initialClassification.reason,
      issueDate,
      expiresAt: expiresDate,
      status: DocumentStatus.ACTIVE,
      isConfidential,
      healthScore: health.score,
      healthStatus: health.status,
      integrityStatus: IntegrityStatus.INTACT,
      healthDeductions: health.deductions,
      isMissing: false,
      isDuplicate: false,
      duplicateCount: 0,
      requiredAppendices: parsedAppendices,
      attachedAppendices: [],
      missingAppendices: parsedAppendices,
      hasMissingAppendix: parsedAppendices.length > 0,
      currentVersion: 1,
      uploadedBy: userId ? new Types.ObjectId(userId) : undefined,
      ownerEmail: ownerEmail?.trim().toLowerCase() || undefined,
      visibility: DocumentVisibility.PRIVATE,
      sharedWith: [],
      tags: Array.from(new Set([...parsedTags, ...initialClassification.tags])),
      lastHealthScanAt: new Date(),
      lastIntegrityCheckAt: new Date(),
    });

    // Tạo phiên bản 1 (DocumentVersion)
    await this.versionModel.create({
      documentId: doc._id,
      versionNumber: 1,
      originalFileName: file.originalname,
      filePath,
      fileHash: sha256,
      fileSize: file.size,
      mimeType: file.mimetype,
      changeReason: 'Tải lên phiên bản khởi tạo ban đầu',
      uploadedBy: userId ? new Types.ObjectId(userId) : undefined,
    });

    // Bắn webhook sang n8n (chạy nền, không chặn request): tự động sắp xếp & quét an toàn
    this.n8nClient
      .triggerAutoOrganize({
        mode: 'single',
        documentId: String(doc._id),
        title: doc.title,
      })
      .catch((err) => {
        this.logger.debug(`Không thể trigger n8n auto-organize: ${err?.message}`);
      });

    this.n8nClient.triggerHealthScan({ documentId: String(doc._id), title: doc.title }).catch((err) => {
      this.logger.warn(`Không thể trigger n8n health scan: ${err.message}`);
    });

    this.triggerRagIndexSafe(doc);

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPLOAD,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: userId,
      actorEmail: ownerEmail,
      actorName: ownerEmail || 'Người dùng DocuGuard',
      severity: 'info',
      description: `Tải lên tài liệu mới "${doc.title}" (${doc.department})`,
    });

    return {
      ...doc.toObject(),
      accessLevel: 'owner' as const,
      isOwner: true,
    };
  }

  private isRagIndexableDocument(mimeType?: string, fileSize?: number): boolean {
    if (typeof fileSize !== 'number' || fileSize <= 0 || fileSize > 5 * 1024 * 1024) {
      return false;
    }
    const mime = (mimeType || '').split(';', 1)[0].trim().toLowerCase();
    return (
      mime === 'application/pdf' ||
      mime === 'text/plain' ||
      mime === 'text/csv' ||
      mime === 'text/markdown' ||
      mime === 'text/x-markdown'
    );
  }

  private triggerRagIndexSafe(doc: DocumentDocument) {
    if (doc.isConfidential || !this.isRagIndexableDocument(doc.mimeType, doc.fileSize)) {
      return;
    }
    if (typeof this.n8nClient?.triggerRagIndex !== 'function') {
      return;
    }
    void this.n8nClient
      .triggerRagIndex({
        documentId: String(doc._id),
        title: doc.title,
        originalFileName: doc.originalFileName,
        mimeType: doc.mimeType,
        fileHash: doc.fileHash,
        versionNumber: doc.currentVersion ?? 1,
        uploadedBy: doc.uploadedBy ? String(doc.uploadedBy) : undefined,
        uploadedByEmail: doc.ownerEmail,
      })
      .catch((err) => {
        this.logger.debug(`Không thể trigger n8n RAG index: ${err?.message}`);
      });
  }

  private async isAutoRecoverOnTamperEnabled(): Promise<boolean> {
    try {
      const settings = await this.connection
        ?.collection('system_settings')
        .findOne({ _id: 'global_settings' as any });
      return Boolean((settings as any)?.autoRecoverOnTamper === true);
    } catch {
      return false;
    }
  }

  private enrichDocumentForViewer(
    doc: DocumentDocument,
    viewer?: DocumentViewer,
    allowAdminAudit = false,
  ) {
    const plain = doc.toObject();
    return {
      ...plain,
      visibility: plain.visibility || DocumentVisibility.PRIVATE,
      sharedWith: Array.isArray(plain.sharedWith) ? plain.sharedWith : [],
      accessLevel: getDocumentAccessLevel(doc, viewer, { allowAdminAudit }),
      isOwner: isDocumentOwner(doc, viewer),
    };
  }

  private resolveScope(rawScope?: string, viewer?: DocumentViewer): DocumentScope {
    if (rawScope === 'mine') return 'mine';
    if (rawScope === 'shared') return 'shared';
    if ((rawScope === 'all' || rawScope === 'org_all') && viewer?.role === 'admin') {
      return 'org_all';
    }
    return 'accessible';
  }

  async findAll(
    query?: { category?: string; status?: string; search?: string; scope?: string },
    viewer?: DocumentViewer,
  ) {
    const filter: Record<string, unknown> = {};

    if (query?.category) {
      filter.category = query.category;
    }
    if (query?.status) {
      filter.status = query.status;
    } else {
      filter.status = { $ne: DocumentStatus.DELETED };
    }
    if (query?.search) {
      filter.title = { $regex: query.search, $options: 'i' };
    }

    const scope = this.resolveScope(query?.scope, viewer);
    const visibilityFilter = buildVisibleDocumentsFilter(viewer, scope);
    const mergedFilter =
      Object.keys(visibilityFilter).length > 0
        ? { $and: [filter, visibilityFilter] }
        : filter;

    const docs = await this.documentModel.find(mergedFilter).sort({ createdAt: -1 }).exec();
    const allowAdminAudit = scope === 'org_all';
    return docs.map((doc) => this.enrichDocumentForViewer(doc, viewer, allowAdminAudit));
  }

  async findOne(
    id: string,
    viewer?: DocumentViewer,
    options?: { allowAdminAudit?: boolean },
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID tài liệu không hợp lệ');
    }
    const doc = await this.documentModel.findById(id).exec();
    if (!doc || doc.status === DocumentStatus.DELETED) {
      throw new NotFoundException(`Không tìm thấy tài liệu có ID ${id}`);
    }
    const allowAudit = options?.allowAdminAudit ?? viewer?.role === 'admin';
    if (!canUserAccessDocument(doc, viewer, { allowAdminAudit: allowAudit })) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tài liệu riêng tư này. Chủ sở hữu cần chia sẻ cho bạn trước.',
      );
    }
    return doc;
  }

  async findOneEnriched(id: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    return this.enrichDocumentForViewer(doc, viewer, viewer?.role === 'admin');
  }

  // ──────────────────────────────────────────────────────────────
  // QUẢN LÝ CHIA SẺ & PHẠM VI RIÊNG TƯ (GOOGLE DRIVE MODEL)
  // ──────────────────────────────────────────────────────────────

  async listShares(id: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu hoặc quản trị viên mới được xem danh sách chia sẻ.');
    }
    return {
      documentId: doc._id.toString(),
      title: doc.title,
      ownerEmail: doc.ownerEmail,
      visibility: doc.visibility || DocumentVisibility.PRIVATE,
      sharedWith: doc.sharedWith || [],
    };
  }

  async shareDocument(
    id: string,
    body: { email: string; permission?: 'view' | 'edit' },
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu mới có quyền chia sẻ.');
    }

    const normalizedEmail = (body?.email || '').trim().toLowerCase();
    if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      throw new BadRequestException('Vui lòng nhập địa chỉ email hợp lệ để chia sẻ.');
    }

    if (doc.ownerEmail && normalizedEmail === doc.ownerEmail.trim().toLowerCase()) {
      throw new BadRequestException('Email này đã là chủ sở hữu của tài liệu.');
    }

    const permission =
      body.permission === 'edit' ? SharePermission.EDIT : SharePermission.VIEW;

    const targetUser = await this.userModel
      .findOne({ email: normalizedEmail })
      .select('_id email fullName')
      .exec();

    const currentList = Array.isArray(doc.sharedWith) ? [...doc.sharedWith] : [];
    const existingIdx = currentList.findIndex(
      (entry) => entry.email.trim().toLowerCase() === normalizedEmail,
    );

    const nextEntry = {
      userId: targetUser?._id,
      email: normalizedEmail,
      fullName: targetUser?.fullName || normalizedEmail.split('@')[0],
      permission,
      sharedBy:
        viewer?.id && Types.ObjectId.isValid(viewer.id)
          ? new Types.ObjectId(viewer.id)
          : undefined,
      sharedByEmail: viewer?.email?.trim().toLowerCase(),
      sharedAt: new Date(),
    };

    if (existingIdx >= 0) {
      currentList[existingIdx] = nextEntry;
    } else {
      currentList.push(nextEntry);
    }

    doc.sharedWith = currentList;
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Chủ sở hữu tài liệu',
      severity: 'info',
      description: `Chia sẻ tài liệu "${doc.title}" cho ${normalizedEmail} (quyền: ${permission === SharePermission.EDIT ? 'Chỉnh sửa' : 'Chỉ xem'})`,
      metadata: { rawAction: 'document.shared', targetEmail: normalizedEmail, permission },
    });

    // Gửi thông báo Gmail nhẹ nhàng cho người nhận (chạy nền, không chặn)
    if (this.googleWorkspace && viewer?.email) {
      this.googleWorkspace
        .sendGmail({
          toEmail: normalizedEmail,
          subject: `[DocuGuard] ${viewer.email} đã chia sẻ tài liệu "${doc.title}" với bạn`,
          htmlBody: `
            <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:20px;border:1px solid #d4d0c5;border-radius:12px;background:#faf9f5;color:#24231f;">
              <h2 style="margin-top:0;color:#36537e;">Bạn được chia sẻ một tài liệu trên DocuGuard</h2>
              <p><b>${viewer.email}</b> vừa chia sẻ tài liệu <b>"${doc.title}"</b> với bạn.</p>
              <p><b>Quyền truy cập:</b> ${permission === SharePermission.EDIT ? 'Xem & Chỉnh sửa' : 'Chỉ xem & Tải xuống'}</p>
              <p style="margin-top:20px;">
                <a href="${appConfig.frontendOrigin}/documents?scope=shared" style="display:inline-block;padding:10px 18px;background:#36537e;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">
                  Mở mục Được chia sẻ với tôi
                </a>
              </p>
            </div>
          `,
        })
        .catch(() => undefined);
    }

    return {
      documentId: doc._id.toString(),
      visibility: doc.visibility || DocumentVisibility.PRIVATE,
      sharedWith: doc.sharedWith,
      message: `Đã chia sẻ tài liệu cho ${normalizedEmail}`,
    };
  }

  async updateSharePermission(
    id: string,
    email: string,
    permission: 'view' | 'edit',
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu mới được thay đổi quyền chia sẻ.');
    }

    const normalizedEmail = (email || '').trim().toLowerCase();
    const nextPerm = permission === 'edit' ? SharePermission.EDIT : SharePermission.VIEW;
    const entry = (doc.sharedWith || []).find(
      (item) => item.email.trim().toLowerCase() === normalizedEmail,
    );
    if (!entry) {
      throw new NotFoundException(`Tài khoản ${normalizedEmail} chưa được chia sẻ tài liệu này.`);
    }

    entry.permission = nextPerm;
    doc.markModified('sharedWith');
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Chủ sở hữu tài liệu',
      severity: 'info',
      description: `Cập nhật quyền chia sẻ "${doc.title}" cho ${normalizedEmail} → ${nextPerm === SharePermission.EDIT ? 'Chỉnh sửa' : 'Chỉ xem'}`,
      metadata: { rawAction: 'document.share_updated', targetEmail: normalizedEmail, permission: nextPerm },
    });

    return {
      documentId: doc._id.toString(),
      visibility: doc.visibility || DocumentVisibility.PRIVATE,
      sharedWith: doc.sharedWith,
    };
  }

  async revokeShare(id: string, email: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu mới có quyền thu hồi chia sẻ.');
    }

    const normalizedEmail = (email || '').trim().toLowerCase();
    const beforeCount = (doc.sharedWith || []).length;
    doc.sharedWith = (doc.sharedWith || []).filter(
      (item) => item.email.trim().toLowerCase() !== normalizedEmail,
    );

    if (doc.sharedWith.length === beforeCount) {
      throw new NotFoundException(`Không tìm thấy quyền chia sẻ của ${normalizedEmail}.`);
    }

    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Chủ sở hữu tài liệu',
      severity: 'warning',
      description: `Thu hồi quyền truy cập tài liệu "${doc.title}" của ${normalizedEmail}`,
      metadata: { rawAction: 'document.share_revoked', targetEmail: normalizedEmail },
    });

    return {
      documentId: doc._id.toString(),
      visibility: doc.visibility || DocumentVisibility.PRIVATE,
      sharedWith: doc.sharedWith,
      revokedEmail: normalizedEmail,
    };
  }

  async updateVisibility(
    id: string,
    visibility: 'private' | 'shared_org',
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu mới được thay đổi phạm vi hiển thị.');
    }

    const nextVisibility =
      visibility === 'shared_org'
        ? DocumentVisibility.SHARED_ORG
        : DocumentVisibility.PRIVATE;
    doc.visibility = nextVisibility;
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Chủ sở hữu tài liệu',
      severity: 'info',
      description: `Chuyển phạm vi "${doc.title}" sang ${nextVisibility === DocumentVisibility.SHARED_ORG ? 'Chia sẻ toàn tổ chức (Chỉ xem)' : 'Riêng tư'}`,
      metadata: { rawAction: 'document.visibility_changed', visibility: nextVisibility },
    });

    return {
      documentId: doc._id.toString(),
      visibility: doc.visibility,
      sharedWith: doc.sharedWith || [],
    };
  }

  private async upsertOpenIntegrityIncident(params: {
    doc: DocumentDocument;
    title: string;
    description: string;
    type: IncidentType;
    severity: IncidentSeverity;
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
      existing.type = params.type;
      existing.severity = params.severity;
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
      severity: params.severity,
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

  private async stagePendingRecovery(params: {
    doc: DocumentDocument;
    incidentId?: Types.ObjectId;
    reason: string;
    corruptedHash?: string;
    sourceBackupPath?: string;
    sourceBackupHash?: string;
    requestedById?: string;
  }): Promise<RecoveryDocument> {
    const existing = await this.recoveryModel
      .findOne({
        documentId: params.doc._id,
        status: RecoveryStatus.PENDING_APPROVAL,
      })
      .sort({ createdAt: -1 })
      .exec();

    if (existing) {
      existing.reason = params.reason;
      existing.corruptedFileHash = params.corruptedHash || params.doc.fileHash;
      existing.sourceBackupPath = params.sourceBackupPath || params.doc.backupFilePath;
      existing.sourceBackupHash = params.sourceBackupHash || params.doc.backupHash || params.doc.fileHash;
      if (params.incidentId) existing.incidentId = params.incidentId;
      await existing.save();
      return existing;
    }

    const requestedBy =
      params.requestedById && Types.ObjectId.isValid(params.requestedById)
        ? new Types.ObjectId(params.requestedById)
        : params.doc.uploadedBy || new Types.ObjectId();

    return this.recoveryModel.create({
      documentId: params.doc._id,
      incidentId: params.incidentId,
      status: RecoveryStatus.PENDING_APPROVAL,
      reason: params.reason,
      sourceBackupPath: params.sourceBackupPath || params.doc.backupFilePath,
      sourceBackupHash: params.sourceBackupHash || params.doc.backupHash || params.doc.fileHash,
      corruptedFileHash: params.corruptedHash || params.doc.fileHash,
      isConfidentialDocument: Boolean(params.doc.isConfidential),
      requestedBy,
      approvalRequestedAt: new Date(),
    });
  }

  async verifyIntegrity(id: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    const resolvedPath =
      doc.filePath && fs.existsSync(doc.filePath)
        ? doc.filePath
        : path.resolve(this.storageDir, path.basename(doc.filePath || ''));

    if (!fs.existsSync(resolvedPath)) {
      doc.integrityStatus = IntegrityStatus.MISSING;
      doc.isMissing = true;
      const health = this.calculateHealthScore({
        description: doc.description,
        expiresAt: doc.expiresAt,
        fileSize: doc.fileSize,
        integrityStatus: IntegrityStatus.MISSING,
      });
      doc.healthScore = health.score;
      doc.healthStatus = health.status;
      doc.healthDeductions = health.deductions;
      doc.lastIntegrityCheckAt = new Date();
      await doc.save();

      const incident = await this.upsertOpenIntegrityIncident({
        doc,
        title: `Tệp tài liệu bị thất lạc: ${doc.title}`,
        description: `Không tìm thấy file lưu trữ tại đường dẫn ${doc.filePath}`,
        type: IncidentType.MISSING_FILE,
        severity: IncidentSeverity.CRITICAL,
        timelineNote: 'Phát hiện sự cố khi kiểm tra tính toàn vẹn vật lý của tệp',
      });
      await this.stagePendingRecovery({
        doc,
        incidentId: incident._id,
        reason: `Chuẩn bị khôi phục tệp bị thất lạc: ${doc.title}`,
        requestedById: viewer?.id,
      });

      return {
        intact: false,
        error: 'Tệp không tồn tại trong thư mục lưu trữ',
        incidentCreated: incident.incidentCode,
        incidentId: incident._id.toString(),
        document: doc,
      };
    }

    const fileBuffer = fs.readFileSync(resolvedPath);
    const currentHash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    const baselineHash = doc.backupHash || doc.fileHash;
    const isIntact = currentHash === baselineHash;

    doc.lastIntegrityCheckAt = new Date();

    if (isIntact) {
      doc.integrityStatus = IntegrityStatus.INTACT;
      doc.isMissing = false;
      const health = this.calculateHealthScore({
        description: doc.description,
        expiresAt: doc.expiresAt,
        fileSize: fileBuffer.length,
        integrityStatus: IntegrityStatus.INTACT,
      });
      doc.healthScore = health.score;
      doc.healthStatus = health.status;
      doc.healthDeductions = health.deductions;
      await doc.save();

      return {
        intact: true,
        message: 'Tài liệu nguyên vẹn, mã băm SHA-256 hoàn toàn trùng khớp',
        fileHash: currentHash,
        document: doc,
      };
    } else {
      doc.integrityStatus = IntegrityStatus.TAMPERED;
      const health = this.calculateHealthScore({
        description: doc.description,
        expiresAt: doc.expiresAt,
        fileSize: fileBuffer.length,
        integrityStatus: IntegrityStatus.TAMPERED,
      });
      doc.healthScore = health.score;
      doc.healthStatus = health.status;
      doc.healthDeductions = health.deductions;
      await doc.save();

      const incident = await this.upsertOpenIntegrityIncident({
        doc,
        title: `Phát hiện tệp bị chỉnh sửa trái phép: ${doc.title}`,
        description: `Mã băm thực tế (${currentHash}) không khớp với mã băm bản gốc (${baselineHash})`,
        type: IncidentType.INTEGRITY_VIOLATION,
        severity: IncidentSeverity.CRITICAL,
        timelineNote: 'Phát hiện xâm phạm toàn vẹn dữ liệu từ File Integrity Watcher',
      });

      const recovery = await this.stagePendingRecovery({
        doc,
        incidentId: incident._id,
        reason: `Sẵn sàng khôi phục 1-Click sau khi phát hiện sai lệch SHA-256 (${incident.incidentCode})`,
        corruptedHash: currentHash,
        sourceBackupHash: baselineHash,
        requestedById: viewer?.id,
      });

      const autoRecover = await this.isAutoRecoverOnTamperEnabled();
      this.n8nClient
        .triggerIncidentWorkflow({
          incidentId: incident._id.toString(),
          incidentCode: incident.incidentCode,
          recoveryId: recovery._id.toString(),
          documentId: doc._id.toString(),
          title: doc.title,
          originalFileName: doc.originalFileName,
          expectedHash: baselineHash,
          actualHash: currentHash,
          ownerEmail: doc.ownerEmail,
          severity: 'critical',
          autoRecover,
        })
        .catch((err) => {
          this.logger.warn(`Không thể trigger n8n incident workflow: ${err.message}`);
        });

      return {
        intact: false,
        message: 'CẢNH BÁO: Tài liệu đã bị thay đổi trái phép hoặc tệp bị hỏng!',
        expectedHash: baselineHash,
        actualHash: currentHash,
        incidentCreated: incident.incidentCode,
        incidentId: incident._id.toString(),
        recoveryId: recovery._id.toString(),
        document: doc,
      };
    }
  }

  async recover(id: string, reason?: string, userId?: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu hoặc quản trị viên mới được khôi phục bản gốc.');
    }

    const localBackupPath = fs.existsSync(doc.backupFilePath)
      ? doc.backupFilePath
      : path.resolve(this.backupDir, path.basename(doc.backupFilePath || ''));

    let backupHash = doc.backupHash || doc.fileHash;
    let restoredSize = doc.fileSize;
    let backupBuffer: Buffer | null = null;

    if (fs.existsSync(localBackupPath)) {
      backupBuffer = fs.readFileSync(localBackupPath);
      backupHash = crypto.createHash('sha256').update(backupBuffer).digest('hex');
      const targetPath = doc.filePath.startsWith('/app/')
        ? path.resolve(this.storageDir, path.basename(doc.filePath))
        : doc.filePath;
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
      fs.writeFileSync(targetPath, backupBuffer);
      restoredSize = backupBuffer.length;
    } else if (!doc.backupFilePath?.startsWith('/app/')) {
      throw new BadRequestException('Không tìm thấy bản sao lưu an toàn của tài liệu này trên máy chủ');
    } else {
      this.logger.warn(
        `Không tìm thấy file backup vật lý (${localBackupPath}), đồng bộ trạng thái tệp từ siêu dữ liệu sao lưu cho ${doc.title}`,
      );
    }

    const nextMeta: Record<string, unknown> = {
      ...((doc.metadata ?? {}) as Record<string, unknown>),
      lastAlertedTamperMarker: undefined,
      lastTamperSource: undefined,
    };

    // Nếu tài liệu đồng bộ từ Google Drive và có bản sao lưu sạch -> ghi đè bản gốc sạch trở lại Google Drive luôn!
    if (doc.driveFileId && backupBuffer && this.googleWorkspace) {
      const driveRestore = await this.googleWorkspace.restoreFileContentToDrive(
        doc.driveFileId,
        backupBuffer,
        doc.mimeType,
        {
          userId: doc.uploadedBy ? String(doc.uploadedBy) : undefined,
          email: doc.ownerEmail,
        },
      );
      if (driveRestore.updated) {
        if (driveRestore.modifiedTime) nextMeta.driveModifiedTime = driveRestore.modifiedTime;
        if (driveRestore.md5Checksum) nextMeta.driveMd5Checksum = driveRestore.md5Checksum;
        if (driveRestore.headRevisionId) nextMeta.driveHeadRevisionId = driveRestore.headRevisionId;
        this.logger.log(`Đã khôi phục bản gốc sạch cho "${doc.title}" lên cả Google Drive.`);
      } else {
        this.logger.debug(`Không thể ghi đè trực tiếp Google Drive cho "${doc.title}": ${driveRestore.reason}`);
      }
    }

    doc.fileHash = backupHash;
    doc.fileSize = restoredSize;
    doc.integrityStatus = IntegrityStatus.INTACT;
    doc.isMissing = false;
    doc.metadata = nextMeta;
    doc.markModified('metadata');

    const health = this.calculateHealthScore({
      description: doc.description,
      expiresAt: doc.expiresAt,
      fileSize: restoredSize,
      integrityStatus: IntegrityStatus.INTACT,
    });
    doc.healthScore = health.score;
    doc.healthStatus = health.status;
    doc.healthDeductions = health.deductions;
    doc.lastIntegrityCheckAt = new Date();
    await doc.save();

    // Tự động đóng các sự cố đang mở của tài liệu này
    await this.incidentModel.updateMany(
      {
        documentId: doc._id,
        status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
      },
      {
        $set: {
          status: IncidentStatus.RESOLVED,
          resolvedAt: new Date(),
          resolutionNotes: `Đã khôi phục an toàn (Safe Recovery) từ bản sao lưu ${path.basename(doc.backupFilePath || 'backup')}`,
        },
        $push: {
          timeline: {
            action: 'RECOVERED',
            note: reason || 'Khôi phục an toàn thành công từ Safe Recovery 1-Click',
            timestamp: new Date(),
          },
        },
      },
    );

    // Chuyển điểm khôi phục đang chờ (nếu có) thành COMPLETED, nếu chưa có thì tạo mới
    const defaultUserId =
      userId && Types.ObjectId.isValid(userId)
        ? new Types.ObjectId(userId)
        : doc.uploadedBy || new Types.ObjectId();

    let recovery = await this.recoveryModel
      .findOne({
        documentId: doc._id,
        status: { $in: [RecoveryStatus.PENDING_APPROVAL, RecoveryStatus.APPROVED] },
      })
      .sort({ createdAt: -1 })
      .exec();

    if (recovery) {
      recovery.status = RecoveryStatus.COMPLETED;
      recovery.restoredAt = new Date();
      recovery.approvalDecisionAt = new Date();
      recovery.approvedBy = defaultUserId;
      recovery.approvalNotes = reason || 'Hoàn tất khôi phục bản gốc 1-Click';
      recovery.sourceBackupHash = backupHash;
      await recovery.save();
    } else {
      recovery = await this.recoveryModel.create({
        documentId: doc._id,
        status: RecoveryStatus.COMPLETED,
        reason: reason || 'Khôi phục an toàn 1-Click sau khi phát hiện toàn vẹn dữ liệu bị xâm phạm',
        sourceBackupPath: doc.backupFilePath,
        sourceBackupHash: backupHash,
        isConfidentialDocument: doc.isConfidential,
        requestedBy: defaultUserId,
        approvedBy: defaultUserId,
        approvalDecisionAt: new Date(),
        restoredAt: new Date(),
      });
    }

    const recoveryCode = `RCV-${recovery._id.toString().slice(-6).toUpperCase()}`;

    await this.auditService?.logAction({
      action: AuditAction.RECOVERY_EXECUTED,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: userId,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Hệ thống Safe Recovery',
      severity: 'info',
      description: `Khôi phục an toàn tài liệu "${doc.title}" (${recoveryCode})`,
    });

    // Ghi nhận hoàn tất sang n8n Safe Recovery nếu gọi trực tiếp từ người dùng (tránh vòng lặp)
    if (viewer?.id !== 'n8n-service') {
      this.n8nClient
        .triggerSafeRecovery({
          documentId: doc._id.toString(),
          title: doc.title,
          recoveryId: recovery._id.toString(),
          recoveryCode,
          ownerEmail: doc.ownerEmail || viewer?.email,
          alreadyExecuted: true,
          triggerSource: 'user_1click',
        })
        .catch(() => undefined);
    }

    return {
      success: true,
      recoveryCode,
      recoveryId: recovery._id.toString(),
      message: 'Khôi phục tài liệu thành công từ bản sao lưu an toàn!',
      document: this.enrichDocumentForViewer(doc, viewer),
      recovery,
    };
  }

  /**
   * Chấp nhận phiên bản nội dung hiện tại & niêm phong lại mã SHA-256 gốc (v+1).
   * Tự động đóng sự cố toàn vẹn đang mở và điểm khôi phục chờ xử lý.
   */
  async resealBaseline(id: string, reason?: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu hoặc quản trị viên mới được niêm phong lại bản gốc SHA-256.');
    }

    const localFilePath = fs.existsSync(doc.filePath)
      ? doc.filePath
      : path.resolve(this.storageDir, path.basename(doc.filePath || ''));
    const backupFilePath =
      doc.backupFilePath && path.isAbsolute(doc.backupFilePath)
        ? doc.backupFilePath
        : path.resolve(this.backupDir, `${path.basename(localFilePath)}.backup`);

    let newHash = doc.fileHash;
    let newSize = doc.fileSize;
    const nextMeta: Record<string, unknown> = {
      ...((doc.metadata ?? {}) as Record<string, unknown>),
      lastAlertedTamperMarker: undefined,
      lastTamperSource: undefined,
    };

    // Nếu tài liệu liên kết Google Drive -> ưu tiên kéo bản mới nhất từ Google Drive để niêm phong đồng bộ 100%
    let resealedFromDrive = false;
    if (doc.driveFileId && this.googleWorkspace) {
      const latestDrive = await this.googleWorkspace.pullLatestDriveFile(doc.driveFileId, {
        userId: doc.uploadedBy ? String(doc.uploadedBy) : undefined,
        email: doc.ownerEmail,
      });
      if (latestDrive) {
        newHash = crypto.createHash('sha256').update(latestDrive.buffer).digest('hex');
        newSize = latestDrive.buffer.length;
        fs.mkdirSync(path.dirname(localFilePath), { recursive: true });
        fs.writeFileSync(localFilePath, latestDrive.buffer);
        fs.mkdirSync(path.dirname(backupFilePath), { recursive: true });
        fs.writeFileSync(backupFilePath, latestDrive.buffer);
        if (latestDrive.modifiedTime) nextMeta.driveModifiedTime = latestDrive.modifiedTime;
        if (latestDrive.md5Checksum) nextMeta.driveMd5Checksum = latestDrive.md5Checksum;
        if (latestDrive.headRevisionId) nextMeta.driveHeadRevisionId = latestDrive.headRevisionId;
        resealedFromDrive = true;
      }
    }

    if (!resealedFromDrive && fs.existsSync(localFilePath)) {
      const currentBuffer = fs.readFileSync(localFilePath);
      newHash = crypto.createHash('sha256').update(currentBuffer).digest('hex');
      newSize = currentBuffer.length;
      fs.mkdirSync(path.dirname(backupFilePath), { recursive: true });
      fs.writeFileSync(backupFilePath, currentBuffer);
    }

    doc.backupFilePath = backupFilePath;
    doc.backupHash = newHash;
    doc.fileHash = newHash;
    doc.fileSize = newSize;
    doc.currentVersion = (doc.currentVersion || 1) + 1;
    doc.integrityStatus = IntegrityStatus.INTACT;
    doc.isMissing = false;
    doc.metadata = nextMeta;
    doc.markModified('metadata');

    const health = this.calculateHealthScore({
      description: doc.description,
      expiresAt: doc.expiresAt,
      fileSize: newSize,
      integrityStatus: IntegrityStatus.INTACT,
    });
    doc.healthScore = health.score;
    doc.healthStatus = health.status;
    doc.healthDeductions = health.deductions;
    doc.lastIntegrityCheckAt = new Date();
    await doc.save();

    await this.versionModel.create({
      documentId: doc._id,
      versionNumber: doc.currentVersion,
      originalFileName: doc.originalFileName,
      filePath: localFilePath,
      fileHash: newHash,
      fileSize: newSize,
      mimeType: doc.mimeType,
      changeReason: reason || `Chấp nhận thay đổi và niêm phong bản gốc SHA-256 v${doc.currentVersion}`,
      uploadedBy:
        viewer?.id && Types.ObjectId.isValid(viewer.id)
          ? new Types.ObjectId(viewer.id)
          : doc.uploadedBy,
    });

    const incidentUpdate = await this.incidentModel.updateMany(
      {
        documentId: doc._id,
        status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
      },
      {
        $set: {
          status: IncidentStatus.RESOLVED,
          resolvedAt: new Date(),
          resolutionNotes:
            reason ||
            `Chủ sở hữu (${viewer?.email || 'Admin'}) đã xác nhận thay đổi hợp lệ và niêm phong bản gốc SHA-256 v${doc.currentVersion}.`,
        },
        $push: {
          timeline: {
            action: 'RESEALED',
            note: `Xác nhận bản sửa hợp lệ & niêm phong SHA-256 v${doc.currentVersion} bởi ${viewer?.email || 'owner'}`,
            timestamp: new Date(),
          },
        },
      },
    );

    await this.recoveryModel.updateMany(
      {
        documentId: doc._id,
        status: RecoveryStatus.PENDING_APPROVAL,
      },
      {
        $set: {
          status: RecoveryStatus.REJECTED,
          approvalDecisionAt: new Date(),
          approvalNotes: `Đóng yêu cầu khôi phục vì đã chấp nhận bản chỉnh sửa mới v${doc.currentVersion}`,
        },
      },
    );

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Chủ sở hữu tài liệu',
      severity: 'info',
      description: `Niêm phong bản gốc SHA-256 v${doc.currentVersion} cho "${doc.title}"`,
      metadata: { rawAction: 'document.resealed', version: doc.currentVersion },
    });

    this.triggerRagIndexSafe(doc);

    return {
      success: true,
      version: doc.currentVersion,
      resolvedIncidents: incidentUpdate.modifiedCount ?? 0,
      message: `Đã chấp nhận thay đổi và niêm phong bản gốc SHA-256 v${doc.currentVersion}.`,
      document: this.enrichDocumentForViewer(doc, viewer),
    };
  }

  async updateHealth(id: string, dto: UpdateDocumentHealthDto, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu hoặc quản trị viên mới được thay đổi trạng thái kiểm dịch.');
    }
    doc.healthScore = Math.max(0, Math.min(100, dto.healthScore));
    if (dto.healthStatus) {
      doc.healthStatus = dto.healthStatus as HealthStatus;
    } else {
      if (doc.healthScore < 50) doc.healthStatus = HealthStatus.CRITICAL;
      else if (doc.healthScore < 80) doc.healthStatus = HealthStatus.WARNING;
      else doc.healthStatus = HealthStatus.HEALTHY;
    }
    if (dto.integrityStatus) {
      doc.integrityStatus = dto.integrityStatus as IntegrityStatus;
      if (dto.integrityStatus === IntegrityStatus.TAMPERED && !dto.healthDeductions) {
        const hasTamperRule = doc.healthDeductions.some((d) => d.rule === 'INTEGRITY_TAMPERED');
        if (!hasTamperRule) {
          doc.healthDeductions.push({
            rule: 'INTEGRITY_TAMPERED',
            reason: 'Tài liệu bị cách ly / gắn cờ xâm phạm toàn vẹn SHA-256',
            pointsDeducted: Math.max(0, 100 - doc.healthScore),
            detectedAt: new Date(),
          });
        }
      }
    }
    if (dto.healthDeductions) {
      doc.healthDeductions = dto.healthDeductions.map((d) => ({
        ...d,
        detectedAt: new Date(),
      }));
    }
    doc.lastHealthScanAt = new Date();
    await doc.save();

    if (dto.integrityStatus === IntegrityStatus.TAMPERED) {
      const incident = await this.upsertOpenIntegrityIncident({
        doc,
        title: `Cảnh báo cách ly tài liệu: ${doc.title}`,
        description: `Tài liệu "${doc.title}" đã được chuyển sang trạng thái cách ly kiểm dịch (Quarantined).`,
        type: IncidentType.INTEGRITY_VIOLATION,
        severity: IncidentSeverity.CRITICAL,
        timelineNote: `Tài liệu được chuyển sang trạng thái cách ly bởi ${viewer?.email || 'quản trị viên'}`,
      });
      const recovery = await this.stagePendingRecovery({
        doc,
        incidentId: incident._id,
        reason: `Sẵn sàng khôi phục tài liệu đang cách ly: ${doc.title}`,
        requestedById: viewer?.id,
      });

      await this.auditService?.logAction({
        action: AuditAction.DOCUMENT_TAMPER_DETECTED,
        entityType: AuditEntityType.DOCUMENT,
        entityId: doc._id,
        entityName: doc.title,
        actorId: viewer?.id,
        actorEmail: viewer?.email,
        actorName: viewer?.email || 'Quản trị viên DocuGuard',
        severity: 'critical',
        description: `Cách ly tài liệu "${doc.title}" do nghi ngờ giả mạo / sai lệch toàn vẹn`,
      });

      this.n8nClient
        .triggerIncidentWorkflow({
          incidentId: incident._id.toString(),
          incidentCode: incident.incidentCode,
          recoveryId: recovery._id.toString(),
          documentId: doc._id.toString(),
          title: `Cảnh báo cách ly tài liệu: ${doc.title}`,
          description: `Tài liệu "${doc.title}" đã được chuyển sang trạng thái cách ly kiểm dịch (Quarantined).`,
          severity: 'critical',
          ownerEmail: doc.ownerEmail || viewer?.email,
          autoRecover: false,
        })
        .catch((err) => {
          this.logger.warn(`Không thể trigger n8n incident workflow khi cách ly: ${err?.message}`);
        });
    }

    return this.enrichDocumentForViewer(doc, viewer);
  }

  async updateDocument(
    id: string,
    dto: {
      title?: string;
      description?: string;
      department?: string;
      category?: string;
      isConfidential?: boolean;
      content?: string;
      resealBaseline?: boolean;
    },
    actorEmail?: string,
    actorRole?: string,
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserEditDocument(doc, viewer)) {
      throw new ForbiddenException('Bạn chỉ có quyền xem tài liệu này, không có quyền chỉnh sửa.');
    }

    const canManage = canUserManageDocument(doc, viewer);
    const changes: string[] = [];
    let alertTriggered = false;
    let resealedContent = false;
    let incidentCode: string | undefined;
    let incidentId: string | undefined;
    let recoveryId: string | undefined;
    let recoveryCode: string | undefined;

    if (typeof dto.title === 'string' && dto.title.trim()) {
      doc.title = dto.title.trim();
      changes.push('tiêu đề');
    }
    if (typeof dto.description === 'string') {
      doc.description = dto.description.trim();
      changes.push('mô tả');
    }
    if (typeof dto.department === 'string' && dto.department.trim()) {
      doc.department = dto.department.trim();
      changes.push('phòng ban');
    }
    if (
      typeof dto.category === 'string' &&
      Object.values(DocumentCategory).includes(dto.category as DocumentCategory)
    ) {
      doc.category = dto.category as DocumentCategory;
      changes.push('phân loại');
    }
    if (typeof dto.isConfidential === 'boolean' && canManage) {
      doc.isConfidential = dto.isConfidential;
      changes.push('mức độ mật');
    }

    if (typeof dto.content === 'string') {
      const buffer = Buffer.from(dto.content, 'utf-8');
      const newHash = crypto.createHash('sha256').update(buffer).digest('hex');

      const fileName = path.basename(doc.filePath || `${Date.now()}_${doc.originalFileName}`);
      const existingLocalPath =
        doc.filePath && fs.existsSync(doc.filePath)
          ? doc.filePath
          : path.resolve(this.storageDir, fileName);
      const targetPath = path.resolve(this.storageDir, fileName);
      const backupPath = path.resolve(this.backupDir, `${fileName}.backup`);

      fs.mkdirSync(this.storageDir, { recursive: true });
      fs.mkdirSync(this.backupDir, { recursive: true });

      // Đảm bảo luôn giữ bản sao lưu sạch gốc trước khi ghi đè tệp hiện tại
      if (!fs.existsSync(backupPath) && fs.existsSync(existingLocalPath)) {
        fs.copyFileSync(existingLocalPath, backupPath);
      }

      const baselineHash = doc.backupHash || doc.fileHash;
      const shouldReseal = Boolean(dto.resealBaseline) && (canManage || actorRole === 'admin');
      const contentChanged = newHash !== baselineHash;

      fs.writeFileSync(targetPath, buffer);
      doc.filePath = targetPath;
      doc.backupFilePath = backupPath;
      doc.fileSize = buffer.length;
      doc.lastIntegrityCheckAt = new Date();

      if (shouldReseal || !contentChanged) {
        if (shouldReseal) {
          resealedContent = true;
          fs.writeFileSync(backupPath, buffer);
          doc.backupHash = newHash;
          doc.currentVersion = (doc.currentVersion || 1) + 1;
          changes.push(`niêm phong lại bản gốc v${doc.currentVersion}`);

          // Tự động đóng sự cố & yêu cầu khôi phục chờ khi đã niêm phong lại bản gốc
          await this.incidentModel.updateMany(
            {
              documentId: doc._id,
              status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
            },
            {
              $set: {
                status: IncidentStatus.RESOLVED,
                resolvedAt: new Date(),
                resolutionNotes: `Đã niêm phong lại bản gốc SHA-256 v${doc.currentVersion} bởi ${actorEmail || 'owner'}`,
              },
              $push: {
                timeline: {
                  action: 'RESEALED',
                  note: `Niêm phong bản gốc SHA-256 v${doc.currentVersion} bởi ${actorEmail || 'owner'}`,
                  timestamp: new Date(),
                },
              },
            },
          );
          await this.recoveryModel.updateMany(
            { documentId: doc._id, status: RecoveryStatus.PENDING_APPROVAL },
            {
              $set: {
                status: RecoveryStatus.REJECTED,
                approvalDecisionAt: new Date(),
                approvalNotes: `Đã niêm phong phiên bản v${doc.currentVersion}`,
              },
            },
          );
        }
        doc.fileHash = newHash;
        doc.integrityStatus = IntegrityStatus.INTACT;
        const health = this.calculateHealthScore({
          description: doc.description,
          expiresAt: doc.expiresAt,
          fileSize: doc.fileSize,
          integrityStatus: IntegrityStatus.INTACT,
        });
        doc.healthScore = health.score;
        doc.healthStatus = health.status;
        doc.healthDeductions = health.deductions;
      } else {
        // Nội dung thay đổi so với bản gốc SHA-256 → MỞ SỰ CỐ + TẠO ĐIỂM KHÔI PHỤC + KÍCH HOẠT N8N
        doc.backupHash = baselineHash;
        doc.fileHash = newHash;
        doc.integrityStatus = IntegrityStatus.TAMPERED;
        const health = this.calculateHealthScore({
          description: doc.description,
          expiresAt: doc.expiresAt,
          fileSize: doc.fileSize,
          integrityStatus: IntegrityStatus.TAMPERED,
        });
        doc.healthScore = health.score;
        doc.healthStatus = health.status;
        doc.healthDeductions = health.deductions;
        doc.metadata = {
          ...((doc.metadata ?? {}) as Record<string, unknown>),
          lastAlertedTamperMarker: newHash,
          lastTamperSource: 'web_edit',
        };
        doc.markModified('metadata');
        changes.push('thay đổi nội dung (lệch SHA-256 so với bản gốc)');

        const incident = await this.upsertOpenIntegrityIncident({
          doc,
          title: `Cảnh báo chỉnh sửa tài liệu (lệch SHA-256): ${doc.title}`,
          description: `Tài khoản ${actorEmail || 'unknown'} đã thay đổi nội dung tệp "${doc.originalFileName}". SHA-256 bản gốc (${baselineHash.slice(0, 16)}...) ≠ SHA-256 hiện tại (${newHash.slice(0, 16)}...). Bản sao lưu sạch vẫn được giữ an toàn để khôi phục 1-Click.`,
          type: IncidentType.INTEGRITY_VIOLATION,
          severity: IncidentSeverity.CRITICAL,
          timelineNote: `Phát hiện thay đổi nội dung SHA-256 bởi ${actorEmail || 'operator'}`,
        });
        incidentCode = incident.incidentCode;
        incidentId = incident._id.toString();

        const recovery = await this.stagePendingRecovery({
          doc,
          incidentId: incident._id,
          reason: `Chờ xử lý sau cảnh báo chỉnh sửa lệch SHA-256 (${incidentCode}) bởi ${actorEmail || 'người dùng'}`,
          corruptedHash: newHash,
          sourceBackupPath: backupPath,
          sourceBackupHash: baselineHash,
          requestedById: viewer?.id,
        });
        recoveryId = recovery._id.toString();
        recoveryCode = `RCV-${recoveryId.slice(-6).toUpperCase()}`;
        alertTriggered = true;

        await this.auditService?.logAction({
          action: AuditAction.DOCUMENT_TAMPER_DETECTED,
          entityType: AuditEntityType.DOCUMENT,
          entityId: doc._id,
          entityName: doc.title,
          actorId: viewer?.id,
          actorEmail,
          actorName: actorEmail || 'Người dùng DocuGuard',
          severity: 'critical',
          description: `Phát hiện thay đổi nội dung "${doc.title}" làm lệch SHA-256 — đã lập sự cố ${incidentCode} và điểm khôi phục ${recoveryCode}`,
        });

        const autoRecover = await this.isAutoRecoverOnTamperEnabled();
        const alertRecipient = doc.ownerEmail || appConfig.adminEmails[0];

        // Kích hoạt n8n WF-02 (ghi nhận automation_logs, nối timeline sự cố và gửi Gmail)
        this.n8nClient
          .triggerIncidentWorkflow({
            incidentId,
            incidentCode,
            recoveryId,
            recoveryCode,
            approvalToken: recovery.approvalToken,
            documentId: doc._id.toString(),
            title: doc.title,
            originalFileName: doc.originalFileName,
            expectedHash: baselineHash,
            actualHash: newHash,
            actorEmail,
            ownerEmail: alertRecipient,
            severity: 'critical',
            source: 'web_edit',
            autoRecover,
          })
          .then((delivered) => {
            if (!delivered && alertRecipient && this.googleWorkspace) {
              // Chỉ fallback gửi Gmail trực tiếp nếu n8n tạm gián đoạn để tránh gửi 2 mail trùng
              return this.googleWorkspace.sendGmail({
                toEmail: alertRecipient,
                subject: `[DocuGuard CẢNH BÁO SHA-256] Tài liệu "${doc.title}" vừa bị chỉnh sửa (${incidentCode})`,
                htmlBody: `
                  <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #fecdd3;border-radius:12px;padding:24px;background:#fff1f2;color:#1e293b;">
                    <h2 style="margin-top:0;color:#be123c;">Cảnh báo thay đổi toàn vẹn SHA-256</h2>
                    <p>Hệ thống <b>DocuGuard</b> phát hiện tài liệu vừa bị chỉnh sửa nội dung:</p>
                    <ul>
                      <li><b>Tài liệu:</b> ${doc.title} (${doc.originalFileName})</li>
                      <li><b>Mã sự cố:</b> ${incidentCode}</li>
                      <li><b>Người thực hiện:</b> ${actorEmail || 'Không xác định'}</li>
                      <li><b>SHA-256 bản gốc:</b> <code>${baselineHash}</code></li>
                      <li><b>SHA-256 hiện tại:</b> <code style="color:#be123c;">${newHash}</code></li>
                    </ul>
                    <p>
                      <a href="${appConfig.frontendOrigin}/incidents?incidentId=${incidentId}" style="display:inline-block;padding:10px 18px;background:#be123c;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Mở Chi tiết Sự cố</a>
                      &nbsp;
                      <a href="${appConfig.frontendOrigin}/recovery" style="display:inline-block;padding:10px 18px;background:#36537e;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Khôi phục Safe Recovery</a>
                    </p>
                  </div>
                `,
              });
            }
            return undefined;
          })
          .catch((err) => {
            this.logger.warn(`Không thể kích hoạt cảnh báo sự cố cho ${incidentCode}: ${err?.message}`);
          });
      }
    }

    await doc.save();

    if (resealedContent) {
      this.triggerRagIndexSafe(doc);
    }

    if (!alertTriggered) {
      await this.auditService?.logAction({
        action: AuditAction.DOCUMENT_UPDATE,
        entityType: AuditEntityType.DOCUMENT,
        entityId: doc._id,
        entityName: doc.title,
        actorId: viewer?.id,
        actorEmail,
        actorName: actorEmail || 'Người dùng DocuGuard',
        severity: 'info',
        description: `Cập nhật tài liệu "${doc.title}" (${changes.join(', ') || 'metadata'})`,
      });
    }

    return {
      ...this.enrichDocumentForViewer(doc, viewer),
      alertTriggered,
      incidentId,
      incidentCode,
      recoveryId,
      recoveryCode,
    };
  }

  async softDelete(id: string, actorEmail?: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu hoặc quản trị viên mới có quyền xóa tài liệu.');
    }

    doc.status = DocumentStatus.DELETED;
    await doc.save();

    // Đóng các sự cố/điểm khôi phục đang mở của tài liệu đã xóa để không bị đếm sai
    await this.incidentModel.updateMany(
      { documentId: doc._id, status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] } },
      { $set: { status: IncidentStatus.CLOSED, resolvedAt: new Date(), resolutionNotes: 'Tài liệu đã bị xóa khỏi kho hoạt động' } },
    );
    await this.recoveryModel.updateMany(
      { documentId: doc._id, status: RecoveryStatus.PENDING_APPROVAL },
      { $set: { status: RecoveryStatus.REJECTED, approvalDecisionAt: new Date(), approvalNotes: 'Tài liệu đã bị xóa' } },
    );

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_DELETE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail,
      actorName: actorEmail || 'Người dùng DocuGuard',
      severity: 'critical',
      description: `Xóa mềm tài liệu "${doc.title}" khỏi kho hoạt động`,
    });

    return { deleted: true, id: doc._id.toString() };
  }

  async getFileStream(id: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    const candidates = [
      doc.filePath,
      path.resolve(this.storageDir, path.basename(doc.filePath || '')),
      doc.backupFilePath,
      path.resolve(this.backupDir, path.basename(doc.backupFilePath || '')),
    ].filter((p): p is string => Boolean(p));

    const localPath = candidates.find((p) => fs.existsSync(p));

    if (!localPath) {
      throw new NotFoundException('Tệp vật lý không tồn tại');
    }
    return {
      stream: fs.createReadStream(localPath),
      fileName: doc.originalFileName,
      mimeType: doc.mimeType,
    };
  }

  private readSnippetSafe(doc: DocumentDocument): string {
    const parts: string[] = [];
    const mime = (doc.mimeType || '').toLowerCase();
    const isTextLike =
      mime.startsWith('text/') ||
      mime.includes('json') ||
      /\.(txt|md|csv|json)$/i.test(doc.originalFileName || '');

    if (isTextLike) {
      const candidates = [
        doc.filePath,
        path.resolve(this.storageDir, path.basename(doc.filePath || '')),
      ].filter((p): p is string => Boolean(p));

      const localPath = candidates.find((p) => fs.existsSync(p));
      if (localPath) {
        try {
          const textContent = fs.readFileSync(localPath, 'utf-8').slice(0, 800).trim();
          if (textContent) parts.push(textContent);
        } catch {
          // ignore read error
        }
      }
    }

    const ocrText =
      typeof doc.metadata?.ocrText === 'string' ? doc.metadata.ocrText.trim() : '';
    if (ocrText) {
      parts.push(ocrText.slice(0, 1200));
    }

    return parts.join('\n').slice(0, 1500);
  }

  /**
   * Chạy OCR cục bộ (Tesseract) cho tài liệu ảnh chụp hoặc PDF scan, lưu kết quả vào metadata.ocrText
   */
  async runOcrForDocument(
    id: string,
    user?: DocumentViewer,
    options?: { force?: boolean },
  ) {
    const doc = await this.findOne(id, user);
    const candidates = [
      doc.filePath,
      path.resolve(this.storageDir, path.basename(doc.filePath || '')),
      doc.backupFilePath,
      path.resolve(this.backupDir, path.basename(doc.backupFilePath || '')),
    ].filter((p): p is string => Boolean(p));

    const localPath = candidates.find((p) => fs.existsSync(p));
    if (!localPath) {
      throw new NotFoundException('Tệp vật lý không tồn tại trên hệ thống để chạy OCR');
    }

    const isPdf =
      (doc.mimeType || '').toLowerCase().includes('pdf') ||
      /\.pdf$/i.test(doc.originalFileName || '');

    if (isPdf && !options?.force) {
      try {
        const buffer = fs.readFileSync(localPath);
        const nativeText = extractTextFromPdfBuffer(buffer).trim();
        if (nativeText.length >= 40) {
          const ocrAvailable = this.ocrService ? await this.ocrService.isAvailable() : false;
          return {
            documentId: doc._id.toString(),
            ocrText: nativeText,
            charCount: nativeText.length,
            engine: 'pdf-native',
            pagesProcessed: 1,
            usedOcr: false,
            ocrAvailable,
          };
        }
      } catch {
        // fallback sang OCR
      }
    }

    if (!this.ocrService) {
      return {
        documentId: doc._id.toString(),
        ocrText: '',
        charCount: 0,
        engine: 'unavailable',
        pagesProcessed: 0,
        usedOcr: false,
        ocrAvailable: false,
      };
    }

    const res = await this.ocrService.extractTextForFile(localPath, doc.mimeType);
    if (res.text) {
      doc.metadata = {
        ...(doc.metadata || {}),
        ocrText: res.text.slice(0, 12000),
        ocrAt: new Date().toISOString(),
        ocrEngine: res.engine,
      };
      doc.markModified('metadata');
      await doc.save();
    }

    return {
      documentId: doc._id.toString(),
      ocrText: res.text,
      charCount: res.text.length,
      engine: res.engine,
      pagesProcessed: res.pagesProcessed,
      usedOcr: res.usedOcr,
      ocrAvailable: res.ocrAvailable,
    };
  }

  /**
   * Trả ngữ cảnh nội dung & metadata để n8n WF-01 thực hiện phân loại AI / Switch đa nhánh
   */
  async getClassifyContext(id: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    const snippet = this.readSnippetSafe(doc);
    const ext = (doc.originalFileName || '').split('.').pop()?.toLowerCase() || '';
    let fileKind: 'pdf' | 'spreadsheet' | 'text' | 'other' = 'other';
    if (ext === 'pdf' || doc.mimeType?.includes('pdf')) fileKind = 'pdf';
    else if (['csv', 'xls', 'xlsx'].includes(ext) || doc.mimeType?.includes('sheet') || doc.mimeType?.includes('csv'))
      fileKind = 'spreadsheet';
    else if (['txt', 'md', 'json', 'doc', 'docx'].includes(ext) || doc.mimeType?.startsWith('text/'))
      fileKind = 'text';

    const ruleSuggestion = classifyDocumentByRules({
      title: doc.title,
      originalFileName: doc.originalFileName,
      description: doc.description,
      mimeType: doc.mimeType,
      category: doc.category,
      contentSnippet: snippet,
    });

    return {
      documentId: doc._id.toString(),
      title: doc.title,
      originalFileName: doc.originalFileName,
      description: doc.description || '',
      mimeType: doc.mimeType,
      fileKind,
      fileSize: doc.fileSize,
      currentFolderPath: doc.folderPath,
      currentCategory: doc.category,
      currentDepartment: doc.department,
      ownerEmail: doc.ownerEmail,
      contentSnippet: snippet,
      ruleSuggestion,
    };
  }

  /**
   * Lưu kết quả định tuyến thư mục & phân loại từ n8n WF-01
   */
  async applyClassification(
    id: string,
    dto: {
      folderPath?: string;
      category?: string;
      department?: string;
      tags?: string[];
      organizedReason?: string;
      confidence?: number;
      needsReview?: boolean;
      classifiedBy?: string;
      triggerSource?: string;
    },
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Không có quyền cập nhật phân loại tài liệu này.');
    }

    if (dto.folderPath && dto.folderPath.trim()) {
      doc.folderPath = dto.folderPath.trim();
    }
    if (
      dto.category &&
      Object.values(DocumentCategory).includes(dto.category as DocumentCategory)
    ) {
      doc.category = dto.category as DocumentCategory;
    }
    if (
      dto.department &&
      dto.department.trim() &&
      (!doc.department ||
        ['Google Workspace', 'Google Drive', 'Chung', 'Cá Nhân'].includes(doc.department))
    ) {
      doc.department = dto.department.trim();
    }
    if (Array.isArray(dto.tags) && dto.tags.length > 0) {
      doc.tags = Array.from(new Set([...(doc.tags || []), ...dto.tags]));
    }
    const normalizedClassifiedBy =
      typeof dto.classifiedBy === 'string' && dto.classifiedBy.trim()
        ? dto.classifiedBy.trim()
        : undefined;
    doc.autoOrganizedAt = new Date();
    doc.organizedReason =
      dto.organizedReason ||
      `Định tuyến tự động (${typeof dto.confidence === 'number' ? `độ tin cậy ${dto.confidence}%` : 'n8n'})`;
    doc.metadata = {
      ...(doc.metadata || {}),
      ...(typeof dto.confidence === 'number' ? { aiConfidence: dto.confidence } : {}),
      ...(typeof dto.needsReview === 'boolean' ? { needsClassificationReview: dto.needsReview } : {}),
      ...(normalizedClassifiedBy ? { classifiedBy: normalizedClassifiedBy } : {}),
    };
    doc.markModified('metadata');
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: dto.triggerSource === 'n8n' ? 'Hệ thống tự động sắp xếp' : viewer?.email || 'DocuGuard',
      severity: dto.needsReview ? 'warning' : 'info',
      description: `Định tuyến "${doc.title}" → thư mục "${doc.folderPath}" (${doc.organizedReason})`,
    });

    return {
      documentId: doc._id.toString(),
      title: doc.title,
      folderPath: doc.folderPath,
      category: doc.category,
      department: doc.department,
      organizedReason: doc.organizedReason,
      confidence: dto.confidence ?? 90,
      needsReview: Boolean(dto.needsReview),
      classifiedBy: normalizedClassifiedBy ?? (doc.metadata?.classifiedBy as string | undefined),
    };
  }

  /**
   * Người dùng tự đổi hoặc xác nhận duyệt thư mục phân loại AI (Low-Confidence Override)
   */
  async updateFolder(
    id: string,
    body: { folderPath: string; approveReview?: boolean },
    viewer?: DocumentViewer,
  ) {
    const doc = await this.findOne(id, viewer);
    if (!canUserEditDocument(doc, viewer) && !canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException(
        'Bạn chỉ có quyền xem tài liệu này, không có quyền thay đổi hoặc duyệt thư mục.',
      );
    }

    const nextFolderPath = typeof body?.folderPath === 'string' ? body.folderPath.trim() : '';
    if (!nextFolderPath) {
      throw new BadRequestException('Vui lòng chọn thư mục hợp lệ cho tài liệu.');
    }

    const previousFolderPath = doc.folderPath || 'Tài liệu chung';
    doc.folderPath = nextFolderPath;
    doc.autoOrganizedAt = new Date();
    doc.organizedReason = body.approveReview
      ? 'Người dùng đã xác nhận phân loại AI'
      : 'Người dùng chọn thư mục thủ công';
    doc.metadata = {
      ...(doc.metadata || {}),
      needsClassificationReview: false,
      classificationApprovedBy: viewer?.email,
      classificationApprovedAt: new Date().toISOString(),
    };
    doc.markModified('metadata');
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Người dùng DocuGuard',
      severity: 'info',
      description: body.approveReview
        ? `Xác nhận phân loại AI cho "${doc.title}" → thư mục "${nextFolderPath}"`
        : `Đổi thư mục tài liệu "${doc.title}" từ "${previousFolderPath}" → "${nextFolderPath}"`,
      metadata: {
        rawAction: 'document.folder_updated',
        previousFolderPath,
        folderPath: nextFolderPath,
        approveReview: Boolean(body.approveReview),
      },
    });

    return this.enrichDocumentForViewer(doc, viewer, viewer?.role === 'admin');
  }

  /**
   * Phân loại & sắp xếp tự động 1 tài liệu vào thư mục phù hợp (được gọi khi thêm mới hoặc từ n8n)
   */
  async organizeDocument(id: string, triggerSource = 'manual', viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    if (!canUserManageDocument(doc, viewer)) {
      throw new ForbiddenException('Chỉ chủ sở hữu tài liệu hoặc quản trị viên mới được phân loại lại tài liệu này.');
    }
    const snippet = this.readSnippetSafe(doc);
    const result = await classifyDocumentSmart(
      {
        title: doc.title,
        originalFileName: doc.originalFileName,
        description: doc.description,
        mimeType: doc.mimeType,
        category: doc.category,
        contentSnippet: snippet,
      },
      true,
    );

    doc.folderPath = result.folderPath;
    doc.category = result.category;
    if (!doc.department || doc.department === 'Google Workspace' || doc.department === 'Google Drive' || doc.department === 'Chung') {
      doc.department = result.department;
    }
    doc.tags = Array.from(new Set([...(doc.tags || []), ...result.tags]));
    doc.autoOrganizedAt = new Date();
    doc.organizedReason = result.reason;
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPDATE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: triggerSource === 'n8n' ? 'Hệ thống tự động sắp xếp' : viewer?.email || 'Người dùng DocuGuard',
      severity: 'info',
      description: `Tự động sắp xếp "${doc.title}" vào thư mục "${result.folderPath}" (${result.reason})`,
    });

    return {
      documentId: String(doc._id),
      title: doc.title,
      folderPath: doc.folderPath,
      category: doc.category,
      department: doc.department,
      reason: result.reason,
    };
  }

  /**
   * Sắp xếp tự động tài liệu vào các thư mục khoa học (người dùng thường chỉ sắp xếp kho của chính mình)
   */
  async organizeAllDocuments(triggerSource = 'manual', viewer?: DocumentViewer) {
    const baseFilter: Record<string, unknown> = { status: { $ne: DocumentStatus.DELETED } };
    const scopeFilter =
      viewer && viewer.id !== 'n8n-service'
        ? buildVisibleDocumentsFilter(viewer, viewer.role === 'admin' ? 'mine' : 'mine')
        : {};
    const query =
      Object.keys(scopeFilter).length > 0 ? { $and: [baseFilter, scopeFilter] } : baseFilter;

    const docs = await this.documentModel.find(query).sort({ createdAt: -1 }).exec();

    const folderCounts: Record<string, number> = {};
    let updatedCount = 0;

    for (const doc of docs) {
      const snippet = this.readSnippetSafe(doc);
      const result = await classifyDocumentSmart(
        {
          title: doc.title,
          originalFileName: doc.originalFileName,
          description: doc.description,
          mimeType: doc.mimeType,
          category: doc.category,
          contentSnippet: snippet,
        },
        true,
      );

      const changed =
        doc.folderPath !== result.folderPath ||
        doc.category !== result.category ||
        !doc.autoOrganizedAt;

      doc.folderPath = result.folderPath;
      doc.category = result.category;
      if (
        !doc.department ||
        doc.department === 'Google Workspace' ||
        doc.department === 'Google Drive' ||
        doc.department === 'Chung' ||
        doc.department === 'Cá Nhân'
      ) {
        doc.department = result.department;
      }
      doc.tags = Array.from(new Set([...(doc.tags || []), ...result.tags]));
      doc.autoOrganizedAt = new Date();
      doc.organizedReason = result.reason;
      await doc.save();

      if (changed) updatedCount += 1;
      folderCounts[result.folderPath] = (folderCounts[result.folderPath] || 0) + 1;
    }

    await this.auditService?.logAction({
      action: AuditAction.WORKFLOW_HEALTH_SCAN,
      entityType: AuditEntityType.WORKFLOW,
      entityName: 'Tự động sắp xếp Kho tài liệu',
      actorId: viewer?.id,
      actorEmail: viewer?.email,
      actorName: triggerSource === 'n8n' ? 'Hệ thống tự động sắp xếp' : viewer?.email || 'Người dùng DocuGuard',
      severity: 'info',
      description: `Đã tự động phân loại & sắp xếp ${docs.length} tài liệu vào ${Object.keys(folderCounts).length} thư mục`,
    });

    // Đồng bộ thực thi nền lên n8n khi người dùng bấm thủ công (không vòng lặp nếu gọi từ n8n)
    if (triggerSource !== 'n8n' && viewer?.id !== 'n8n-service') {
      this.n8nClient
        .triggerAutoOrganize({
          mode: 'summary',
          triggerSource,
          ownerEmail: viewer?.email,
          totalProcessed: docs.length,
          updatedCount,
          folderCounts,
        })
        .catch(() => undefined);
    }

    return {
      totalProcessed: docs.length,
      updatedCount,
      folderCount: Object.keys(folderCounts).length,
      folderCounts,
    };
  }
}
