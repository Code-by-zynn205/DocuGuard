import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  AuditAction,
  AuditEntityType,
  AuditLog,
  AuditLogDocument,
} from '../../database/schemas/audit-log.schema.js';
import { Document, DocumentDocument, DocumentStatus } from '../../database/schemas/document.schema.js';
import {
  buildVisibleDocumentsFilter,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';

export interface LogActionParams {
  action: AuditAction | string;
  entityType: AuditEntityType | string;
  entityId?: string | Types.ObjectId;
  entityName?: string;
  actorId?: string | Types.ObjectId;
  actorName?: string;
  actorEmail?: string;
  actorRole?: string;
  severity?: 'info' | 'warning' | 'critical';
  description?: string;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditLogModel: Model<AuditLogDocument>,
    @Optional()
    @InjectModel(Document.name)
    private readonly documentModel?: Model<DocumentDocument>,
  ) {}

  private inferSeverity(action: string): 'info' | 'warning' | 'critical' {
    const upper = action.toUpperCase();
    if (
      upper.includes('TAMPER') ||
      upper.includes('VIOLATION') ||
      upper.includes('QUARANTINE') ||
      upper.includes('REJECT') ||
      upper.includes('DELETE')
    ) {
      return 'critical';
    }
    if (
      upper.includes('INCIDENT') ||
      upper.includes('RECOVER') ||
      upper.includes('EXPIR')
    ) {
      return 'warning';
    }
    return 'info';
  }

  private mapAuditLog(doc: AuditLogDocument | Record<string, any>) {
    const plain = typeof (doc as any).toObject === 'function' ? (doc as any).toObject() : doc;
    const meta = (plain.metadata ?? {}) as Record<string, unknown>;

    const rawEntityType = (meta.rawEntityType as string | undefined) ?? plain.entityType;
    const mappedEntityType = rawEntityType === 'workflow' ? 'automation' : rawEntityType;

    const resolvedEmail =
      (meta.actorEmail as string | undefined) ?? plain.userEmail ?? undefined;
    const resolvedRole = plain.userRole ?? plain.actorRole ?? undefined;

    return {
      _id: String(plain._id),
      action: (meta.rawAction as string | undefined) ?? plain.action,
      entityType: mappedEntityType,
      entityId: plain.entityId ? String(plain.entityId) : undefined,
      entityName:
        (meta.entityName as string | undefined) ??
        (meta.title as string | undefined) ??
        undefined,
      actorId: plain.userId ? String(plain.userId) : plain.actorId ? String(plain.actorId) : undefined,
      actorName:
        (meta.actorName as string | undefined) ??
        plain.actorName ??
        plain.userEmail ??
        'Hệ thống DocuGuard',
      actorEmail: resolvedEmail,
      actorRole: resolvedRole,
      userEmail: resolvedEmail,
      userRole: resolvedRole,
      status: plain.status === 'failure' ? 'failure' : 'success',
      severity:
        (meta.severity as 'info' | 'warning' | 'critical' | undefined) ??
        this.inferSeverity(String(plain.action || '')),
      description:
        (meta.description as string | undefined) ?? plain.details ?? undefined,
      details: (meta.description as string | undefined) ?? plain.details,
      metadata: meta,
      ipAddress: plain.ipAddress,
      createdAt: plain.createdAt ? new Date(plain.createdAt).toISOString() : new Date().toISOString(),
    };
  }

  async logAction(params: LogActionParams): Promise<void> {
    try {
      const userObjectId =
        params.actorId && Types.ObjectId.isValid(String(params.actorId))
          ? new Types.ObjectId(String(params.actorId))
          : undefined;

      const validAction = Object.values(AuditAction).includes(params.action as AuditAction)
        ? (params.action as AuditAction)
        : AuditAction.WORKFLOW_HEALTH_SCAN;

      const validEntityType = Object.values(AuditEntityType).includes(
        params.entityType as AuditEntityType,
      )
        ? (params.entityType as AuditEntityType)
        : AuditEntityType.SYSTEM;

      const entityIdStr = params.entityId ? String(params.entityId) : 'system';

      await this.auditLogModel.create({
        action: validAction,
        entityType: validEntityType,
        entityId: entityIdStr,
        userId: userObjectId,
        userEmail: params.actorEmail,
        userRole: params.actorRole || 'system',
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        status: 'success',
        metadata: {
          ...(params.metadata ?? {}),
          rawAction: params.action,
          rawEntityType: String(params.entityType),
          actorName: params.actorName || 'Hệ thống DocuGuard',
          ...(params.description ? { description: params.description } : {}),
          ...(params.entityName ? { entityName: params.entityName } : {}),
          ...(params.actorEmail ? { actorEmail: params.actorEmail } : {}),
          ...(params.severity ? { severity: params.severity } : {}),
        },
      });
    } catch (error: any) {
      this.logger.warn(`Không thể ghi audit log (${params.action}): ${error?.message}`);
    }
  }

  async findAll(
    filters?: {
      entityType?: string;
      action?: string;
      search?: string;
      limit?: number;
    },
    viewer?: DocumentViewer,
  ) {
    const andClauses: Record<string, unknown>[] = [];

    if (viewer && viewer.id !== 'n8n-service' && viewer.role !== 'admin') {
      const docVisFilter = buildVisibleDocumentsFilter(viewer, 'accessible');
      const visibleDocs = this.documentModel
        ? await this.documentModel
            .find({ status: { $ne: DocumentStatus.DELETED }, ...docVisFilter })
            .select('_id')
            .lean()
            .exec()
        : [];
      const visibleDocIds = visibleDocs.map((d) => String(d._id));

      const viewerClauses: Record<string, unknown>[] = [];
      if (viewer.id && Types.ObjectId.isValid(viewer.id)) {
        viewerClauses.push({ userId: new Types.ObjectId(viewer.id) });
      }
      if (viewer.email) {
        const normalized = viewer.email.trim().toLowerCase();
        viewerClauses.push({ userEmail: normalized });
        viewerClauses.push({ 'metadata.actorEmail': normalized });
        // Chỉ trả các log targetEmail cho entity không phải tài liệu (vd: đổi vai trò tài khoản).
        // Log tài liệu bị thu hồi chia sẻ sẽ không lộ tên tài liệu private vì entityId không còn trong visibleDocIds.
        viewerClauses.push({
          'metadata.targetEmail': normalized,
          entityType: { $ne: AuditEntityType.DOCUMENT },
        });
      }
      if (visibleDocIds.length > 0) {
        viewerClauses.push({ entityId: { $in: visibleDocIds } });
      }

      andClauses.push(
        viewerClauses.length > 0 ? { $or: viewerClauses } : { _id: { $exists: false } },
      );
    }

    if (filters?.entityType && filters.entityType !== 'all') {
      if (filters.entityType === 'automation') {
        andClauses.push({ entityType: { $in: ['automation', 'workflow'] } });
      } else {
        andClauses.push({ entityType: filters.entityType });
      }
    }

    if (filters?.action && filters.action !== 'all') {
      andClauses.push({ action: filters.action });
    }

    if (filters?.search && filters.search.trim()) {
      const regex = new RegExp(filters.search.trim(), 'i');
      andClauses.push({
        $or: [
          { action: regex },
          { userEmail: regex },
          { 'metadata.actorName': regex },
          { 'metadata.description': regex },
          { 'metadata.entityName': regex },
        ],
      });
    }

    const query =
      andClauses.length === 1
        ? andClauses[0]
        : andClauses.length > 1
          ? { $and: andClauses }
          : {};
    const limit = Math.min(Math.max(Number(filters?.limit) || 100, 1), 500);
    const logs = await this.auditLogModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();

    return logs.map((log) => this.mapAuditLog(log));
  }

  async findRecent(limit = 10, viewer?: DocumentViewer) {
    return this.findAll({ limit }, viewer);
  }

  async findByEntity(entityType: string, entityId: string) {
    const normalizedId = entityId?.trim();
    if (!normalizedId || normalizedId === 'undefined' || normalizedId === 'null') {
      return [];
    }

    const query: Record<string, unknown> = {
      entityType: entityType === 'automation' ? { $in: ['automation', 'workflow'] } : entityType,
      entityId: normalizedId,
    };
    const logs = await this.auditLogModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();

    return logs.map((log) => this.mapAuditLog(log));
  }
}
