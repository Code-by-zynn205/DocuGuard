'use client';

import { useMemo, useState } from 'react';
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
import { ROUTES } from '@/constants';
import { useApi } from '@/hooks/useApi';
import { apiClient, normalizeApiError } from '@/lib/api';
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
    isMock: statsIsMock,
    refetch: refetchStats,
  } = useApi<RawDashboardStats>('/dashboard/stats');

  const {
    data: documents,
    loading: docsLoading,
    refetch: refetchDocs,
  } = useApi<Document[]>('/documents');

  const {
    data: incidents,
    loading: incidentsLoading,
    refetch: refetchIncidents,
  } = useApi<Incident[]>('/incidents');

  const {
    data: recoveries,
    loading: recoveriesLoading,
    refetch: refetchRecoveries,
  } = useApi<RecoveryPoint[]>('/recovery');

  const {
    data: auditLogs,
    loading: auditLoading,
    refetch: refetchAudits,
  } = useApi<AuditLog[]>('/audit-logs');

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
      await handleRefreshAll();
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
          <p className="font-mono text-xs font-semibold text-cyan-600 dark:text-cyan-400">
            {log.action}
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 line-clamp-1">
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
          <span className="font-medium capitalize text-slate-800 dark:text-slate-200">
            {log.entityType}
          </span>
          <p className="font-mono text-[11px] text-slate-400">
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
          <p className="font-medium text-slate-700 dark:text-slate-200">
            {log.userEmail ?? 'system@docuguard.io'}
          </p>
          <p className="font-mono text-[11px] text-slate-400">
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
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatRelativeTime(log.createdAt)}
        </span>
      ),
    },
  ];

  const activePoint = hoveredDay ?? sevenDayTrend[sevenDayTrend.length - 1];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Page Title & Quick Toolbar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl sm:text-[28px] font-bold tracking-tight text-slate-900 dark:text-white">
              Tổng quan hệ thống
            </h1>
            {statsIsMock && (
              <Badge status="active" showDot>
                Mock Mode
              </Badge>
            )}
          </div>
          <p className="mt-1.5 text-[15px] text-slate-600 dark:text-slate-300">
            Giám sát toàn vẹn tài liệu SHA-256, xu hướng rủi ro và khôi phục sự cố theo thời gian thực.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
            onClick={handleRefreshAll}
            leftIcon={<RefreshCw className="h-4 w-4" />}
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
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
              : actionMessage.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300',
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
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-2xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E2D9] dark:divide-[#323741]"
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
            label: 'SHA-256 indexed',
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
                : 'Không có critical',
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
            value: latestSafeBackup?.recoveryCode ?? 'Vault Sync',
            direction: 'up',
            label: '1-Click Recovery',
          }}
          subtitle={latestSafeBackup?.department ?? 'Toàn vẹn 100%'}
          href={ROUTES.RECOVERY}
          actionLabel="Khôi phục"
        />
      </section>

      {/* Middle Section: Two Warm Matte Cards — 7-Day Trend + Critical Incidents */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* 7-Day Trend Chart */}
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#24231F] dark:text-[#EAE8E3]">
                Xu hướng quét &amp; phát hiện rủi ro (7 ngày)
              </h2>
              <p className="mt-1 text-[13px] text-[#57534E] dark:text-[#A8A49B]">
                Ngày {activePoint.day} ({activePoint.dateLabel}) •{' '}
                <span className="text-[#36537E] dark:text-[#8FB3E6] font-semibold">
                  {activePoint.scans} lượt quét
                </span>{' '}
                •{' '}
                <span className="text-[#9E3542] dark:text-[#E2939D] font-semibold">
                  {activePoint.risks} rủi ro
                </span>{' '}
                • Sức khỏe{' '}
                <span className="text-[#21634A] dark:text-[#86CFAF] font-semibold">
                  {activePoint.avgScore}%
                </span>
              </p>
            </div>

            <div className="flex items-center gap-4 text-xs font-medium text-[#57534E] dark:text-[#A8A49B]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#4A6B99] dark:bg-[#6E93C7]" />
                Lượt quét
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-full bg-[#B85A66] dark:bg-[#D47D88]" />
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
                  className="border-b border-dashed border-[#DFDCD3] dark:border-[#323741]"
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
                      isSelected
                        ? 'bg-[#E6EEF6] dark:bg-[#2A3342]'
                        : 'hover:bg-[#EFECE5] dark:hover:bg-[#2A2E36]',
                    ].join(' ')}
                  >
                    <div className="flex h-full w-full items-end justify-center gap-1.5">
                      <div
                        style={{ height: `${scanHeightPct}%` }}
                        className="w-3.5 sm:w-4 rounded-t bg-[#4A6B99] dark:bg-[#6E93C7] transition-all duration-300 group-hover:bg-[#36537E]"
                        title={`${point.scans} sự kiện quét/kiểm tra`}
                      />
                      <div
                        style={{ height: `${riskHeightPct}%` }}
                        className="w-3 sm:w-3.5 rounded-t bg-[#B85A66] dark:bg-[#D47D88] transition-all duration-300 group-hover:bg-[#9E3542]"
                        title={`${point.risks} sự cố phát hiện`}
                      />
                    </div>

                    <span className="absolute -bottom-6 text-xs font-semibold text-[#6B665E] dark:text-[#969288]">
                      {point.day}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="mt-6 flex items-center justify-between text-[13px] text-[#57534E] dark:text-[#A8A49B]">
            <span>Tổng sự kiện quét &amp; kiểm tra 7 ngày: <strong className="text-[#24231F] dark:text-[#EAE8E3]">{totalSevenDayEvents}</strong></span>
            <Link
              href={ROUTES.HEALTH_SCANNER}
              className="inline-flex items-center gap-1 font-semibold text-[#36537E] dark:text-[#8FB3E6] hover:underline"
            >
              Mở Kiểm tra an toàn
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Recent Critical Incidents */}
        <div className="lg:col-span-5 flex flex-col rounded-2xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#E5E2D9] dark:border-[#323741]">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-[#A63A48] dark:text-[#E2939D]" />
              <h2 className="text-base font-bold text-[#24231F] dark:text-[#EAE8E3]">
                Sự cố gần đây
              </h2>
            </div>
            <Link
              href={ROUTES.INCIDENTS}
              className="text-[13px] font-semibold text-[#36537E] dark:text-[#8FB3E6] hover:underline"
            >
              Xem tất cả
            </Link>
          </div>

          <div className="flex-1 divide-y divide-[#EAE7E0] dark:divide-[#2E333C] pt-2">
            {incidentsLoading ? (
              <div className="space-y-3 py-2">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-14 animate-pulse rounded bg-[#EAE7E0] dark:bg-[#2A2E36]"
                  />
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
                      <span className="font-mono text-xs font-bold text-[#36537E] dark:text-[#8FB3E6]">
                        {inc.incidentCode}
                      </span>
                      <Badge
                        severity={inc.severity}
                        showDot
                      />
                    </div>
                    <Badge status={inc.status} />
                  </div>

                  <p className="text-sm font-semibold text-[#24231F] dark:text-[#E6E4DF] line-clamp-1">
                    {inc.title}
                  </p>

                  <div className="flex items-center justify-between text-xs text-[#6B665E] dark:text-[#969288]">
                    <span>{formatDateTime(inc.createdAt)}</span>
                    {inc.slaDeadline && (
                      <span className="font-mono font-medium text-[#8F5312] dark:text-[#E2B474]">
                        SLA: {formatRelativeTime(inc.slaDeadline)}
                      </span>
                    )}
                  </div>
                </div>
              ))
            ) : (
              <div className="flex h-full min-h-[180px] flex-col items-center justify-center text-center">
                <ShieldCheck className="h-8 w-8 text-[#246B50] dark:text-[#6BC4A0]" />
                <p className="mt-2.5 text-sm font-semibold text-[#24231F] dark:text-[#E6E4DF]">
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
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">
              Nhật ký hoạt động mới nhất
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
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
