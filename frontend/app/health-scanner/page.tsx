'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { DataTable, type DataTableColumn } from '@/components/common/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import { apiClient, normalizeApiError } from '@/lib/api';
import { emitDataSync } from '@/lib/auth';
import type { HealthScanResult } from '@/types';

type ChecklistSeverity = 'pass' | 'warning' | 'critical';

interface ApiHealthScanRow extends Omit<HealthScanResult, 'documentId'> {
  documentId: string | { _id: string };
  title?: string;
  lastScannedAt?: string;
  recommendedAction?: string;
  hashMatch?: boolean;
}

interface NormalizedHealthScanRow extends Omit<ApiHealthScanRow, 'documentId' | 'message'> {
  documentId: string;
  message: string;
}

interface SecurityChecklistItem {
  id: string;
  title: string;
  category: string;
  description: string;
  affectedTarget: string;
  documentId: string;
  status: ChecklistSeverity;
  pointsImpact: number;
  remediationAction: string;
}

interface ScanStep {
  id: string;
  label: string;
  detail: string;
}

const SCAN_STEPS: ScanStep[] = [
  {
    id: 'integrity',
    label: '1. Kiểm tra toàn vẹn file',
    detail: 'Đối chiếu dấu vân tay SHA-256 giữa tệp lưu trữ và kho sao lưu gốc',
  },
  {
    id: 'malware',
    label: '2. Quét mã độc / rò rỉ',
    detail: 'Phát hiện tệp rỗng bất thường, chỉnh sửa trái phép và rò rỉ dữ liệu mật',
  },
  {
    id: 'policy',
    label: '3. Đối chiếu chính sách',
    detail: 'Kiểm tra hạn hiệu lực, phụ lục bắt buộc và chuẩn metadata doanh nghiệp',
  },
];

