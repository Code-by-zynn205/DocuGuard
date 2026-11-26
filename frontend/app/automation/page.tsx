'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  History,
  Play,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  Webhook,
  Workflow,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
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
  health_scanner: 'Health & Audit',
  auto_remediation: 'Auto-Remediation',
  renewal_reminder: 'Contract & Recovery',
  workflow_monitor: 'AI & Error Guard',
};

const WORKFLOW_TOPOLOGY: Record<string, string[]> = {
  'wf-health-scanner': ['Cron 02:00 / Webhook', 'SHA-256 Scan', 'Score & Risk IF', 'Incident + Drive'],
  'wf-incident-resolution': ['Tamper Webhook', 'Severity Triage', 'Quarantine File', 'Gmail Alert'],
  'wf-safe-recovery': ['Recovery Webhook', 'Confidential IF', 'Gmail 1-Click', 'Restore Backup'],
  'wf-web-clipper': ['Extension Webhook', 'Groq Llama 3.3', 'SHA-256 Seal', 'Vault + Drive'],
  'wf-pdf-classify': ['Upload Webhook', 'PDF Text Extract', 'Groq Classifier', 'Auto-Rename'],
  'wf-invoice-audit': ['Invoice Webhook', 'AI VAT Parser', 'Anomaly Check', 'Audit Ledger'],
  'wf-contract-expiry-sentinel': ['Cron 08:00', 'Vault Query', 'SLA <=7d/30d', 'Renewal Incident'],
  'wf-error-dead-letter-guard': ['n8n Error Trigger', 'Normalize Context', 'Dead-Letter API', 'Critical Audit'],
};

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
    isMock,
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
  const [copiedId, setCopiedId] = useState<string | null>(null);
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
    const avgSuccessRate =
      total > 0
        ? (
            workflows.reduce((sum, w) => sum + (w.successRate ?? 100), 0) /
            total
          ).toFixed(1)
        : '100.0';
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
    } catch {
      // Giữ trạng thái cục bộ nếu đang ở chế độ sandbox
    }

    setBanner({
      type: 'success',
      message: `${nextActive ? 'Đã kích hoạt' : 'Đã tạm dừng'} luồng "${wf.workflowName}".`,
    });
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
      if (isMock) {
        await new Promise((r) => setTimeout(r, 850));
        const endTime = new Date().toISOString();
        const durationMs = 850;
        setWorkflowOverrides((prev) => ({
          ...prev,
          [wf._id]: {
            ...wf,
            isActive: true,
            status: 'success',
            triggerSource: 'manual',
            scannedDocumentsCount: (wf.scannedDocumentsCount ?? 0) + 3,
            healthyCount: (wf.healthyCount ?? 0) + 3,
            lastRunAt: endTime,
            startedAt: startTime,
            completedAt: endTime,
            durationMs,
            updatedAt: endTime,
          },
        }));
        setBanner({
          type: 'success',
          message: `Đã chạy mô phỏng "${wf.workflowName}" trong ${formatDuration(durationMs)}.`,
        });
        return;
      }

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
            : 'Kiểm tra workflow đã Publish/Active trên n8n chưa.';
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

  const handleCopyCurl = (wf: AutomationWorkflow) => {
    const path = wf.webhookUrl ?? `/webhook/${wf._id}`;
    const cmd = `curl -X POST http://localhost:5678${path} -H "Content-Type: application/json" -H "X-DocuGuard-Secret: $N8N_WEBHOOK_SECRET" -d '{"triggerSource":"manual"}'`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(cmd);
      setCopiedId(wf._id);
      setTimeout(() => setCopiedId((prev) => (prev === wf._id ? null : prev)), 2000);
    }
  };

  const handleRefreshAll = async () => {
    await Promise.all([refetch(), refetchExecutions()]);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 dark:text-white">
              n8n Automation Studio
            </h1>
            <span className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
              {stats.total} pipelines
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            Điều phối luồng tự động hóa, theo dõi topology từng node, lịch sử thực thi và Global Error Guard chuẩn n8n-io/n8n.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('workflows')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer',
                activeTab === 'workflows'
                  ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white',
              ].join(' ')}
            >
              <Workflow className="h-3.5 w-3.5" />
              Workflows
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('executions')}
              className={[
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors cursor-pointer',
                activeTab === 'executions'
                  ? 'bg-zinc-950 text-white dark:bg-zinc-100 dark:text-zinc-950'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white',
              ].join(' ')}
            >
              <History className="h-3.5 w-3.5" />
              Executions ({executionHistory?.length ?? 0})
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
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border-y border-slate-200/80 dark:border-white/[0.07] divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-white/[0.07]">
        <StatCard
          title="Tổng Workflows"
          value={stats.total}
          tone="cyan"
          loading={loading}
          icon={<Workflow className="h-5 w-5" />}
          subtitle="n8n + Dead-Letter Guard"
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
          value={`${stats.avgSuccessRate}%`}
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
                  { key: 'health_scanner', label: 'Health & Audit' },
                  { key: 'auto_remediation', label: 'Auto-Remediation' },
                  { key: 'renewal_reminder', label: 'Contract & Recovery' },
                  { key: 'workflow_monitor', label: 'AI & Error Guard' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setFilterType(item.key)}
                  className={[
                    'rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                    filterType === item.key
                      ? 'border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-950'
                      : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white',
                  ].join(' ')}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm workflow hoặc webhook..."
                className="h-9 w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113] pl-8 pr-3 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          {/* Workflow Cards Grid */}
          {loading ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-64 animate-pulse rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111113]"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              {filteredWorkflows.map((wf) => {
                const successRate = wf.successRate ?? 100;
                const isTriggering = triggeringId === wf._id;
                const nodes = WORKFLOW_TOPOLOGY[wf._id] ?? [
                  'Webhook Trigger',
                  'DocuGuard Engine',
                  'Policy Router',
                  'Audit & Notify',
                ];

                return (
                  <article
                    key={wf._id}
                    className={[
                      'flex flex-col justify-between rounded-xl border bg-white dark:bg-[#111113] p-5 transition-colors',
                      wf.isActive
                        ? 'border-zinc-200/80 dark:border-zinc-800/80 hover:border-zinc-300 dark:hover:border-zinc-700'
                        : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-75',
                    ].join(' ')}
                  >
                    <div className="space-y-4">
                      {/* Card Top */}
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-2 py-0.5 text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                              {WORKFLOW_TYPE_LABELS[wf.workflowType]}
                            </span>
                            <Badge
                              status={wf.status}
                              showDot
                              pulse={wf.status === 'running'}
                            />
                          </div>

                          <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                            {wf.workflowName}
                          </h2>
                          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                            {wf.description ?? 'Luồng tự động hóa bảo mật DocuGuard.'}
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
                            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 cursor-pointer',
                            wf.isActive
                              ? 'bg-teal-600'
                              : 'bg-zinc-300 dark:bg-zinc-700',
                          ].join(' ')}
                        >
                          <span
                            className={[
                              'inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform',
                              wf.isActive ? 'translate-x-6' : 'translate-x-1',
                            ].join(' ')}
                          />
                        </button>
                      </div>

                      {/* n8n Node Pipeline Preview */}
                      <div className="rounded-lg border border-zinc-200/80 dark:border-zinc-800/80 bg-zinc-50 dark:bg-zinc-950/70 p-3">
                        <div className="mb-2 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                          <span>Pipeline Topology</span>
                          <span>{wf.webhookUrl ?? '/webhook'}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {nodes.map((node, idx) => (
                            <div key={node} className="flex items-center gap-1.5">
                              <span
                                className={[
                                  'rounded-md border px-2 py-1 font-mono text-[11px] font-medium transition-colors',
                                  isTriggering
                                    ? 'border-teal-500/40 bg-teal-500/10 text-teal-700 dark:text-teal-300'
                                    : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300',
                                ].join(' ')}
                              >
                                {node}
                              </span>
                              {idx < nodes.length - 1 && (
                                <ArrowRight className="h-3 w-3 shrink-0 text-zinc-400" />
                              )}
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Execution Metadata */}
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="flex items-center gap-1 text-zinc-400">
                            <Clock className="h-3.5 w-3.5" />
                            Lần chạy gần nhất
                          </p>
                          <p className="mt-1 font-mono font-medium text-zinc-800 dark:text-zinc-200">
                            {formatDateTime(wf.lastRunAt ?? wf.startedAt)}
                          </p>
                        </div>

                        <div>
                          <p className="flex items-center gap-1 text-zinc-400">
                            {wf.scheduleCron ? (
                              <CalendarClock className="h-3.5 w-3.5" />
                            ) : (
                              <Webhook className="h-3.5 w-3.5" />
                            )}
                            Cơ chế kích hoạt
                          </p>
                          <p className="mt-1 font-mono font-medium text-zinc-800 dark:text-zinc-200">
                            {wf.scheduleCron
                              ? `CRON (${wf.scheduleCron})`
                              : `Webhook (${wf.triggerSource})`}
                          </p>
                        </div>
                      </div>

                      {/* Success Rate Progress */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-zinc-600 dark:text-zinc-400">
                            Tỷ lệ thành công
                          </span>
                          <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            {successRate}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                          <div
                            style={{ width: `${successRate}%` }}
                            className="h-full rounded-full bg-teal-600 dark:bg-teal-400 transition-all duration-300"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Card Footer */}
                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 dark:border-zinc-800/80 pt-4">
                      <div className="flex items-center gap-4 text-xs text-zinc-500 tabular-nums">
                        <span>
                          Quét:{' '}
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {wf.scannedDocumentsCount ?? 0}
                          </strong>
                        </span>
                        <span>
                          Sự cố:{' '}
                          <strong className="text-zinc-800 dark:text-zinc-200">
                            {wf.incidentsCreatedCount ?? 0}
                          </strong>
                        </span>
                        <span>
                          Thời lượng:{' '}
                          <strong className="font-mono text-zinc-800 dark:text-zinc-200">
                            {formatDuration(wf.durationMs)}
                          </strong>
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyCurl(wf)}
                          title="Sao chép lệnh cURL gọi webhook n8n"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 px-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                        >
                          {copiedId === wf._id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-500" />
                              Đã chép
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              cURL
                            </>
                          )}
                        </button>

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
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      ) : (
        /* Execution History Inspector (n8n Executions Tab Pattern) */
        <div className="overflow-hidden rounded-xl border border-zinc-200/80 dark:border-zinc-800/80 bg-white dark:bg-[#111113]">
          <div className="flex items-center justify-between border-b border-zinc-200/80 dark:border-zinc-800/80 px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Lịch sử Thực thi (Execution Log &amp; Dead-Letter)
              </h2>
              <p className="text-xs text-zinc-500">
                Ghi nhận toàn bộ lần chạy n8n và lỗi được bắt bởi Global Error Trigger.
              </p>
            </div>
          </div>

          {executionsLoading ? (
            <div className="p-6 text-center text-xs text-zinc-500">
              Đang tải lịch sử thực thi...
            </div>
          ) : (executionHistory?.length ?? 0) === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-500">
              Chưa có bản ghi thực thi nào. Hãy bấm &ldquo;Chạy ngay&rdquo; ở tab Workflows để ghi nhận log đầu tiên.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {(executionHistory ?? []).map((exec) => (
                <div
                  key={exec._id}
                  className="flex flex-col gap-2 px-5 py-3.5 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge status={exec.status as AutomationWorkflow['status']} showDot />
                      <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {exec.workflowName}
                      </span>
                      <span className="font-mono text-[11px] text-zinc-400">
                        {exec.triggerSource}
                      </span>
                    </div>
                    {exec.errorDetails && (
                      <p className="flex items-center gap-1.5 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                        <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                        {exec.errorDetails}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-4 font-mono text-[11px] text-zinc-500 shrink-0">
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
