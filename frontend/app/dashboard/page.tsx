'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  DatabaseBackup,
  FileCheck2,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/Skeleton';
import { ROUTES } from '@/constants';
import { useApi } from '@/hooks/useApi';
import { apiClient, normalizeApiError } from '@/lib/api';
import { DOCUGUARD_SYNC_EVENT, emitDataSync } from '@/lib/auth';
import type {
  AuditLog,
  DashboardSummary,
  Document,
  Incident,
  RecoveryPoint,
} from '@/types';

interface TrendDayPoint {
  day: string;
  dateLabel: string;
  dateKey: string;
  scans: number;
  risks: number;
  avgScore: number;
}

const WEEKDAY_VI = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

type RawDashboardStats = DashboardSummary & {
  averageHealthScore?: number;
  activeIncidents?: number;
  recentIncidents?: Incident[];
};

function formatDateTime(value?: string): string {
  if (!value) return 'Chưa có dữ liệu';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatRelativeTime(value?: string): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export default function DashboardPage() {
  const [hoveredDay, setHoveredDay] = useState<TrendDayPoint | null>(null);
  const [scanning, setScanning] = useState(false);
  const [actionMessage, setActionMessage] = useState<{
    type: 'success' | 'info' | 'error';
    text: string;
  } | null>(null);

  const {
    data: stats,
    loading: statsLoading,
    isRefreshing: statsRefreshing,
    refetch: refetchStats,
  } = useApi<RawDashboardStats>('/dashboard/stats');

  const {
    data: documents,
    loading: docsLoading,
    isRefreshing: docsRefreshing,
    refetch: refetchDocs,
  } = useApi<Document[]>('/documents');

  const {
    data: incidents,
    loading: incidentsLoading,
    isRefreshing: incidentsRefreshing,
    refetch: refetchIncidents,
  } = useApi<Incident[]>('/incidents');

  const {
    data: recoveries,
    loading: recoveriesLoading,
    isRefreshing: recoveriesRefreshing,
    refetch: refetchRecoveries,
  } = useApi<RecoveryPoint[]>('/recovery');

  const {
    data: auditLogs,
    loading: auditLoading,
    isRefreshing: auditRefreshing,
    refetch: refetchAudits,
  } = useApi<AuditLog[]>('/audit-logs');

  const isRefreshingAny =
    statsRefreshing ||
    docsRefreshing ||
    incidentsRefreshing ||
    recoveriesRefreshing ||
    auditRefreshing;

  useEffect(() => {
    const handleSync = () => {
      void Promise.all([
        refetchStats(),
        refetchDocs(),
        refetchIncidents(),
        refetchRecoveries(),
        refetchAudits(),
      ]);
    };

    window.addEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
    return () => {
      window.removeEventListener(DOCUGUARD_SYNC_EVENT, handleSync);
    };
  }, [
    refetchStats,
    refetchDocs,
    refetchIncidents,
    refetchRecoveries,
    refetchAudits,
  ]);

  const totalProtectedDocs =
    stats?.totalDocuments ?? documents?.length ?? 0;

  const healthScorePercent =
    stats?.overallHealthScore ?? stats?.averageHealthScore ?? 0;

  const openIncidentsList = useMemo(
    () =>
      (incidents ?? []).filter(
        (inc) => inc.status === 'open' || inc.status === 'in_progress',
      ),
    [incidents],
  );

  const openIncidentsCount =
    stats?.openIncidents ?? stats?.activeIncidents ?? openIncidentsList.length;

  const criticalAndRecentIncidents = useMemo(() => {
    const list = incidents ?? stats?.recentIncidents ?? [];
    const severityOrder: Record<string, number> = {
      critical: 0,
      high: 1,
      medium: 2,
      low: 3,
    };
    return [...list]
      .sort(
        (a, b) =>
          (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9),
      )
      .slice(0, 5);
  }, [incidents, stats]);

  const latestSafeBackup = useMemo(() => {
    const completed = (recoveries ?? []).filter(
      (item) => item.status === 'completed',
    );
    const sorted = [...(completed.length > 0 ? completed : recoveries ?? [])].sort(
      (a, b) =>
        new Date(b.restoredAt ?? b.createdAt).getTime() -
        new Date(a.restoredAt ?? a.createdAt).getTime(),
    );
    return sorted[0] ?? null;
  }, [recoveries]);

  // Tính toán thống kê 7 ngày gần nhất hoàn toàn từ dữ liệu thật (documents, auditLogs, incidents)
  const sevenDayTrend = useMemo<TrendDayPoint[]>(() => {
    const today = new Date();
    const buckets: TrendDayPoint[] = [];

    for (let offset = 6; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - offset);
      const dateKey = toLocalDateKey(d);
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      buckets.push({
        day: WEEKDAY_VI[d.getDay()],
        dateLabel: `${dd}/${mm}`,
        dateKey,
        scans: 0,
        risks: 0,
        avgScore: healthScorePercent,
      });
    }

    const byKey = new Map(buckets.map((b) => [b.dateKey, b]));

    for (const log of auditLogs ?? []) {
      const dt = new Date(log.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const bucket = byKey.get(toLocalDateKey(dt));
      if (bucket) bucket.scans += 1;
    }

    for (const doc of documents ?? []) {
      const rawDate = doc.lastHealthScanAt ?? doc.updatedAt ?? doc.createdAt;
      if (!rawDate) continue;
      const dt = new Date(rawDate);
      if (Number.isNaN(dt.getTime())) continue;
      const bucket = byKey.get(toLocalDateKey(dt));
      if (bucket) bucket.scans += 1;
    }

    for (const inc of incidents ?? []) {
      const dt = new Date(inc.createdAt);
      if (Number.isNaN(dt.getTime())) continue;
      const bucket = byKey.get(toLocalDateKey(dt));
      if (bucket) bucket.risks += 1;
    }

    return buckets;
  }, [auditLogs, documents, incidents, healthScorePercent]);

  const totalSevenDayEvents = useMemo(
    () => sevenDayTrend.reduce((sum, p) => sum + p.scans, 0),
    [sevenDayTrend],
  );

  const [startedAt] = useState(Date.now);
  const docsAddedLast7Days = useMemo(() => {
    const cutoff = startedAt - 7 * 24 * 60 * 60 * 1000;
    return (documents ?? []).filter((doc) => {
      const t = new Date(doc.createdAt).getTime();
      return !Number.isNaN(t) && t >= cutoff;
    }).length;
  }, [documents, startedAt]);

  const maxScans = useMemo(
    () => Math.max(...sevenDayTrend.map((d) => d.scans), 1),
    [sevenDayTrend],
  );

  const maxRisks = useMemo(
    () => Math.max(...sevenDayTrend.map((d) => d.risks), 1),
    [sevenDayTrend],
  );

  const healthTone =
    healthScorePercent >= 80
      ? 'emerald'
      : healthScorePercent >= 60
        ? 'amber'
        : 'rose';

  const handleRefreshAll = async () => {
    setActionMessage(null);
    await Promise.all([
      refetchStats(),
      refetchDocs(),
      refetchIncidents(),
      refetchRecoveries(),
      refetchAudits(),
    ]);
    setActionMessage({
      type: 'info',
      text: 'Đã làm mới toàn bộ dữ liệu giám sát từ hệ thống.',
    });
  };

  const handleRunHealthScan = async () => {
    setScanning(true);
    setActionMessage(null);
    try {
      await apiClient.post('/health-scanner/scan', { triggerSource: 'manual' });
      emitDataSync('health-scan');
      await Promise.all([
        refetchStats(),
        refetchDocs(),
        refetchIncidents(),
        refetchRecoveries(),
        refetchAudits(),
      ]);
      setActionMessage({
        type: 'success',
        text: 'Đã kích hoạt quét sức khỏe & kiểm tra toàn vẹn SHA-256 cho toàn bộ kho tài liệu.',
      });
    } catch (err) {
      setActionMessage({
        type: 'error',
        text: normalizeApiError(err),
      });
    } finally {
      setScanning(false);
    }
  };

  const auditColumns: DataTableColumn<AuditLog>[] = [
    {
      key: 'action',
      header: 'Hành động',
      render: (log) => (
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold text-brand-text">
            {log.action}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary line-clamp-1">
            {log.description ?? log.entityName ?? log.entityId}
          </p>
        </div>
      ),
    },
    {
      key: 'entityType',
      header: 'Đối tượng',
      render: (log) => (
        <div className="text-xs">
          <span className="font-medium capitalize text-ink">
            {log.entityType}
          </span>
          <p className="font-mono text-[11px] text-ink-muted">
            {log.entityId}
          </p>
        </div>
      ),
    },
    {
      key: 'userEmail',
      header: 'Tác nhân / IP',
      render: (log) => (
        <div className="text-xs">
          <p className="font-medium text-ink">
            {log.userEmail || log.actorEmail || log.actorName || 'Hệ thống'}
          </p>
          <p className="font-mono text-[11px] text-ink-muted">
            {log.ipAddress || '—'}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Kết quả',
      render: (log) => (
        <Badge status={log.status} showDot />
      ),
    },
    {
      key: 'createdAt',
      header: 'Thời gian',
      align: 'right',
      render: (log) => (
        <span className="font-mono text-xs text-ink-muted whitespace-nowrap">
          {formatRelativeTime(log.createdAt)}
        </span>
      ),
    },
  ];

  const activePoint = hoveredDay ?? sevenDayTrend[sevenDayTrend.length - 1];

  const criticalOpenCount = openIncidentsList.filter(
    (i) => i.severity === 'critical',
  ).length;

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* Compact Page Title & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Tổng quan
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-busy={isRefreshingAny}
            onClick={handleRefreshAll}
            leftIcon={
              <RefreshCw
                className={`h-4 w-4 ${isRefreshingAny ? 'animate-spin' : ''}`}
              />
            }
          >
            Làm mới
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={scanning}
            onClick={handleRunHealthScan}
            leftIcon={<ScanSearch className="h-4 w-4" />}
          >
            Quét ngay
          </Button>
        </div>
      </div>

      {/* Action Feedback Banner */}
      {actionMessage && (
        <div
          role="status"
          className={[
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium',
            actionMessage.type === 'success'
              ? 'border-success-border bg-success-soft text-success-text'
              : actionMessage.type === 'error'
                ? 'border-danger-border bg-danger-soft text-danger-text'
                : 'border-brand-border bg-brand-soft text-brand-text',
          ].join(' ')}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{actionMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionMessage(null)}
            className="text-xs font-semibold opacity-80 hover:opacity-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Top Row: Clean 4-Card KPI Grid — Minimal Text, High Clarity */}
      <section
        aria-label="Chỉ số bảo mật tổng quan"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <StatCard
            title="Tài liệu"
            value={totalProtectedDocs}
            tone="cyan"
            loading={statsLoading && docsLoading}
            icon={<FileCheck2 className="h-4 w-4" />}
            trend={
              docsAddedLast7Days > 0
                ? { value: `+${docsAddedLast7Days}`, direction: 'up' }
                : undefined
            }
            subtitle={`${stats?.healthyDocuments ?? 0} đã xác minh`}
            href={ROUTES.DOCUMENTS}
            actionLabel="Mở kho"
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <StatCard
            title="Sức khỏe kho"
            value={totalProtectedDocs > 0 ? `${healthScorePercent}%` : '—'}
            tone={totalProtectedDocs > 0 ? healthTone : 'default'}
            loading={statsLoading}
            icon={<Activity className="h-4 w-4" />}
            subtitle={
              totalProtectedDocs === 0
                ? 'Chưa có tài liệu'
                : healthScorePercent >= 80
                  ? 'Ổn định'
                  : 'Cần rà soát'
            }
            href={ROUTES.HEALTH_SCANNER}
            actionLabel="Quét an toàn"
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <StatCard
            title="Sự cố đang mở"
            value={openIncidentsCount}
            tone={openIncidentsCount > 0 ? 'rose' : 'emerald'}
            loading={statsLoading && incidentsLoading}
            icon={<AlertTriangle className="h-4 w-4" />}
            subtitle={
              criticalOpenCount > 0
                ? `${criticalOpenCount} nghiêm trọng`
                : 'Không có mức nghiêm trọng'
            }
            href={`${ROUTES.INCIDENTS}?status=open`}
            actionLabel="Xem sự cố"
          />
        </div>

        <div className="overflow-hidden rounded-2xl border border-border-subtle bg-surface shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <StatCard
            title="Bản sao lưu"
            value={
              latestSafeBackup
                ? formatRelativeTime(
                    latestSafeBackup.restoredAt ?? latestSafeBackup.createdAt,
                  )
                : 'Chưa có'
            }
            tone={latestSafeBackup ? 'emerald' : 'default'}
            loading={recoveriesLoading}
            icon={<DatabaseBackup className="h-4 w-4" />}
            subtitle={latestSafeBackup?.recoveryCode ?? 'Chưa phát sinh khôi phục'}
            href={ROUTES.RECOVERY}
            actionLabel="Khôi phục"
          />
        </div>
      </section>

      {/* Middle Section: 7-Day Activity Chart + Recent Incidents */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 7-Day Trend Chart */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[15.5px] font-bold text-ink">
                Hoạt động 7 ngày
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {activePoint.day} ({activePoint.dateLabel}) ·{' '}
                <span className="font-semibold text-brand-text">
                  {activePoint.scans} lượt quét
                </span>{' '}
                ·{' '}
                <span className="font-semibold text-danger-text">
                  {activePoint.risks} rủi ro
                </span>
              </p>
            </div>

            <div className="flex items-center gap-3.5 text-xs font-medium text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-brand" />
                Quét
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-danger-dot" />
                Rủi ro
              </span>
            </div>
          </div>

          <div className="relative mt-5 h-52 pt-4">
            <div className="pointer-events-none absolute inset-x-0 top-4 bottom-7 flex flex-col justify-between">
              {[100, 66, 33, 0].map((mark) => (
                <div
                  key={mark}
                  className="border-b border-dashed border-border-subtle"
                />
              ))}
            </div>

            <div className="relative z-10 grid h-full grid-cols-7 items-end gap-2 sm:gap-4 pb-7">
              {sevenDayTrend.map((point) => {
                const scanHeightPct =
                  point.scans > 0
                    ? Math.max(12, Math.round((point.scans / maxScans) * 100))
                    : 4;
                const riskHeightPct =
                  point.risks > 0
                    ? Math.max(12, Math.round((point.risks / maxRisks) * 100))
                    : 4;
                const isSelected = activePoint.dateKey === point.dateKey;

                return (
                  <button
                    key={point.dateKey}
                    type="button"
                    onMouseEnter={() => setHoveredDay(point)}
                    onFocus={() => setHoveredDay(point)}
                    className={[
                      'group relative flex h-full flex-col items-center justify-end rounded-lg px-1 pt-2 transition-colors cursor-pointer',
                      isSelected ? 'bg-brand-soft/80' : 'hover:bg-surface-hover/60',
                    ].join(' ')}
                  >
                    <div className="flex h-full w-full items-end justify-center gap-1.5">
                      <div
                        style={{ height: `${scanHeightPct}%` }}
                        className="w-3.5 sm:w-4 rounded-t-md bg-brand/90 transition-all duration-300 group-hover:bg-brand"
                        title={`${point.scans} sự kiện quét`}
                      />
                      <div
                        style={{ height: `${riskHeightPct}%` }}
                        className="w-3 sm:w-3.5 rounded-t-md bg-danger-dot/85 transition-all duration-300 group-hover:bg-danger"
                        title={`${point.risks} sự cố`}
                      />
                    </div>

                    <span className="absolute -bottom-6 text-xs font-semibold text-ink-muted">
                      {point.day}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-5 flex items-center justify-between text-xs text-ink-muted">
            <span>
              Tổng 7 ngày:{' '}
              <strong className="text-ink">{totalSevenDayEvents}</strong> sự kiện
            </span>
            <Link
              href={ROUTES.HEALTH_SCANNER}
              className="inline-flex items-center gap-1 font-semibold text-brand-text hover:underline"
            >
              Chi tiết
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Recent Incidents — Clean Scannable List */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
          <div className="flex items-center justify-between pb-3.5 border-b border-border-subtle">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-danger-text" />
              <h2 className="text-[15.5px] font-bold text-ink">
                Sự cố gần đây
              </h2>
            </div>
            <Link
              href={ROUTES.INCIDENTS}
              className="text-xs font-semibold text-brand-text hover:underline"
            >
              Xem tất cả
            </Link>
          </div>

          <div className="flex-1 divide-y divide-border-subtle pt-1">
            {incidentsLoading ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} rounded="lg" className="h-14 w-full" />
                ))}
              </div>
            ) : criticalAndRecentIncidents.length > 0 ? (
              criticalAndRecentIncidents.slice(0, 4).map((inc) => {
                const shortTitle = inc.title
                  .replace(/^Cảnh báo chỉnh sửa tài liệu \(lệch SHA-256\):\s*/i, '')
                  .replace(/^Phát hiện sửa đổi trên Google Drive:\s*/i, '');
                return (
                  <Link
                    key={inc._id}
                    href={`${ROUTES.INCIDENTS}?incidentId=${inc._id}`}
                    title={inc.title}
                    className="group block py-3 first:pt-2 last:pb-0 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-semibold text-ink group-hover:text-brand-text">
                        {shortTitle}
                      </span>
                      <Badge status={inc.status} />
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-xs text-ink-muted">
                      <span className="font-mono font-medium text-brand-text/90">
                        {inc.incidentCode}
                      </span>
                      <span>{formatDateTime(inc.createdAt)}</span>
                    </div>
                  </Link>
                );
              })
            ) : (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
                <ShieldCheck className="h-8 w-8 text-success-text" />
                <p className="mt-2.5 text-sm font-semibold text-ink">
                  Không có sự cố nào
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Section: Compact Audit Logs */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">
            Nhật ký mới nhất
          </h2>
          <Link
            href={ROUTES.AUDIT_LOGS}
            className="inline-flex items-center gap-1 text-xs font-semibold text-brand-text hover:underline"
          >
            Xem toàn bộ
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <DataTable
          data={auditLogs ?? []}
          columns={auditColumns}
          loading={auditLoading}
          searchable
          searchPlaceholder="Tìm nhanh nhật ký..."
          filterLabel="Trạng thái"
          filterKey="status"
          filterOptions={[
            { label: 'Thành công', value: 'success' },
            { label: 'Thất bại', value: 'failure' },
          ]}
          emptyTitle="Chưa có nhật ký"
          emptyDescription="Hoạt động hệ thống sẽ hiển thị tại đây."
        />
      </section>
    </div>
  );
}
