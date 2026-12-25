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
  RotateCcw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Upload,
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
    isMock: statsIsMock,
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
            {log.userEmail ?? 'system@docuguard.io'}
          </p>
          <p className="font-mono text-[11px] text-ink-muted">
            {log.ipAddress ?? '127.0.0.1'}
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

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* Page Title & Quick Toolbar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Tổng quan hệ thống
            </h1>
            {statsIsMock && (
              <Badge status="active" showDot>
                Chế độ thử
              </Badge>
            )}
          </div>
          <p className="mt-1 text-sm text-ink-secondary">
            Giám sát toàn vẹn tài liệu SHA-256, xu hướng rủi ro và khôi phục sự cố theo thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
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
            size="md"
            loading={scanning}
            onClick={handleRunHealthScan}
            leftIcon={<ScanSearch className="h-4 w-4" />}
          >
            Quét sức khỏe ngay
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

      {/* Top Row: Soft Warm Matte KPI Strip */}
      <section
        aria-label="Chỉ số bảo mật tổng quan"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-2xl border border-border-subtle bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border-subtle"
      >
        <StatCard
          title="Tổng tài liệu được bảo vệ"
          value={totalProtectedDocs}
          tone="cyan"
          loading={statsLoading && docsLoading}
          icon={<FileCheck2 className="h-5 w-5" />}
          trend={{
            value:
              docsAddedLast7Days > 0
                ? `+${docsAddedLast7Days} tuần này`
                : 'Không có tệp mới tuần này',
            direction: docsAddedLast7Days > 0 ? 'up' : 'neutral',
            label: 'Đã lập chỉ mục SHA-256',
          }}
          subtitle={`${stats?.healthyDocuments ?? 0} khỏe mạnh`}
          href={ROUTES.DOCUMENTS}
          actionLabel="Mở kho"
        />

        <StatCard
          title="Điểm sức khỏe hệ thống"
          value={`${healthScorePercent}%`}
          tone={healthTone}
          loading={statsLoading}
          icon={<Activity className="h-5 w-5" />}
          trend={{
            value: healthScorePercent >= 80 ? 'Ổn định' : 'Cần rà soát',
            direction: healthScorePercent >= 80 ? 'up' : 'down',
            label: '5 luật chấm điểm',
          }}
          subtitle="Ngưỡng an toàn ≥ 80%"
          href={ROUTES.HEALTH_SCANNER}
          actionLabel="Kiểm tra"
        />

        <StatCard
          title="Sự cố đang mở"
          value={openIncidentsCount}
          tone={openIncidentsCount > 0 ? 'rose' : 'emerald'}
          loading={statsLoading && incidentsLoading}
          icon={<AlertTriangle className="h-5 w-5" />}
          trend={{
            value:
              openIncidentsList.filter((i) => i.severity === 'critical').length > 0
                ? `${openIncidentsList.filter((i) => i.severity === 'critical').length} nghiêm trọng`
                : 'Không có mức nghiêm trọng',
            direction: openIncidentsCount > 0 ? 'down' : 'neutral',
          }}
          subtitle="Giám sát SLA 24/7"
          href={`${ROUTES.INCIDENTS}?status=open`}
          actionLabel="Xử lý ngay"
        />

        <StatCard
          title="Bản sao lưu an toàn gần nhất"
          value={
            latestSafeBackup
              ? formatRelativeTime(
                  latestSafeBackup.restoredAt ?? latestSafeBackup.createdAt,
                )
              : 'Sẵn sàng'
          }
          tone="emerald"
          loading={recoveriesLoading}
          icon={<DatabaseBackup className="h-5 w-5" />}
          trend={{
            value: latestSafeBackup?.recoveryCode ?? 'Đồng bộ kho',
            direction: 'up',
            label: 'Khôi phục 1 chạm',
          }}
          subtitle={latestSafeBackup?.department ?? 'Toàn vẹn 100%'}
          href={ROUTES.RECOVERY}
          actionLabel="Khôi phục"
        />
      </section>

      {/* Middle Section: Two Warm Matte Cards — 7-Day Trend + Critical Incidents */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 7-Day Trend Chart */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-border-subtle bg-surface p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-ink">
                Xu hướng quét &amp; phát hiện rủi ro (7 ngày)
              </h2>
              <p className="mt-1 text-[13px] text-ink-secondary">
                Ngày {activePoint.day} ({activePoint.dateLabel}) •{' '}
                <span className="text-brand-text font-semibold">
                  {activePoint.scans} lượt quét
                </span>{' '}
                •{' '}
                <span className="text-danger-text font-semibold">
                  {activePoint.risks} rủi ro
                </span>{' '}
                • Sức khỏe{' '}
                <span className="text-success-text font-semibold">
                  {activePoint.avgScore}%
                </span>
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs font-medium text-ink-secondary">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-brand" />
                Lượt quét
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-danger-dot" />
                Rủi ro
              </span>
            </div>
          </div>

          {/* Open Chart — Calm Muted Bars */}
          <div className="relative mt-6 h-52 pt-4">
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
                      isSelected ? 'bg-brand-soft' : 'hover:bg-surface-hover',
                    ].join(' ')}
                  >
                    <div className="flex h-full w-full items-end justify-center gap-1.5">
                      <div
                        style={{ height: `${scanHeightPct}%` }}
                        className="w-3.5 sm:w-4 rounded-t bg-brand/85 transition-all duration-300 group-hover:bg-brand"
                        title={`${point.scans} sự kiện quét/kiểm tra`}
                      />
                      <div
                        style={{ height: `${riskHeightPct}%` }}
                        className="w-3 sm:w-3.5 rounded-t bg-danger-dot/85 transition-all duration-300 group-hover:bg-danger"
                        title={`${point.risks} sự cố phát hiện`}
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

          <div className="mt-6 flex items-center justify-between text-[13px] text-ink-secondary">
            <span>
              Tổng sự kiện quét &amp; kiểm tra 7 ngày:{' '}
              <strong className="text-ink">{totalSevenDayEvents}</strong>
            </span>
            <Link
              href={ROUTES.HEALTH_SCANNER}
              className="inline-flex items-center gap-1 font-semibold text-brand-text hover:underline"
            >
              Mở Kiểm tra an toàn
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Recent Critical Incidents */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl border border-border-subtle bg-surface p-6">
          <div className="flex items-center justify-between pb-4 border-b border-border-subtle">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-danger-text" />
              <h2 className="text-base font-bold text-ink">
                Sự cố gần đây
              </h2>
            </div>
            <Link
              href={ROUTES.INCIDENTS}
              className="text-[13px] font-semibold text-brand-text hover:underline"
            >
              Xem tất cả
            </Link>
          </div>

          <div className="flex-1 divide-y divide-border-subtle pt-2">
            {incidentsLoading ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <Skeleton key={idx} rounded="lg" className="h-14 w-full" />
                ))}
              </div>
            ) : criticalAndRecentIncidents.length > 0 ? (
              criticalAndRecentIncidents.map((inc) => (
                <div
                  key={inc._id}
                  className="py-3.5 first:pt-2 last:pb-0 flex flex-col gap-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs font-bold text-brand-text">
                        {inc.incidentCode}
                      </span>
                      <Badge severity={inc.severity} showDot />
                    </div>
                    <Badge status={inc.status} />
                  </div>

                  <p className="text-sm font-semibold text-ink line-clamp-1">
                    {inc.title}
                  </p>

                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{formatDateTime(inc.createdAt)}</span>
                    {inc.slaDeadline && (
                      <span className="font-mono font-medium text-warning-text">
                        SLA: {formatRelativeTime(inc.slaDeadline)}
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
                <ShieldCheck className="h-8 w-8 text-success-text" />
                <p className="mt-2.5 text-sm font-semibold text-ink">
                  Không có sự cố nghiêm trọng nào
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Bottom Section: Full-width Audit Logs + Quick Links */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-ink">
              Nhật ký hoạt động mới nhất
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">
              Theo dõi các sự kiện toàn vẹn tệp, tự động sắp xếp thư mục và tác vụ bảo vệ.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={ROUTES.DOCUMENTS}>
              <Button variant="secondary" size="sm" leftIcon={<Upload className="h-4 w-4" />}>
                Kho tài liệu
              </Button>
            </Link>
            <Link href={ROUTES.RECOVERY}>
              <Button variant="secondary" size="sm" leftIcon={<RotateCcw className="h-4 w-4" />}>
                Khôi phục dữ liệu
              </Button>
            </Link>
            <Link href={ROUTES.AUDIT_LOGS}>
              <Button variant="primary" size="sm" rightIcon={<ArrowRight className="h-4 w-4" />}>
                Toàn bộ nhật ký
              </Button>
            </Link>
          </div>
        </div>

        <DataTable
          data={auditLogs ?? []}
          columns={auditColumns}
          loading={auditLoading}
          searchable
          searchPlaceholder="Lọc theo hành động, đối tượng hoặc email..."
          filterLabel="Trạng thái"
          filterKey="status"
          filterOptions={[
            { label: 'Thành công', value: 'success' },
            { label: 'Thất bại', value: 'failure' },
          ]}
          emptyTitle="Chưa có nhật ký hoạt động"
          emptyDescription="Các thao tác bảo mật sẽ được ghi nhận tự động tại đây."
        />
      </section>
    </div>
  );
}
