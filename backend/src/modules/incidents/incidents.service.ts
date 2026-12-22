import { Injectable, NotFoundException, BadRequestException, ForbiddenException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  Incident,
  IncidentDocument,
  IncidentSeverity,
  IncidentStatus,
  IncidentType,
} from '../../database/schemas/incident.schema.js';
import { Document, DocumentDocument, DocumentStatus } from '../../database/schemas/document.schema.js';
import { AuditAction, AuditEntityType } from '../../database/schemas/audit-log.schema.js';
import { AuditService } from '../audit/audit.service.js';
import { CreateIncidentDto, UpdateIncidentStatusDto } from './dto/create-incident.dto.js';
import {
  buildVisibleDocumentsFilter,
  canUserAccessDocument,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';

@Injectable()
export class IncidentsService {
  constructor(
    @InjectModel(Incident.name) private readonly incidentModel: Model<IncidentDocument>,
    @InjectModel(Document.name) private readonly documentModel: Model<DocumentDocument>,
    @Optional() private readonly auditService?: AuditService,
  ) {}

  async create(dto: CreateIncidentDto, userId?: string) {
    const incidentCode = `INC-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

    let documentObjectId: Types.ObjectId | undefined;
    if (dto.documentId) {
      if (Types.ObjectId.isValid(dto.documentId)) {
        documentObjectId = new Types.ObjectId(dto.documentId);
      }
    }

    const severityRaw = dto.severity ? String(dto.severity).toLowerCase() : 'medium';
    const severity = Object.values(IncidentSeverity).includes(severityRaw as IncidentSeverity)
      ? (severityRaw as IncidentSeverity)
      : IncidentSeverity.MEDIUM;

    const typeRaw = dto.type ? String(dto.type).toLowerCase() : 'low_health_score';
    const type = Object.values(IncidentType).includes(typeRaw as IncidentType)
      ? (typeRaw as IncidentType)
      : IncidentType.LOW_HEALTH_SCORE;

    const cleanDescription = (dto.description ?? '').trim();
    const isAutoScanAlert = (dto.title ?? '').startsWith('Cảnh báo tự động:');

    // Chặn sự cố rỗng/giả từ luồng quét tự động khi tài liệu thực tế khỏe mạnh
    if (isAutoScanAlert && (!cleanDescription || cleanDescription.endsWith(':'))) {
      return {
        skipped: true,
        reason: 'Bỏ qua cảnh báo tự động không có chi tiết bất thường',
      };
    }

    if (documentObjectId) {
      if (isAutoScanAlert && severity === IncidentSeverity.LOW) {
        const doc = await this.documentModel
          .findById(documentObjectId)
          .select('healthScore healthStatus integrityStatus isMissing')
          .exec();
        if (
          doc &&
          doc.integrityStatus === 'intact' &&
          !doc.isMissing &&
          (doc.healthScore ?? 100) >= 80
        ) {
          return {
            skipped: true,
            reason: 'Tài liệu đang đạt chuẩn an toàn, không tạo sự cố giả',
          };
        }
      }

      // Chống tạo trùng sự cố đang mở (OPEN / IN_PROGRESS) cho cùng một tài liệu
      const existingIncident = await this.incidentModel
        .findOne({
          documentId: documentObjectId,
          status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
        })
        .sort({ createdAt: -1 })
        .exec();

      if (existingIncident) {
        const severityWeight: Record<string, number> = {
          [IncidentSeverity.LOW]: 1,
          [IncidentSeverity.MEDIUM]: 2,
          [IncidentSeverity.HIGH]: 3,
          [IncidentSeverity.CRITICAL]: 4,
        };

        if ((severityWeight[severity] ?? 0) > (severityWeight[existingIncident.severity] ?? 0)) {
          existingIncident.severity = severity;
        }
        if (
          type === IncidentType.INTEGRITY_VIOLATION ||
          type === IncidentType.MISSING_FILE
        ) {
          existingIncident.type = type;
        }
        if (cleanDescription && !cleanDescription.endsWith(':')) {
          existingIncident.description = cleanDescription;
        }
        existingIncident.timeline.push({
          action: 'RE_DETECTED',
          note: `Phát hiện lại bất thường (gộp vào sự cố hiện tại): ${cleanDescription || dto.title}`,
          timestamp: new Date(),
        });
        await existingIncident.save();
        return existingIncident;
      }
    }

    const incident = await this.incidentModel.create({
      incidentCode,
      documentId: documentObjectId,
      title: dto.title,
      description: cleanDescription || dto.title,
      severity,
      type,
      status: IncidentStatus.OPEN,
      assignedTo: dto.assignedTo && Types.ObjectId.isValid(dto.assignedTo) ? new Types.ObjectId(dto.assignedTo) : undefined,
      timeline: [
        {
          action: 'CREATED',
          note: 'Sự cố được khởi tạo trên hệ thống',
          performedBy: userId && Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : undefined,
          timestamp: new Date(),
        },
      ],
    });

    await this.auditService?.logAction({
      action: AuditAction.INCIDENT_CREATED,
      entityType: AuditEntityType.INCIDENT,
      entityId: incident._id,
      entityName: incident.incidentCode,
      actorId: userId,
      actorName: 'Hệ thống DocuGuard',
      severity: severity === IncidentSeverity.CRITICAL ? 'critical' : 'warning',
      description: `Tạo sự cố ${incident.incidentCode}: ${incident.title}`,
    });

    return incident;
  }

  private async buildIncidentScopeFilter(viewer?: DocumentViewer): Promise<Record<string, unknown>> {
    if (!viewer || viewer.id === 'n8n-service') {
      return {};
    }
    const docVisFilter = buildVisibleDocumentsFilter(viewer, 'accessible');
    const visibleDocs = await this.documentModel
      .find({ status: { $ne: DocumentStatus.DELETED }, ...docVisFilter })
      .select('_id')
      .lean()
      .exec();
    const visibleIds = visibleDocs.map((d) => d._id);

    if (viewer.role === 'admin') {
      return {
        $or: [
          { documentId: { $in: visibleIds } },
          { documentId: { $exists: false } },
          { documentId: null },
        ],
      };
    }

    return { documentId: { $in: visibleIds } };
  }

  async findAll(
    query?: { severity?: string; status?: string; type?: string },
    viewer?: DocumentViewer,
  ) {
    const scopeFilter = await this.buildIncidentScopeFilter(viewer);
    const filter: Record<string, unknown> = { ...scopeFilter };
    if (query?.severity) filter.severity = query.severity;
    if (query?.status) filter.status = query.status;
    if (query?.type) filter.type = query.type;

    return this.incidentModel
      .find(filter)
      .populate('documentId', 'title originalFileName department isConfidential fileHash healthScore healthStatus healthDeductions integrityStatus uploadedBy ownerEmail visibility sharedWith')
      .populate('assignedTo', 'fullName email')
      .sort({ createdAt: -1 })
      .exec();
  }

  async findOne(id: string, viewer?: DocumentViewer) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID sự cố không hợp lệ');
    }
    const incident = await this.incidentModel
      .findById(id)
      .populate('documentId')
      .populate('assignedTo', 'fullName email')
      .exec();

    if (!incident) {
      throw new NotFoundException(`Không tìm thấy sự cố với ID ${id}`);
    }

    if (viewer && viewer.id !== 'n8n-service') {
      const doc = incident.documentId as any;
      if (doc && typeof doc === 'object' && '_id' in doc) {
        if (!canUserAccessDocument(doc, viewer, { allowAdminAudit: viewer.role === 'admin' })) {
          throw new ForbiddenException('Bạn không có quyền truy cập sự cố của tài liệu riêng tư này.');
        }
      } else if (viewer.role !== 'admin') {
        throw new ForbiddenException('Bạn không có quyền xem sự cố hệ thống này.');
      }
    }

    return incident;
  }

  async updateStatus(
    id: string,
    dto: UpdateIncidentStatusDto,
    userId?: string,
    viewer?: DocumentViewer,
  ) {
    const incident = await this.findOne(id, viewer);
    const normalizedStatus = String(dto.status).toLowerCase() as IncidentStatus;
    const validStatus = Object.values(IncidentStatus).includes(normalizedStatus)
      ? normalizedStatus
      : incident.status;

    const noteText = dto.resolutionNotes || dto.note;

    incident.status = validStatus;
    if (validStatus === IncidentStatus.RESOLVED || validStatus === IncidentStatus.CLOSED) {
      incident.resolvedAt = new Date();
      if (noteText) incident.resolutionNotes = noteText;
    } else if (noteText) {
      incident.resolutionNotes = noteText;
    }

    if (dto.assignedTo && Types.ObjectId.isValid(dto.assignedTo)) {
      incident.assignedTo = new Types.ObjectId(dto.assignedTo);
    }

    incident.timeline.push({
      action: 'STATUS_CHANGED',
      note: noteText || `Trạng thái cập nhật thành: ${validStatus}`,
      performedBy: userId && Types.ObjectId.isValid(userId) ? new Types.ObjectId(userId) : undefined,
      timestamp: new Date(),
    });

    await incident.save();

    await this.auditService?.logAction({
      action:
        validStatus === IncidentStatus.RESOLVED || validStatus === IncidentStatus.CLOSED
          ? AuditAction.INCIDENT_RESOLVED
          : AuditAction.INCIDENT_STATUS_CHANGE,
      entityType: AuditEntityType.INCIDENT,
      entityId: incident._id,
      entityName: incident.incidentCode,
      actorId: userId,
      actorEmail: viewer?.email,
      actorName: viewer?.email || 'Người dùng DocuGuard',
      severity: 'info',
      description: `Cập nhật sự cố ${incident.incidentCode} -> ${validStatus}${noteText ? `: ${noteText}` : ''}`,
    });

    return incident;
  }

  async appendN8nEvent(
    id: string,
    body: {
      action?: string;
      note?: string;
      gmailSent?: boolean;
      workflowName?: string;
      executionId?: string;
    },
  ) {
    if (!Types.ObjectId.isValid(id)) {
      throw new BadRequestException('ID sự cố không hợp lệ');
    }
    const incident = await this.incidentModel.findById(id).exec();
    if (!incident) {
      throw new NotFoundException(`Không tìm thấy sự cố với ID ${id}`);
    }

    const action = (body.action || 'N8N_ALERT_DISPATCHED').trim();
    const note =
      (body.note || '').trim() ||
      `Hệ thống tự động đã tiếp nhận cảnh báo${body.gmailSent ? ' và gửi email thông báo tới chủ sở hữu' : ''}.`;

    incident.timeline.push({
      action,
      note,
      timestamp: new Date(),
    });
    await incident.save();

    return {
      updated: true,
      incidentId: incident._id.toString(),
      incidentCode: incident.incidentCode,
      timelineCount: incident.timeline.length,
    };
  }

  async getSummary(viewer?: DocumentViewer) {
    const scopeFilter = await this.buildIncidentScopeFilter(viewer);
    const [total, open, inProgress, resolved, critical, high] = await Promise.all([
      this.incidentModel.countDocuments(scopeFilter),
      this.incidentModel.countDocuments({ ...scopeFilter, status: IncidentStatus.OPEN }),
      this.incidentModel.countDocuments({ ...scopeFilter, status: IncidentStatus.IN_PROGRESS }),
      this.incidentModel.countDocuments({ ...scopeFilter, status: IncidentStatus.RESOLVED }),
      this.incidentModel.countDocuments({ ...scopeFilter, severity: IncidentSeverity.CRITICAL }),
      this.incidentModel.countDocuments({ ...scopeFilter, severity: IncidentSeverity.HIGH }),
    ]);

    return {
      total,
      open,
      inProgress,
      resolved,
      critical,
      high,
      activeIncidents: open + inProgress,
    };
  }
}
