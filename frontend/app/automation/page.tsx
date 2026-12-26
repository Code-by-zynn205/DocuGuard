'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CalendarClock,
  CheckCircle2,
  Clock,
  History,
  Play,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CardSkeleton } from '@/components/ui/Skeleton';
import { useApi } from '@/hooks/useApi';
import { apiClient, normalizeApiError } from '@/lib/api';
import type { AutomationWorkflow, WorkflowType } from '@/types';

interface ExecutionRecord {
  _id: string;
  workflowName: string;
  workflowType: WorkflowType;
  n8nWorkflowId?: string;
  n8nExecutionId?: string;
  triggerSource: string;
  status: string;
  durationMs?: number;
  scannedDocumentsCount?: number;
  incidentsCreatedCount?: number;
  notificationsSentCount?: number;
  errorDetails?: string;
  startedAt?: string;
  completedAt?: string;
}

const WORKFLOW_TYPE_LABELS: Record<WorkflowType, string> = {
  health_scanner: 'Giám sát & Kiểm toán',
  auto_remediation: 'Phản ứng sự cố',
  renewal_reminder: 'Hợp đồng & Khôi phục',
  workflow_monitor: 'Xử lý AI & Hệ thống',
};

function formatScheduleLabel(cron?: string): string {
  if (!cron) return 'Tự động theo sự kiện';
  if (cron === '*/2 * * * *') return 'Tự động kiểm tra mỗi 2 phút';
  if (cron === '* * * * *') return 'Giám sát liên tục mỗi 1 phút (24/7)';
  if (cron === '0 */6 * * *') return 'Định kỳ mỗi 6 giờ';
  if (cron === '0 8 * * *') return 'Định kỳ mỗi ngày 08:00';
  return 'Định kỳ tự động';
}

function formatDateTime(value?: string): string {
  if (!value) return 'Chưa chạy';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(date);
}

function formatDuration(ms?: number): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