function formatDateTime(value?: string): string {
  if (!value) return '—';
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

export default function HealthScannerPage() {
  const toast = useToast();
  const {
    data: rawScanResults,
    loading,
    refetch,
  } = useApi<ApiHealthScanRow[]>('/health-scanner');

  const [scanning, setScanning] = useState(false);
  const [checkingExpiry, setCheckingExpiry] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(-1);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [fixingId, setFixingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [healthFilter, setHealthFilter] = useState<
    'all' | 'healthy' | 'warning' | 'critical'
  >('all');

  const scanLockRef = useRef(false);
  const scanTableRef = useRef<HTMLElement | null>(null);

  const handleSelectHealthCard = (
    target: 'healthy' | 'warning' | 'critical',
  ) => {
    setHealthFilter((prev) => (prev === target ? 'all' : target));
    window.requestAnimationFrame(() => {
      scanTableRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    });
  };

  // Chuẩn hóa danh sách từ API để khớp 100% với Kho tài liệu (Document Vault)
  const scanResults: NormalizedHealthScanRow[] = useMemo(() => {
    return (rawScanResults ?? []).map((row) => {
      const normalizedDocId =
        typeof row.documentId === 'string'
          ? row.documentId
          : row.documentId?._id ?? row._id ?? '';
      return {
        ...row,
        _id: row._id ?? normalizedDocId,
        documentId: normalizedDocId,
        documentTitle:
          row.documentTitle ?? row.title ?? row.originalFileName ?? 'Tài liệu',
        message: row.message ?? row.recommendedAction ?? 'Đã hoàn tất kiểm tra',
        scannedAt: row.scannedAt ?? row.lastScannedAt ?? '',
      };
    });
  }, [rawScanResults]);

  // Xây dựng Checklist bảo mật trực tiếp từ dữ liệu thật trong Kho tài liệu (ưu tiên Critical/Tampered trước)
  const checklist: SecurityChecklistItem[] = useMemo(() => {
    const riskyItems: SecurityChecklistItem[] = scanResults
      .filter(
        (doc) =>
          doc.integrityStatus !== 'intact' ||
          doc.healthStatus === 'critical' ||
          doc.healthStatus === 'warning',
      )
      .sort((a, b) => a.healthScore - b.healthScore)
      .slice(0, 8)
      .map((doc) => {
        const isCritical =
          doc.integrityStatus !== 'intact' || doc.healthStatus === 'critical';
        const reasonSummary =
          doc.deductions && doc.deductions.length > 0
            ? doc.deductions.map((d) => d.reason).join(' • ')
            : doc.message;
        const pointsImpact = Math.max(0, 100 - (doc.healthScore ?? 100));

        return {
          id: `chk_${doc.documentId}`,
          title:
            doc.integrityStatus === 'tampered'
              ? `Sai lệch SHA-256: ${doc.documentTitle}`
              : doc.integrityStatus === 'missing'
                ? `Thiếu tệp vật lý: ${doc.documentTitle}`
                : `${doc.documentTitle} (${doc.healthScore}/100)`,
          category:
            doc.integrityStatus !== 'intact'
              ? 'Toàn vẹn tệp SHA-256'
              : 'Chính sách & Hiệu lực',
          description: reasonSummary,
          affectedTarget: `${doc.originalFileName ?? doc.documentId} • ${doc.department}`,
          documentId: doc.documentId,
          status: isCritical ? 'critical' : 'warning',
          pointsImpact,
          remediationAction: doc.message,
        };
      });

    return riskyItems;
  }, [scanResults]);

  const stats = useMemo(() => {
    const total = scanResults.length;
    const passCount = scanResults.filter(
      (d) => d.healthStatus === 'healthy' && d.integrityStatus === 'intact',
    ).length;
    const warningCount = scanResults.filter(
      (d) => d.healthStatus === 'warning' && d.integrityStatus === 'intact',
    ).length;
    const criticalCount = scanResults.filter(
      (d) => d.healthStatus === 'critical' || d.integrityStatus !== 'intact',
    ).length;

    const overallScore =
      total > 0
        ? Math.round(
            scanResults.reduce((acc, d) => acc + (d.healthScore ?? 0), 0) / total,
          )
        : 100;

    const latestScan = scanResults
      .map((d) => d.scannedAt)
      .filter(Boolean)
      .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0];

    return {
      total,
      passCount,
      warningCount,
      criticalCount,
      overallScore,
      latestScan,
    };
  }, [scanResults]);

  // Tính toán thông số vòng tròn SVG Gauge
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset =
    circumference - (stats.overallScore / 100) * circumference;

  const gaugeStrokeColor =
    stats.overallScore >= 80
      ? 'stroke-emerald-500'
      : stats.overallScore >= 60
        ? 'stroke-amber-500'
        : 'stroke-rose-500';

  const gaugeTextColor =
    stats.overallScore >= 80
      ? 'text-emerald-600 dark:text-emerald-400'
      : stats.overallScore >= 60
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';

  const handleRunFullScan = async () => {
    if (scanLockRef.current) return;
    scanLockRef.current = true;
    setScanning(true);
    setStatusMessage(null);
    setActiveStepIndex(0);
    setProgressPct(20);

    try {
      await new Promise((r) => setTimeout(r, 400));
      setProgressPct(55);
      setActiveStepIndex(1);

      await apiClient.post(
        '/health-scanner/scan',
        { triggerSource: 'manual' },
        { mockFallback: false },
      );

      setProgressPct(85);
      setActiveStepIndex(2);
      await refetch();
      emitDataSync('health-scan-completed');

      setProgressPct(100);
      setActiveStepIndex(3);
      toast.success(
        'Quét sức khỏe hoàn tất',
        `Đã đối chiếu SHA-256 và chính sách cho toàn bộ ${scanResults.length} tài liệu trong Vault.`,
      );
      setStatusMessage(
        'Hoàn tất quét toàn hệ thống: đã đối chiếu SHA-256, quét rò rỉ và đồng bộ kết quả từ Kho tài liệu.',
      );
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Quét sức khỏe thất bại', msg);
      setStatusMessage(`Lỗi khi quét: ${msg}`);
    } finally {
      setScanning(false);
      scanLockRef.current = false;
    }
  };

  const handleCheckContractExpiry = async () => {
    setCheckingExpiry(true);
    setStatusMessage(null);
    try {
      await apiClient.post(
        '/automation/wf-contract-expiry-sentinel/trigger',
        { triggerSource: 'manual' },
        { mockFallback: false },
      );
      await refetch();
      toast.success(
        'Đã rà soát hạn hợp đồng',
        'Hệ thống đã kiểm tra toàn bộ tài liệu sắp hết hạn và cập nhật danh sách cảnh báo.',
      );
      setStatusMessage(
        'Đã hoàn tất kiểm tra hạn hiệu lực hợp đồng và đồng bộ cảnh báo cần gia hạn.',
      );
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Không thể rà soát hạn hợp đồng', msg);
    } finally {
      setCheckingExpiry(false);
    }
  };

  const handleFixNow = async (item: SecurityChecklistItem) => {
    setFixingId(item.id);
    setStatusMessage(null);

    try {
      await apiClient.post(
        `/documents/${item.documentId}/recover`,
        {
          reason: `Khắc phục từ Health Scanner: ${item.title}`,
        },
        { mockFallback: false },
      );
      await refetch();
      toast.success('Đã khôi phục tài liệu', item.title);
      setStatusMessage(
        `Đã khôi phục "${item.title}" từ bản sao lưu gốc và cập nhật lại điểm sức khỏe.`,
      );
    } catch (err) {
      const msg = normalizeApiError(err);
      toast.error('Không thể khôi phục tự động', msg);
      setStatusMessage(msg);
    } finally {
      setFixingId(null);
    }
  };

  const scanColumns: DataTableColumn<NormalizedHealthScanRow>[] = [
    {
      key: 'documentTitle',
      header: 'Tài liệu',
      render: (row) => (
        <div className="min-w-[220px]">
          <p className="font-semibold text-slate-900 dark:text-white truncate max-w-[280px]">
            {row.documentTitle}
          </p>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[280px]">
            {row.originalFileName ?? row.documentId} • {row.department}
          </p>
        </div>
      ),
    },
    {
      key: 'healthScore',
      header: 'Điểm sức khỏe',
      render: (row) => (
        <span
          className={[
            'font-mono text-sm font-bold tabular-nums',
            row.healthScore >= 80
              ? 'text-emerald-600 dark:text-emerald-400'
              : row.healthScore >= 60
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-rose-600 dark:text-rose-400',
          ].join(' ')}
        >
          {row.healthScore}/100
        </span>
      ),
    },
    {
      key: 'integrityStatus',
      header: 'Toàn vẹn SHA-256',
      render: (row) => (
        <Badge
          status={row.integrityStatus}
          showDot
          pulse={row.integrityStatus !== 'intact'}
        />
      ),
    },
    {
      key: 'healthStatus',
      header: 'Trạng thái',
      render: (row) => <Badge status={row.healthStatus} />,
    },
    {
      key: 'message',
      header: 'Kết quả phân tích',
      render: (row) => (
        <span className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 max-w-xs">
          {row.message}
        </span>
      ),
    },
    {
      key: 'scannedAt',
      header: 'Thời điểm quét',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
          {formatDateTime(row.scannedAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              Kiểm tra an toàn
            </h1>
            <Badge status="active" showDot>
              {stats.total} tài liệu đang giám sát
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Đối chiếu toàn vẹn SHA-256, phát hiện chỉnh sửa trái phép và rà soát hạn hiệu lực cho toàn bộ kho tài liệu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            size="md"
            loading={checkingExpiry}
            onClick={() => void handleCheckContractExpiry()}
            leftIcon={<Clock className="h-4 w-4" />}
          >
            {checkingExpiry ? 'Đang rà soát...' : 'Rà soát hạn hợp đồng'}
          </Button>
          <Button
            variant="primary"
            size="md"
            loading={scanning}
            onClick={() => void handleRunFullScan()}
            leftIcon={<Play className="h-4 w-4" />}
          >
            {scanning ? 'Đang quét hệ thống...' : 'Quét toàn bộ kho'}
          </Button>
        </div>
      </div>

      {/* Status Alert */}
      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Multi-step Scan Progress Panel */}
      {(scanning || progressPct > 0) && (
        <section className="rounded-xl border border-cyan-500/30 bg-white dark:bg-[#0c111d] p-5 shadow-xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-cyan-500" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Tiến trình quét bảo mật toàn hệ thống
              </h2>
            </div>
            <span className="font-mono text-xs font-bold text-cyan-600 dark:text-cyan-400">
              {progressPct}%
            </span>
          </div>

          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
            <div
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-sky-500 to-emerald-500 transition-all duration-500"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {SCAN_STEPS.map((step, index) => {
              const isCompleted = activeStepIndex > index || progressPct === 100;
              const isRunning = scanning && activeStepIndex === index;

              return (
                <div
                  key={step.id}
                  className={[
                    'rounded-xl border p-3.5 transition-all',
                    isCompleted
                      ? 'border-emerald-500/30 bg-emerald-500/5'
                      : isRunning
                        ? 'border-cyan-500/40 bg-cyan-500/10'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 opacity-70',
                  ].join(' ')}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 dark:text-white">
                      {step.label}
                    </span>
                    {isCompleted ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
                    ) : isRunning ? (
                      <Loader2 className="h-4 w-4 animate-spin text-cyan-500 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-slate-400 shrink-0" />
                    )}
                  </div>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                    {step.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Top Editorial Split: Minimal Gauge + Hairline Metrics + Live Alert List (No heavy boxes) */}
      <section className="grid grid-cols-1 gap-8 border-y border-slate-200/80 dark:border-white/[0.07] py-6 lg:grid-cols-12 lg:gap-0 lg:divide-x lg:divide-slate-200/80 dark:lg:divide-white/[0.07]">
        {/* Circular Health Gauge directly on canvas */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center lg:pr-8 text-center">
          <h2 className="text-xs font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500">
            Điểm sức khỏe tổng thể
          </h2>

          <div className="relative mt-4 flex items-center justify-center">
            <svg
              className="h-40 w-40 -rotate-90"
              viewBox="0 0 160 160"
              aria-label={`Điểm sức khỏe tổng thể ${stats.overallScore}%`}
            >
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                strokeWidth="10"
                className="stroke-slate-200/80 dark:stroke-white/[0.07]"
              />
              <circle
                cx="80"
                cy="80"
                r={radius}
                fill="transparent"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-700 ${gaugeStrokeColor}`}
              />
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span
                className={`text-3xl font-bold tabular-nums ${gaugeTextColor}`}
              >
                {stats.overallScore}%
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                {stats.overallScore >= 80
                  ? 'Hệ thống an toàn'
                  : stats.overallScore >= 60
                    ? 'Cần tối ưu'
                    : 'Mức rủi ro cao'}
              </span>
            </div>
          </div>

          <p className="mt-3 text-[11px] text-slate-400 dark:text-zinc-500">
            Quét gần nhất:{' '}
            <span className="font-mono text-slate-600 dark:text-zinc-300">
              {formatDateTime(stats.latestScan)}
            </span>
          </p>
        </div>

        {/* Summary Metrics + Clean Issue List */}
        <div className="lg:col-span-8 flex flex-col gap-5 lg:pl-8">
          <div className="grid grid-cols-1 sm:grid-cols-3 overflow-hidden rounded-2xl border border-[#DFDCD3] dark:border-[#323741] bg-[#FAF9F5] dark:bg-[#23262C] divide-y sm:divide-y-0 sm:divide-x divide-[#E5E2D9] dark:divide-[#323741]">
            <StatCard
              title="Đạt chuẩn (Healthy)"
              value={stats.passCount}
              tone="emerald"
              loading={loading}
              icon={<ShieldCheck className="h-4 w-4" />}
              subtitle={`Trên tổng ${stats.total} tài liệu`}
              active={healthFilter === 'healthy'}
              actionLabel="Lọc đạt chuẩn"
              onClick={() => handleSelectHealthCard('healthy')}
            />
            <StatCard
              title="Cảnh báo (Warning)"
              value={stats.warningCount}
              tone="amber"
              loading={loading}
              icon={<AlertTriangle className="h-4 w-4" />}
              subtitle="Sắp hết hạn / thiếu metadata"
              active={healthFilter === 'warning'}
              actionLabel="Lọc cảnh báo"
              onClick={() => handleSelectHealthCard('warning')}
            />
            <StatCard
              title="Nghiêm trọng (Critical)"
              value={stats.criticalCount}
              tone={stats.criticalCount > 0 ? 'rose' : 'emerald'}
              loading={loading}
              icon={<ShieldAlert className="h-4 w-4" />}
              subtitle="Sai lệch SHA-256 / rủi ro cao"
              active={healthFilter === 'critical'}
              actionLabel="Lọc nghiêm trọng"
              onClick={() => handleSelectHealthCard('critical')}
            />
          </div>

          {/* Frameless Live Alert List */}
          <div>
            <div className="flex items-center justify-between pb-2.5">
              <div className="flex items-center gap-2">
                <FileCheck className="h-4 w-4 text-cyan-500" />
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Cảnh báo cần xử lý từ Kho tài liệu
                </h2>
              </div>
              <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                {stats.warningCount + stats.criticalCount} cần rà soát
              </span>
            </div>

            {loading ? (
              <div className="py-6 text-center text-xs text-slate-500">
                Đang đồng bộ danh sách cảnh báo từ Kho tài liệu...
              </div>
            ) : checklist.length === 0 ? (
              <div className="flex items-center gap-3 py-6 text-xs text-emerald-600 dark:text-emerald-400">
                <CheckCircle2 className="h-5 w-5 shrink-0" />
                <span>
                  Toàn bộ {stats.total} tài liệu đều đạt chuẩn toàn vẹn SHA-256 — không có cảnh báo nào.
                </span>
              </div>
            ) : (
              <div className="max-h-[260px] divide-y divide-slate-100 dark:divide-white/[0.05] overflow-y-auto">
                {checklist.map((item) => {
                  const badgeStatus =
                    item.status === 'critical' ? 'critical' : 'warning';
                  const badgeLabel =
                    item.status === 'critical' ? 'Critical' : 'Warning';

                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge
                            status={badgeStatus}
                            showDot
                            pulse={item.status === 'critical'}
                          >
                            {badgeLabel}
                          </Badge>
                          <span className="text-xs font-semibold text-slate-900 dark:text-zinc-100 truncate">
                            {item.title}
                          </span>
                          {item.pointsImpact > 0 && (
                            <span className="font-mono text-[11px] font-semibold text-rose-500">
                              -{item.pointsImpact}đ
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-zinc-400 line-clamp-1">
                          {item.description} •{' '}
                          <span className="font-mono text-[11px] text-cyan-600 dark:text-cyan-400">
                            {item.affectedTarget}
                          </span>
                        </p>
                      </div>

                      <div className="shrink-0">
                        <Button
                          variant={
                            item.status === 'critical' ? 'danger' : 'ghost'
                          }
                          size="sm"
                          loading={fixingId === item.id}
                          onClick={() => void handleFixNow(item)}
                          leftIcon={<Wrench className="h-3.5 w-3.5" />}
                        >
                          Khôi phục
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Per-Document Scan Logs Table (Synced 1-to-1 with Document Vault) */}
      <section ref={scanTableRef} className="space-y-3 scroll-mt-20">
        <div>
          <h2 className="text-base font-semibold text-[#24231F] dark:text-[#EAE8E3]">
            Chi tiết kết quả quét từng tài liệu ({scanResults.length})
          </h2>
          <p className="text-[13px] text-[#57534E] dark:text-[#A8A49B]">
            Đồng bộ 1-1 theo thứ tự mới nhất với Kho tài liệu. Bấm vào các thẻ phía trên hoặc bộ lọc bên dưới để xem từng nhóm.
          </p>
        </div>

        <DataTable
          data={scanResults}
          columns={scanColumns}
          loading={loading}
          searchable
          searchPlaceholder="Tìm theo tên tài liệu, tên tệp hoặc phòng ban..."
          searchPredicate={(row, q) =>
            (row.documentTitle ?? '').toLowerCase().includes(q) ||
            (row.originalFileName ?? '').toLowerCase().includes(q) ||
            (row.department ?? '').toLowerCase().includes(q)
          }
          filterLabel="Sức khỏe"
          filterKey="healthStatus"
          filterValue={healthFilter}
          onFilterChange={(val) =>
            setHealthFilter(val as 'all' | 'healthy' | 'warning' | 'critical')
          }
          filterOptions={[
            { label: 'Đạt chuẩn', value: 'healthy' },
            { label: 'Cảnh báo', value: 'warning' },
            { label: 'Nghiêm trọng', value: 'critical' },
          ]}
          emptyTitle="Chưa có dữ liệu quét"
          emptyDescription="Nhấn Run Full System Scan để bắt đầu đợt quét kiểm tra toàn diện."
        />
      </section>
    </div>
  );
}
