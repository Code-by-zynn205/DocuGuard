import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Document,
  DocumentDocument,
  DocumentCategory,
  DocumentStatus,
  HealthStatus,
  IntegrityStatus,
  HealthDeduction,
} from '../../database/schemas/document.schema.js';
import { DocumentVersion, DocumentVersionDocument } from '../../database/schemas/document-version.schema.js';
import { Incident, IncidentDocument, IncidentSeverity, IncidentStatus, IncidentType } from '../../database/schemas/incident.schema.js';
import { Recovery, RecoveryDocument, RecoveryStatus } from '../../database/schemas/recovery.schema.js';
import { AuditAction, AuditEntityType } from '../../database/schemas/audit-log.schema.js';
import { appConfig } from '../../config/app.config.js';
import { N8nClient } from '../../integrations/n8n/n8n.client.js';
import { AuditService } from '../audit/audit.service.js';
import { GoogleWorkspaceService } from '../google/google-workspace.service.js';
import { CreateDocumentDto, UpdateDocumentHealthDto } from './dto/create-document.dto.js';
import {
  classifyDocumentByRules,
  classifyDocumentSmart,
} from './document-organizer.util.js';
import {
  buildVisibleDocumentsFilter,
  canUserAccessDocument,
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
    private readonly n8nClient: N8nClient,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly googleWorkspace?: GoogleWorkspaceService,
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

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_UPLOAD,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorName: 'Quản trị viên DocuGuard',
      severity: 'info',
      description: `Tải lên tài liệu mới "${doc.title}" (${doc.department})`,
    });

    return doc;
  }

  async findAll(
    query?: { category?: string; status?: string; search?: string },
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

    const visibilityFilter = buildVisibleDocumentsFilter(viewer);
    const mergedFilter =
      Object.keys(visibilityFilter).length > 0
        ? { $and: [filter, visibilityFilter] }
        : filter;

    return this.documentModel.find(mergedFilter).sort({ createdAt: -1 }).exec();
  }

  async findOne(id: string, viewer?: DocumentViewer) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID tài liệu không hợp lệ');
    }
    const doc = await this.documentModel.findById(id).exec();
    if (!doc) {
      throw new NotFoundException(`Không tìm thấy tài liệu có ID ${id}`);
    }
    if (!canUserAccessDocument(doc, viewer)) {
      throw new ForbiddenException(
        'Bạn không có quyền truy cập tài liệu riêng tư hoặc tài liệu tối mật này.',
      );
    }
    return doc;
  }

  async verifyIntegrity(id: string) {
    const doc = await this.findOne(id);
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

      // Tự động tạo Incident
      const incidentCode = `INC-${Date.now().toString().slice(-6)}`;
      await this.incidentModel.create({
        incidentCode,
        documentId: doc._id,
        title: `Tệp tài liệu bị thất lạc: ${doc.title}`,
        severity: IncidentSeverity.CRITICAL,
        type: IncidentType.MISSING_FILE,
        status: IncidentStatus.OPEN,
        description: `Không tìm thấy file lưu trữ tại đường dẫn ${doc.filePath}`,
        timeline: [
          {
            action: 'CREATED',
            note: 'Phát hiện sự cố khi kiểm tra tính toàn vẹn vật lý của tệp',
            timestamp: new Date(),
          },
        ],
      });

      return {
        intact: false,
        error: 'Tệp không tồn tại trong thư mục lưu trữ',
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

      // Tự động tạo sự cố nghiêm trọng (Incident)
      const incidentCode = `INC-${Date.now().toString().slice(-6)}`;
      const incident = await this.incidentModel.create({
        incidentCode,
        documentId: doc._id,
        title: `Phát hiện tệp bị chỉnh sửa trái phép: ${doc.title}`,
        severity: IncidentSeverity.CRITICAL,
        type: IncidentType.INTEGRITY_VIOLATION,
        status: IncidentStatus.OPEN,
        description: `Mã băm thực tế (${currentHash}) không khớp với mã băm ban đầu (${doc.fileHash})`,
        timeline: [
          {
            action: 'CREATED',
            note: 'Phát hiện xâm phạm toàn vẹn dữ liệu từ File Integrity Watcher',
            timestamp: new Date(),
          },
        ],
      });

      // Bắn webhook sang n8n tự động hóa xử lý sự cố
      this.n8nClient.triggerIncidentWorkflow({
        incidentId: incident._id.toString(),
        documentId: doc._id.toString(),
        title: doc.title,
        expectedHash: doc.fileHash,
        actualHash: currentHash,
      }).catch((err) => {
        this.logger.warn(`Không thể trigger n8n incident workflow: ${err.message}`);
      });

      return {
        intact: false,
        message: 'CẢNH BÁO: Tài liệu đã bị thay đổi trái phép hoặc tệp bị hỏng!',
        expectedHash: doc.fileHash,
        actualHash: currentHash,
        incidentCreated: incidentCode,
        document: doc,
      };
    }
  }

  async recover(id: string, reason?: string, userId?: string) {
    const doc = await this.findOne(id);

    const localBackupPath = fs.existsSync(doc.backupFilePath)
      ? doc.backupFilePath
      : path.resolve(this.backupDir, path.basename(doc.backupFilePath || ''));

    let backupHash = doc.backupHash || doc.fileHash;
    let restoredSize = doc.fileSize;

    if (fs.existsSync(localBackupPath)) {
      const backupBuffer = fs.readFileSync(localBackupPath);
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
        `Không tìm thấy file backup vật lý (${localBackupPath}), khôi phục trạng thái bản ghi seeded cho ${doc.title}`,
      );
    }

    doc.fileHash = backupHash;
    doc.fileSize = restoredSize;
    doc.integrityStatus = IntegrityStatus.INTACT;
    doc.isMissing = false;

    // Tính lại điểm sức khỏe sau khôi phục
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

    // Tự động đóng các sự cố liên quan đến vi phạm toàn vẹn của tài liệu này
    await this.incidentModel.updateMany(
      {
        documentId: doc._id,
        status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
      },
      {
        $set: {
          status: IncidentStatus.RESOLVED,
          resolvedAt: new Date(),
          resolutionNotes: `Đã tự động khôi phục an toàn (Safe Recovery) từ bản sao lưu ${path.basename(doc.backupFilePath || 'backup')}`,
        },
        $push: {
          timeline: {
            action: 'RECOVERED',
            note: reason || 'Khôi phục an toàn thành công từ Safe Recovery 1-click',
            timestamp: new Date(),
          },
        },
      },
    );

    // Ghi nhật ký vào bảng Recovery
    const defaultUserId = userId ? new Types.ObjectId(userId) : doc.uploadedBy || new Types.ObjectId();
    const recovery = await this.recoveryModel.create({
      documentId: doc._id,
      status: RecoveryStatus.COMPLETED,
      reason: reason || 'Khôi phục an toàn 1-click sau khi phát hiện toàn vẹn dữ liệu bị xâm phạm',
      sourceBackupPath: doc.backupFilePath,
      sourceBackupHash: backupHash,
      isConfidentialDocument: doc.isConfidential,
      requestedBy: defaultUserId,
      restoredAt: new Date(),
    });

    const recoveryCode = `RCV-${recovery._id.toString().slice(-6).toUpperCase()}`;

    await this.auditService?.logAction({
      action: AuditAction.RECOVERY_EXECUTED,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorId: userId,
      actorName: 'Quản trị viên DocuGuard',
      severity: 'info',
      description: `Khôi phục an toàn tài liệu "${doc.title}" (${recoveryCode})`,
    });

    return {
      success: true,
      recoveryCode,
      message: 'Khôi phục tài liệu thành công từ bản sao lưu an toàn!',
      document: doc,
      recovery,
    };
  }

  async updateHealth(id: string, dto: UpdateDocumentHealthDto) {
    const doc = await this.findOne(id);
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
      await this.auditService?.logAction({
        action: AuditAction.DOCUMENT_TAMPER_DETECTED,
        entityType: AuditEntityType.DOCUMENT,
        entityId: doc._id,
        entityName: doc.title,
        actorName: 'Quản trị viên DocuGuard',
        severity: 'critical',
        description: `Cách ly tài liệu "${doc.title}" do nghi ngờ giả mạo / sai lệch toàn vẹn`,
      });

      this.n8nClient
        .triggerIncidentWorkflow({
          documentId: doc._id.toString(),
          title: `Cảnh báo cách ly tài liệu: ${doc.title}`,
          description: `Tài liệu "${doc.title}" đã được chuyển sang trạng thái cách ly kiểm dịch (Quarantined).`,
          severity: 'critical',
          ownerEmail: doc.ownerEmail,
        })
        .catch((err) => {
          this.logger.warn(`Không thể trigger n8n incident workflow khi cách ly: ${err?.message}`);
        });
    }

    return doc;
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
    const changes: string[] = [];
    let alertTriggered = false;
    let incidentCode: string | undefined;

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
    if (typeof dto.isConfidential === 'boolean') {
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
      const shouldReseal = Boolean(dto.resealBaseline) && actorRole === 'admin';
      const contentChanged = newHash !== baselineHash;

      fs.writeFileSync(targetPath, buffer);
      doc.filePath = targetPath;
      doc.backupFilePath = backupPath;
      doc.fileSize = buffer.length;
      doc.lastIntegrityCheckAt = new Date();

      if (shouldReseal || !contentChanged) {
        if (shouldReseal) {
          fs.writeFileSync(backupPath, buffer);
          doc.backupHash = newHash;
          doc.currentVersion = (doc.currentVersion || 1) + 1;
          changes.push(`niêm phong lại bản gốc v${doc.currentVersion}`);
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
        // Nội dung thay đổi so với bản gốc SHA-256 → KÍCH HOẠT CẢNH BÁO TOÀN VẸN NGAY LẬP TỨC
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
        changes.push('thay đổi nội dung (lệch SHA-256 so với bản gốc)');

        incidentCode = `INC-${Date.now().toString().slice(-6)}`;
        const incident = await this.incidentModel.create({
          incidentCode,
          documentId: doc._id,
          title: `Cảnh báo chỉnh sửa tài liệu (lệch SHA-256): ${doc.title}`,
          severity: IncidentSeverity.CRITICAL,
          type: IncidentType.INTEGRITY_VIOLATION,
          status: IncidentStatus.OPEN,
          description: `Tài khoản ${actorEmail || 'unknown'} đã thay đổi nội dung tệp "${doc.originalFileName}". SHA-256 bản gốc (${baselineHash.slice(0, 16)}...) ≠ SHA-256 hiện tại (${newHash.slice(0, 16)}...). Bản sao lưu sạch vẫn được giữ an toàn để khôi phục 1-Click.`,
          timeline: [
            {
              action: 'CREATED',
              note: `Phát hiện thay đổi nội dung SHA-256 bởi ${actorEmail || 'operator'}`,
              timestamp: new Date(),
            },
          ],
        });
        alertTriggered = true;

        await this.auditService?.logAction({
          action: AuditAction.DOCUMENT_TAMPER_DETECTED,
          entityType: AuditEntityType.DOCUMENT,
          entityId: doc._id,
          entityName: doc.title,
          actorName: actorEmail || 'Quản trị viên DocuGuard',
          severity: 'critical',
          description: `Phát hiện thay đổi nội dung "${doc.title}" làm lệch SHA-256 — đã lập sự cố ${incidentCode}`,
        });

        // Kích hoạt n8n Incident Workflow (không chặn luồng)
        this.n8nClient
          .triggerIncidentWorkflow({
            incidentId: incident._id.toString(),
            documentId: doc._id.toString(),
            title: doc.title,
            expectedHash: baselineHash,
            actualHash: newHash,
            actorEmail,
          })
          .catch((err) => {
            this.logger.warn(`Không thể trigger n8n incident workflow: ${err?.message}`);
          });

        // Gửi cảnh báo Gmail trực tiếp cho Admin
        const alertRecipient = appConfig.adminEmails[0] || doc.ownerEmail;
        if (alertRecipient && this.googleWorkspace) {
          this.googleWorkspace
            .sendGmail({
              toEmail: alertRecipient,
              subject: `[DocuGuard CẢNH BÁO SHA-256] Tài liệu "${doc.title}" vừa bị chỉnh sửa (${incidentCode})`,
              htmlBody: `
                <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;border:1px solid #fecdd3;border-radius:12px;padding:24px;background:#fff1f2;color:#1e293b;">
                  <h2 style="margin-top:0;color:#be123c;">🚨 Cảnh báo thay đổi toàn vẹn SHA-256</h2>
                  <p>Hệ thống <b>DocuGuard Integrity Watch</b> phát hiện tệp tài liệu vừa bị chỉnh sửa nội dung:</p>
                  <ul>
                    <li><b>Tài liệu:</b> ${doc.title} (${doc.originalFileName})</li>
                    <li><b>Mã sự cố:</b> ${incidentCode}</li>
                    <li><b>Người thực hiện:</b> ${actorEmail || 'Không xác định'}</li>
                    <li><b>SHA-256 bản gốc:</b> <code>${baselineHash}</code></li>
                    <li><b>SHA-256 hiện tại:</b> <code style="color:#be123c;">${newHash}</code></li>
                  </ul>
                  <p>Bản sao lưu sạch ban đầu vẫn được bảo vệ. Bạn có thể xem sự cố hoặc khôi phục 1-Click ngay tại:</p>
                  <p>
                    <a href="${appConfig.frontendOrigin}/incidents" style="display:inline-block;padding:10px 18px;background:#be123c;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Mở Trung tâm Sự cố</a>
                    &nbsp;
                    <a href="${appConfig.frontendOrigin}/recovery" style="display:inline-block;padding:10px 18px;background:#0284c7;color:#fff;text-decoration:none;border-radius:8px;font-weight:bold;">Khôi phục Safe Recovery</a>
                  </p>
                </div>
              `,
            })
            .catch((err) => {
              this.logger.warn(`Không thể gửi Gmail cảnh báo sửa tài liệu: ${err?.message}`);
            });
        }
      }
    }

    await doc.save();

    if (!alertTriggered) {
      await this.auditService?.logAction({
        action: AuditAction.DOCUMENT_UPDATE,
        entityType: AuditEntityType.DOCUMENT,
        entityId: doc._id,
        entityName: doc.title,
        actorName: actorEmail || 'Quản trị viên DocuGuard',
        severity: 'info',
        description: `Cập nhật tài liệu "${doc.title}" (${changes.join(', ') || 'metadata'})`,
      });
    }

    return {
      ...doc.toObject(),
      alertTriggered,
      incidentCode,
    };
  }

  async softDelete(id: string, actorEmail?: string, viewer?: DocumentViewer) {
    const doc = await this.findOne(id, viewer);
    doc.status = DocumentStatus.DELETED;
    await doc.save();

    await this.auditService?.logAction({
      action: AuditAction.DOCUMENT_DELETE,
      entityType: AuditEntityType.DOCUMENT,
      entityId: doc._id,
      entityName: doc.title,
      actorName: actorEmail || 'Quản trị viên DocuGuard',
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
    const mime = (doc.mimeType || '').toLowerCase();
    const isTextLike =
      mime.startsWith('text/') ||
      mime.includes('json') ||
      /\.(txt|md|csv|json)$/i.test(doc.originalFileName || '');
    if (!isTextLike) return '';

    const candidates = [
      doc.filePath,
      path.resolve(this.storageDir, path.basename(doc.filePath || '')),
    ].filter((p): p is string => Boolean(p));

    const localPath = candidates.find((p) => fs.existsSync(p));
    if (!localPath) return '';

    try {
      return fs.readFileSync(localPath, 'utf-8').slice(0, 800);
    } catch {
      return '';
    }
  }

  /**
   * Phân loại & sắp xếp tự động 1 tài liệu vào thư mục phù hợp (được gọi khi thêm mới hoặc từ n8n)
   */
  async organizeDocument(id: string, triggerSource = 'manual') {
    const doc = await this.findOne(id);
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
      actorName: triggerSource === 'n8n' ? 'Hệ thống tự động sắp xếp' : 'Quản trị viên DocuGuard',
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
   * Sắp xếp tự động toàn bộ tài liệu hiện có trong Kho tài liệu vào các thư mục khoa học
   */
  async organizeAllDocuments(triggerSource = 'manual') {
    const docs = await this.documentModel
      .find({ status: { $ne: DocumentStatus.DELETED } })
      .sort({ createdAt: -1 })
      .exec();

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
      actorName: triggerSource === 'n8n' ? 'Hệ thống tự động sắp xếp' : 'Quản trị viên DocuGuard',
      severity: 'info',
      description: `Đã tự động phân loại & sắp xếp ${docs.length} tài liệu vào ${Object.keys(folderCounts).length} thư mục`,
    });

    return {
      totalProcessed: docs.length,
      updatedCount,
      folderCount: Object.keys(folderCounts).length,
      folderCounts,
    };
  }
}