export default function AutomationPage() {
  const {
    data: fetchedWorkflows,
    loading,
    refetch,
  } = useApi<AutomationWorkflow[]>('/automation');

  const {
    data: executionHistory,
    loading: executionsLoading,
    refetch: refetchExecutions,
  } = useApi<ExecutionRecord[]>('/automation/executions?limit=25');

  const [activeTab, setActiveTab] = useState<'workflows' | 'executions'>('workflows');
  const [filterType, setFilterType] = useState<'all' | 'active' | WorkflowType>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [workflowOverrides, setWorkflowOverrides] = useState<
    Record<string, AutomationWorkflow>
  >({});
  const [triggeringId, setTriggeringId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const workflows = useMemo(() => {
    const base = fetchedWorkflows ?? [];
    return base.map((wf) => workflowOverrides[wf._id] ?? wf);
  }, [fetchedWorkflows, workflowOverrides]);

  const filteredWorkflows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workflows.filter((wf) => {
      if (filterType === 'active' && !wf.isActive) return false;
      if (filterType !== 'all' && filterType !== 'active' && wf.workflowType !== filterType) {
        return false;
      }
      if (!q) return true;
      return (
        wf.workflowName.toLowerCase().includes(q) ||
        (wf.description ?? '').toLowerCase().includes(q) ||
        (wf.webhookUrl ?? '').toLowerCase().includes(q)
      );
    });
  }, [workflows, filterType, searchQuery]);

  const stats = useMemo(() => {
    const total = workflows.length;
    const active = workflows.filter((w) => w.isActive).length;
    const running = workflows.filter((w) => w.status === 'running').length;
    const measured = workflows.filter(
      (w) => typeof w.successRate === 'number',
    );
    const avgSuccessRate =
      measured.length > 0
        ? `${(
            measured.reduce((sum, w) => sum + (w.successRate ?? 0), 0) /
            measured.length
          ).toFixed(1)}%`
        : '—';
    const totalScanned = workflows.reduce(
      (sum, w) => sum + (w.scannedDocumentsCount ?? 0),
      0,
    );

    return { total, active, running, avgSuccessRate, totalScanned };
  }, [workflows]);

  const handleToggleWorkflow = async (wf: AutomationWorkflow) => {
    const nextActive = !wf.isActive;
    const updated: AutomationWorkflow = {
      ...wf,
      isActive: nextActive,
      status: nextActive ? (wf.status === 'idle' ? 'success' : wf.status) : 'idle',
      updatedAt: new Date().toISOString(),
    };

    setWorkflowOverrides((prev) => ({ ...prev, [wf._id]: updated }));

    try {
      await apiClient.patch(`/automation/${wf._id}`, { isActive: nextActive });
      await refetch();
      setBanner({
        type: 'success',
        message: `${nextActive ? 'Đã kích hoạt' : 'Đã tạm dừng'} luồng "${wf.workflowName}".`,
      });
    } catch (error) {
      setWorkflowOverrides((prev) => {
        const next = { ...prev };
        delete next[wf._id];
        return next;
      });
      setBanner({
        type: 'error',
        message: `Không thể cập nhật trạng thái "${wf.workflowName}": ${normalizeApiError(error)}`,
      });
    }
  };

  const handleTriggerNow = async (wf: AutomationWorkflow) => {
    setTriggeringId(wf._id);
    setBanner(null);

    const startTime = new Date().toISOString();
    setWorkflowOverrides((prev) => ({
      ...prev,
      [wf._id]: {
        ...wf,
        isActive: true,
        status: 'running',
        triggerSource: 'manual',
        startedAt: startTime,
      },
    }));

    try {
      const res = await apiClient.post<{
        success: boolean;
        workflow?: AutomationWorkflow;
        details?: Record<string, unknown>;
      }>(
        `/automation/${wf._id}/trigger`,
        { triggerSource: 'manual' },
        { timeoutMs: 30_000 },
      );

      const triggerResult = res.data;
      if (triggerResult?.workflow) {
        setWorkflowOverrides((prev) => ({
          ...prev,
          [wf._id]: triggerResult.workflow!,
        }));
      }
      await Promise.all([refetch(), refetchExecutions()]);

      if (triggerResult?.success === false) {
        const errReason =
          typeof triggerResult.details?.error === 'string' && triggerResult.details.error
            ? triggerResult.details.error
            : 'Dịch vụ xử lý nền tạm thời chưa sẵn sàng.';
        setBanner({
          type: 'error',
          message: `Thực thi "${wf.workflowName}" chưa thành công: ${errReason}`,
        });
      } else {
        setBanner({
          type: 'success',
          message: `Đã thực thi thành công "${wf.workflowName}" (${formatDuration(triggerResult?.workflow?.durationMs)}).`,
        });
      }
    } catch (error) {
      setWorkflowOverrides((prev) => {
        const next = { ...prev };
        delete next[wf._id];
        return next;
      });
      setBanner({
        type: 'error',
        message: `Lỗi kích hoạt "${wf.workflowName}": ${normalizeApiError(error)}`,
      });
    } finally {
      setTriggeringId(null);
    }
  };

  const handleRefreshAll = async () => {
    await Promise.all([refetch(), refetchExecutions()]);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-ink">
              Quy tắc vận hành tự động
            </h1>
            <span className="rounded-md border border-border-subtle bg-surface-muted px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
              {stats.total} quy tắc
            </span>
          </div>
          <p className="mt-1 text-sm text-ink-secondary">
            Quản lý các tác vụ bảo vệ, phân loại AI và nhắc lịch chạy tự động trong hệ thống.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border-subtle bg-surface-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('workflows')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer',
                activeTab === 'workflows'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink',
              ].join(' ')}
            >
              <Sparkles className="h-3.5 w-3.5" />
              Quy tắc
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('executions')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer',
                activeTab === 'executions'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-secondary hover:text-ink',
              ].join(' ')}
            >
              <History className="h-3.5 w-3.5" />
              Lịch sử ({executionHistory?.length ?? 0})
            </button>
          </div>

          <Button
            variant="secondary"
            size="md"
            onClick={() => void handleRefreshAll()}
            leftIcon={<RefreshCw className="h-4 w-4" />}
          >
            Đồng bộ
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          role="status"
          className={[
            'flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm',
            banner.type === 'error'
              ? 'border-danger-border bg-danger-soft text-danger-text'
              : 'border-success-border bg-success-soft text-success-text',
          ].join(' ')}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'error' ? (
              <AlertTriangle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{banner.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium opacity-75 hover:opacity-100 cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}

      {/* Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 overflow-hidden rounded-2xl border border-border-subtle bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
        <StatCard
          title="Tổng quy tắc"
          value={stats.total}
          tone="cyan"
          loading={loading}
          icon={<Sparkles className="h-5 w-5" />}
          subtitle="Đang cấu hình trong hệ thống"
        />
        <StatCard
          title="Đang kích hoạt"
          value={`${stats.active}/${stats.total}`}
          tone="emerald"
          loading={loading}
          icon={<Power className="h-5 w-5" />}
          subtitle={`${stats.running} luồng đang chạy`}
        />
        <StatCard
          title="Tỷ lệ thành công TB"
          value={stats.avgSuccessRate}
          tone="emerald"
          loading={loading}
          icon={<Activity className="h-5 w-5" />}
          subtitle="SLA tự động hóa"
        />
        <StatCard
          title="Tệp đã xử lý tự động"
          value={stats.totalScanned}
          tone="default"
          loading={loading}
          icon={<Bot className="h-5 w-5" />}
          subtitle="Tất cả lần thực thi"
        />
      </div>

      {activeTab === 'workflows' ? (
        <>
          {/* Filter & Search Bar */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: 'Tất cả' },
                  { key: 'active', label: 'Đang bật' },
                  { key: 'health_scanner', label: 'Giám sát & Kiểm toán' },
                  { key: 'auto_remediation', label: 'Phản ứng sự cố' },
                  { key: 'renewal_reminder', label: 'Hợp đồng & Khôi phục' },
                  { key: 'workflow_monitor', label: 'Xử lý AI & Hệ thống' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilterType(item.key)}
                  className={[
                    'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    filterType === item.key
                      ? 'border-brand bg-brand text-brand-foreground shadow-2xs'
                      : 'border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink',
                  ].join(' ')}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm quy tắc tự động..."
                className="h-9 w-full rounded-lg border border-border-strong bg-surface pl-8 pr-3 text-xs text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>
          </div>

          {/* Workflow Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <CardSkeleton key={i} lines={4} showFooter />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {filteredWorkflows.map((wf) => {
                const hasSuccessRate = typeof wf.successRate === 'number';
                const successRate = hasSuccessRate ? wf.successRate! : 0;
                const isTriggering = triggeringId === wf._id;

                return (
                  <article
                    key={wf._id}
                    className={[
                      'flex flex-col justify-between rounded-xl border bg-surface p-5 transition-colors',
                      wf.isActive
                        ? 'border-border-subtle hover:border-border-strong'
                        : 'border-border-subtle opacity-75',
                    ].join(' ')}
                  >
                    <div className="space-y-4">
                      {/* Card Top */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-border-subtle bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-ink-secondary">
                              {WORKFLOW_TYPE_LABELS[wf.workflowType]}
                            </span>
                            <Badge
                              status={wf.status}
                              showDot
                              pulse={wf.status === 'running'}
                            />
                          </div>

                          <h2 className="text-sm font-semibold text-ink">
                            {wf.workflowName.replace(/^DocuGuard\s*[—-]\s*/i, '')}
                          </h2>
                          <p className="text-xs leading-relaxed text-ink-secondary">
                            {wf.description ?? 'Tác vụ bảo vệ tự động của hệ thống.'}
                          </p>
                        </div>

                        {/* Toggle Switch */}
                        <button
                          type="button"
                          role="switch"
                          aria-checked={wf.isActive}
                          aria-label={`Bật/tắt ${wf.workflowName}`}
                          onClick={() => void handleToggleWorkflow(wf)}
                          className={[
                            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand cursor-pointer',
                            wf.isActive ? 'bg-brand' : 'bg-border-strong',
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'inline-block h-4 w-4 transform rounded-full bg-surface shadow-xs transition-transform',
                              wf.isActive ? 'translate-x-6' : 'translate-x-1',
                            ].join(' ')}
                          />
                        </button>
                      </div>

                      {/* Execution Metadata */}
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="flex items-center gap-1 text-ink-muted">
                            <Clock className="h-3.5 w-3.5" />
                            Lần chạy gần nhất
                          </p>
                          <p className="mt-1 font-mono font-medium text-ink">
                            {formatDateTime(wf.lastRunAt ?? wf.startedAt)}
                          </p>
                        </div>

                        <div>
                          <p className="flex items-center gap-1 text-ink-muted">
                            {wf.scheduleCron ? (
                              <CalendarClock className="h-3.5 w-3.5" />
                            ) : (
                              <Zap className="h-3.5 w-3.5" />
                            )}
                            Lịch vận hành
                          </p>
                          <p className="mt-1 font-medium text-ink">
                            {formatScheduleLabel(wf.scheduleCron)}
                          </p>
                        </div>
                      </div>

                      {/* Success Rate Progress */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-ink-secondary">
                            Tỷ lệ thành công
                          </span>
                          <span className="font-mono font-semibold text-success-text tabular-nums">
                            {hasSuccessRate ? `${successRate}%` : 'Chưa chạy'}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            style={{ width: `${successRate}%` }}
                            className="h-full rounded-full bg-success-dot transition-all duration-300"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle pt-4">
                      <div className="flex items-center gap-4 text-xs text-ink-muted tabular-nums">
                        <span>
                          Quét:{' '}
                          <strong className="text-ink">
                            {wf.scannedDocumentsCount ?? 0}
                          </strong>
                        </span>
                        <span>
                          Cảnh báo:{' '}
                          <strong className="text-ink">
                            {wf.incidentsCreatedCount ?? 0}
                          </strong>
                        </span>
                        <span>
                          Thời lượng:{' '}
                          <strong className="font-mono text-ink">
                            {formatDuration(wf.durationMs)}
                          </strong>
                        </span>
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        loading={isTriggering}
                        onClick={() => void handleTriggerNow(wf)}
                        leftIcon={<Play className="h-3.5 w-3.5" />}
                      >
                        {isTriggering ? 'Đang chạy...' : 'Chạy ngay'}
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Execution History */
        <div className="overflow-hidden rounded-xl border border-border-subtle bg-surface">
          <div className="flex items-center justify-between border-b border-border-subtle px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-ink">
                Lịch sử hoạt động tự động
              </h2>
              <p className="text-xs text-ink-secondary">
                Ghi nhận toàn bộ các lượt xử lý định kỳ và sự kiện tự động trong hệ thống.
              </p>
            </div>
          </div>

          {executionsLoading ? (
            <div className="p-6 text-center text-xs text-ink-muted">
              Đang tải lịch sử thực thi...
            </div>
          ) : (executionHistory?.length ?? 0) === 0 ? (
            <div className="p-10 text-center text-xs text-ink-muted">
              Chưa có bản ghi nào. Hãy bấm &ldquo;Chạy ngay&rdquo; để ghi nhận lượt thực thi đầu tiên.
            </div>
          ) : (
            <div className="divide-y divide-border-subtle">
              {(executionHistory ?? []).map((exec) => (
                <div
                  key={exec._id}
                  className="flex flex-col gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status={exec.status as AutomationWorkflow['status']} showDot />
                      <span className="font-semibold text-ink">
                        {exec.workflowName}
                      </span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {exec.triggerSource}
                      </span>
                    </div>
                    {exec.errorDetails && (
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-danger-text">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        {exec.errorDetails}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 font-mono text-[11px] text-ink-muted shrink-0">
                    <span>{formatDuration(exec.durationMs)}</span>
                    <span>{formatDateTime(exec.startedAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
