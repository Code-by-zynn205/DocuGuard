import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Document, DocumentDocument, DocumentStatus, HealthStatus } from '../../database/schemas/document.schema.js';
import { Incident, IncidentDocument, IncidentStatus } from '../../database/schemas/incident.schema.js';
import {
  buildVisibleDocumentsFilter,
  type DocumentViewer,
} from '../documents/document-visibility.util.js';

@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Document.name) private readonly documentModel: Model<DocumentDocument>,
    @InjectModel(Incident.name) private readonly incidentModel: Model<IncidentDocument>,
  ) {}

  async getStats(viewer?: DocumentViewer) {
    const visibilityFilter = buildVisibleDocumentsFilter(viewer);
    const activeBaseFilter: Record<string, unknown> = {
      status: { $ne: DocumentStatus.DELETED },
      ...visibilityFilter,
    };

    const totalDocuments = await this.documentModel.countDocuments(activeBaseFilter);

    // Điểm sức khỏe trung bình (chỉ tính trên các tài liệu người dùng được phép thấy)
    const healthAggregate = await this.documentModel.aggregate([
      { $match: activeBaseFilter },
      { $group: { _id: null, avgScore: { $avg: '$healthScore' } } },
    ]);
    const averageHealthScore = healthAggregate.length > 0 ? Math.round(healthAggregate[0].avgScore) : 100;

    // Lọc sự cố theo tập tài liệu người dùng có quyền truy cập (người dùng thường KHÔNG thấy sự cố hệ thống không gắn tài liệu của họ)
    let incidentScopeFilter: Record<string, unknown> = {};
    if (viewer && viewer.id !== 'n8n-service' && Object.keys(visibilityFilter).length > 0) {
      const visibleDocs = await this.documentModel
        .find(activeBaseFilter)
        .select('_id')
        .lean()
        .exec();
      const visibleIds = visibleDocs.map((d) => d._id);
      incidentScopeFilter =
        viewer.role === 'admin'
          ? {
              $or: [
                { documentId: { $in: visibleIds } },
                { documentId: { $exists: false } },
                { documentId: null },
              ],
            }
          : { documentId: { $in: visibleIds } };
    }

    const activeIncidents = await this.incidentModel.countDocuments({
      status: { $in: [IncidentStatus.OPEN, IncidentStatus.IN_PROGRESS] },
      ...incidentScopeFilter,
    });

    // Tài liệu sắp hết hạn hoặc đã hết hạn
    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
    const expiringSoonCount = await this.documentModel.countDocuments({
      status: DocumentStatus.ACTIVE,
      expiresAt: { $lte: thirtyDaysFromNow },
      ...visibilityFilter,
    });

    // Risk Radar: Top 5 tài liệu có điểm sức khỏe thấp nhất trong phạm vi truy cập
    const riskRadarDocs = await this.documentModel
      .find(activeBaseFilter)
      .sort({ healthScore: 1 })
      .limit(5)
      .select('title originalFileName department healthScore healthStatus integrityStatus category expiresAt healthDeductions')
      .exec();

    const riskRadar = riskRadarDocs.map((doc) => ({
      _id: doc._id.toString(),
      documentId: doc._id.toString(),
      title: doc.title,
      originalFileName: doc.originalFileName,
      department: doc.department,
      healthScore: doc.healthScore,
      healthStatus: doc.healthStatus,
      integrityStatus: doc.integrityStatus,
      category: doc.category,
      expiresAt: doc.expiresAt,
      primaryRiskReason:
        doc.healthDeductions?.[0]?.reason ||
        (doc.integrityStatus === 'tampered'
          ? 'Sai lệch mã băm SHA-256 (Phát hiện chỉnh sửa trái phép)'
          : doc.healthScore < 50
            ? 'Điểm sức khỏe ở mức nguy hiểm'
            : doc.healthScore < 80
              ? 'Cần kiểm tra và bổ sung hồ sơ'
              : 'Đang theo dõi định kỳ'),
    }));

    // Thống kê theo trạng thái sức khỏe
    const [healthyCount, warningCount, criticalCount] = await Promise.all([
      this.documentModel.countDocuments({ ...activeBaseFilter, healthStatus: HealthStatus.HEALTHY }),
      this.documentModel.countDocuments({ ...activeBaseFilter, healthStatus: HealthStatus.WARNING }),
      this.documentModel.countDocuments({ ...activeBaseFilter, healthStatus: HealthStatus.CRITICAL }),
    ]);

    // Các sự cố mới nhất trong phạm vi truy cập
    const recentIncidents = await this.incidentModel
      .find(incidentScopeFilter)
      .sort({ createdAt: -1 })
      .limit(5)
      .populate('documentId', 'title')
      .exec();

    return {
      totalDocuments,
      averageHealthScore,
      overallHealthScore: averageHealthScore,
      activeIncidents,
      openIncidents: activeIncidents,
      expiringSoonCount,
      expiringDocuments: expiringSoonCount,
      healthyDocuments: healthyCount,
      warningDocuments: warningCount,
      criticalDocuments: criticalCount,
      healthOverview: {
        healthy: healthyCount,
        warning: warningCount,
        critical: criticalCount,
      },
      riskRadar,
      recentIncidents,
    };
  }
}
