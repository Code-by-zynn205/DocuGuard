'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  ExternalLink,
  FileCode2,
  FolderSync,
  Globe,
  Inbox,
  Mail,
  Puzzle,
  RefreshCw,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/Button';
import { DOCUMENT_CATEGORY_LABELS } from '@/constants';
import { useToast } from '@/hooks/useToast';
import { apiClient, getApiBaseUrl } from '@/lib/api';
import { getAuthToken, getAuthUser, getRefreshToken } from '@/lib/auth';
import type { Document, DocumentCategory } from '@/types';

interface GoogleStatus {
  googleConfigured: boolean;
  connected: boolean;
  connectedEmail: string | null;
  connectedName: string | null;
  driveSyncedAt: string | null;
  syncedDocumentsCount: number;
}

interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  webViewLink?: string;
}

interface DriveInboxStatus {
  connected?: boolean;
  inboxFolderId?: string | null;
  inboxFolderName?: string;
  inboxWebViewLink?: string | null;
  pendingCount: number;
  ingestedCount: number;
  lastIngestedAt?: string | null;
}

interface DriveInboxIngestResult {
  ingestedCount?: number;
  createdCount?: number;
  ocrCount?: number;
  ocrProcessedCount?: number;
  scannedCount?: number;
  skippedCount?: number;
  failedCount?: number;
  inboxWebViewLink?: string | null;
  message?: string;
}

function encodeBase64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return window.btoa(binary);
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback sang textarea nếu trình duyệt chặn Clipboard API
    }
  }

  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const copied = document.execCommand('copy');
  textarea.remove();
  return copied;
}

export default function DriveClipperPage() {
  const toast = useToast();
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const [inboxStatus, setInboxStatus] = useState<DriveInboxStatus | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [clips, setClips] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [ingestingInbox, setIngestingInbox] = useState(false);
  const [testingGmail, setTestingGmail] = useState(false);
  const [clipping, setClipping] = useState(false);
  const [copiedExtCode, setCopiedExtCode] = useState(false);

  const [selectedText, setSelectedText] = useState('');
  const [pageTitle, setPageTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourcePlatform, setSourcePlatform] = useState<'google' | 'facebook' | 'web'>('web');
  const [notifyGmail, setNotifyGmail] = useState(false);

  const currentUser = getAuthUser();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statusRes, clipsRes, inboxRes] = await Promise.all([
        apiClient.get<GoogleStatus>('/google/status').catch(() => null),
        apiClient.get<Document[]>('/web-clipper/clips').catch(() => null),
        apiClient.get<DriveInboxStatus>('/google/drive/inbox/status').catch(() => null),
      ]);

      if (statusRes?.data) {
        setStatus(statusRes.data);
        if (statusRes.data.connected) {
          const filesRes = await apiClient
            .get<DriveFileItem[]>('/google/drive/files')
            .catch(() => null);
          if (Array.isArray(filesRes?.data)) {
            setDriveFiles(filesRes.data);
          }
        } else {
          setDriveFiles([]);
        }
      }

      if (inboxRes?.data) {
        setInboxStatus(inboxRes.data);
      }

      if (Array.isArray(clipsRes?.data)) {
        setClips(clipsRes.data);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const handleConnectGoogle = () => {
    const apiBase = getApiBaseUrl();
    window.location.assign(new URL(`${apiBase}/api/auth/google`));
  };

  const handleSyncDrive = async () => {
    setSyncingDrive(true);
    try {
      const res = await apiClient.post<{
        scannedFiles: number;
        createdCount: number;
        verifiedCount: number;
        tamperedCount: number;
      }>('/google/drive/sync', { email: currentUser?.email }, { timeoutMs: 60_000 });
      toast.success(
        `Đã quét ${res.data.scannedFiles} tệp Drive: thêm mới ${res.data.createdCount}, nguyên vẹn ${res.data.verifiedCount}, cảnh báo ${res.data.tamperedCount}.`,
      );
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Chưa có tài khoản Google kết nối Drive.');
    } finally {
      setSyncingDrive(false);
    }
  };

  const handleIngestInbox = async () => {
    setIngestingInbox(true);
    try {
      const res = await apiClient.post<DriveInboxIngestResult>(
        '/google/drive/inbox/ingest',
        { email: currentUser?.email || status?.connectedEmail || undefined },
        { timeoutMs: 90_000 },
      );
      const data = res.data || {};
      const ingested = data.ingestedCount ?? data.createdCount ?? 0;
      const ocrCount = data.ocrCount ?? data.ocrProcessedCount ?? 0;
      const skipped = data.skippedCount ?? 0;

      if (ingested > 0) {
        const ocrSuffix = ocrCount > 0 ? ` (trong đó đã đọc OCR ${ocrCount} ảnh/bản scan)` : '';
        const skippedSuffix = skipped > 0 ? `, bỏ qua ${skipped} tệp đã có` : '';
        toast.success(
          `Đã tự động nhập kho ${ingested} tệp từ DocuGuard INBOX${ocrSuffix}${skippedSuffix}!`,
        );
      } else if (data.message) {
        toast.info(data.message);
      } else {
        toast.info('Hộp thư DocuGuard INBOX hiện chưa có tệp mới nào cần xử lý.');
      }

      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Không thể quét hộp thư DocuGuard INBOX lúc này.',
      );
    } finally {
      setIngestingInbox(false);
    }
  };

  const handleTestGmail = async () => {
    setTestingGmail(true);
    try {
      const res = await apiClient.post<{ sent: boolean; reason?: string }>(
        '/google/gmail/test',
        { email: status?.connectedEmail || currentUser?.email },
        { timeoutMs: 25_000 },
      );
      if (res.data.sent) {
        toast.success('Đã gửi email kiểm tra qua Gmail thành công!');
      } else {
        toast.warning(res.data.reason || 'Chưa kết nối tài khoản Gmail.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không gửi được Gmail kiểm tra.');
    } finally {
      setTestingGmail(false);
    }
  };

  const handleCopyExtensionCode = async () => {
    const accessToken = getAuthToken();
    if (!accessToken) {
      toast.error('Bạn cần đăng nhập DocuGuard trước khi sao chép mã kết nối tiện ích.');
      return;
    }

    const refreshToken = getRefreshToken();
    const user = getAuthUser();
    const apiBaseUrl = getApiBaseUrl();

    const connectionData = {
      accessToken,
      refreshToken: refreshToken || undefined,
      apiBaseUrl,
      user: user
        ? {
            email: user.email,
            fullName: user.fullName,
          }
        : undefined,
    };

    const code = `dg_ext_${encodeBase64Utf8(JSON.stringify(connectionData))}`;
    const copied = await copyTextToClipboard(code);

    if (!copied) {
      toast.error('Không thể tự động sao chép vào bộ nhớ tạm. Vui lòng thử lại.');
      return;
    }

    setCopiedExtCode(true);
    toast.success(
      'Đã sao chép mã kết nối! Mở tiện ích DocuGuard trên Chrome và dán mã để lưu trực tiếp từ Facebook/Web.',
    );
    window.setTimeout(() => setCopiedExtCode(false), 2500);
  };

  const handleSubmitClip = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedText.trim()) return;
    setClipping(true);
    try {
      const res = await apiClient.post<{
        document: Document;
        classification: {
          category: DocumentCategory;
          department: string;
          isConfidential?: boolean;
        };
        driveSynced: boolean;
      }>(
        '/web-clipper/clip',
        {
          selectedText,
          pageTitle: pageTitle || 'Đoạn trích từ trình duyệt',
          sourceUrl,
          sourcePlatform,
          userEmail: currentUser?.email || status?.connectedEmail || undefined,
          saveToDrive: true,
          notifyGmail,
        },
        { timeoutMs: 30_000 },
      );
      const catLabel =
        DOCUMENT_CATEGORY_LABELS[res.data.classification.category] ||
        res.data.classification.category;
      const confidentialSuffix = res.data.classification.isConfidential
        ? ' · Phát hiện dữ liệu nhạy cảm'
        : '';
      toast.success(
        `AI đã phân loại [${catLabel}] & lưu thành công${res.data.driveSynced ? ' + đồng bộ Drive' : ''}${confidentialSuffix}!`,
      );
      setSelectedText('');
      setPageTitle('');
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu đoạn dữ liệu.');
    } finally {
      setClipping(false);
    }
  };

  const isInboxConnected = Boolean(inboxStatus?.connected ?? status?.connected);

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Google Drive &amp; Lưu web thông minh
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Đồng bộ Google Drive bằng tài khoản Gmail, hộp thư đến tự động và lưu nhanh đoạn nội dung từ Google/Facebook.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <Button
            variant="secondary"
            leftIcon={<Mail className="h-4 w-4" />}
            loading={testingGmail}
            onClick={handleTestGmail}
          >
            Kiểm tra gửi Gmail
          </Button>
          <Button
            variant="primary"
            leftIcon={<FolderSync className="h-4 w-4" />}
            loading={syncingDrive}
            onClick={handleSyncDrive}
          >
            Đồng bộ &amp; Quét Drive
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-2xl border border-border-subtle bg-surface divide-y sm:divide-y-0 sm:divide-x divide-border-subtle">
        <StatCard
          title="Kết nối Gmail & Drive"
          value={status?.connected ? 'Đã kết nối' : 'Chưa kết nối'}
          subtitle={status?.connectedEmail || 'Bấm để cấp quyền Google'}
          icon={<Cloud className="h-5 w-5" />}
          tone={status?.connected ? 'emerald' : 'amber'}
          loading={loading}
          actionLabel={status?.connected ? 'Kiểm tra' : 'Kết nối ngay'}
          onClick={() => {
            if (!status?.connected) {
              handleConnectGoogle();
            } else {
              void handleTestGmail();
            }
          }}
        />
        <StatCard
          title="Tệp Drive được bảo vệ"
          value={status?.syncedDocumentsCount ?? 0}
          subtitle="Đã tạo chữ ký SHA-256"
          icon={<ShieldCheck className="h-5 w-5" />}
          tone="cyan"
          loading={loading}
          href="/documents"
          actionLabel="Xem trong kho"
        />
        <StatCard
          title="Dữ liệu Lưu web"
          value={clips.length}
          subtitle="Từ Google, Facebook & Web"
          icon={<Sparkles className="h-5 w-5" />}
          tone="default"
          loading={loading}
          actionLabel="Xem bản lưu"
          onClick={() => {
            document
              .getElementById('web-clipper-section')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />
        <StatCard
          title="Lần đồng bộ gần nhất"
          value={
            status?.driveSyncedAt
              ? new Date(status.driveSyncedAt).toLocaleTimeString('vi-VN')
              : 'Chưa đồng bộ'
          }
          subtitle={
            status?.googleConfigured
              ? 'Kết nối Google đã sẵn sàng'
              : 'Chưa cấu hình kết nối Google'
          }
          icon={<RefreshCw className="h-5 w-5" />}
          tone="emerald"
          loading={loading}
          actionLabel="Đồng bộ ngay"
          onClick={() => void handleSyncDrive()}
        />
      </div>

      {/* Hộp thư đến tự động (DocuGuard INBOX trên Google Drive) */}
      <section className="rounded-2xl border border-border-subtle bg-surface p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-brand-border bg-brand-soft text-brand-text">
                <Inbox className="h-4 w-4" />
              </span>
              <h2 className="text-base font-bold text-ink">
                Hộp thư đến tự động (DocuGuard INBOX trên Google Drive)
              </h2>
              <span
                className={[
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  isInboxConnected
                    ? 'border-success-border bg-success-soft text-success-text'
                    : 'border-warning-border bg-warning-soft text-warning-text',
                ].join(' ')}
              >
                {isInboxConnected ? 'Sẵn sàng tự động' : 'Chưa kết nối Drive'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-ink-secondary">
              Chỉ tự động xử lý &amp; sắp xếp tệp bạn thả vào thư mục DocuGuard INBOX (hỗ trợ đọc chữ trong ảnh/bản scan), không tác động tới các tệp cũ khác trên Drive.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isInboxConnected && inboxStatus?.inboxWebViewLink ? (
              <a
                href={inboxStatus.inboxWebViewLink}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-hover"
              >
                <span>Mở thư mục DocuGuard INBOX</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            ) : !isInboxConnected ? (
              <Button variant="secondary" size="sm" onClick={handleConnectGoogle}>
                Kết nối Google Drive
              </Button>
            ) : null}

            <Button
              variant="primary"
              size="sm"
              leftIcon={<ScanSearch className="h-4 w-4" />}
              loading={ingestingInbox}
              disabled={!isInboxConnected}
              onClick={() => void handleIngestInbox()}
            >
              Quét hộp thư INBOX ngay
            </Button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-subtle px-4 py-3">
            <div>
              <p className="text-xs font-medium text-ink-secondary">Tệp đang chờ trong INBOX</p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Chờ AI đọc nội dung, phân loại &amp; niêm phong SHA-256
              </p>
            </div>
            <span className="font-mono text-2xl font-bold text-ink tabular-nums">
              {loading ? '—' : (inboxStatus?.pendingCount ?? 0)}
            </span>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-subtle px-4 py-3">
            <div>
              <p className="text-xs font-medium text-ink-secondary">
                Tệp đã tự động nhập kho từ INBOX
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                Đã lưu trữ an toàn và sắp xếp theo danh mục trên Drive
              </p>
            </div>
            <span className="font-mono text-2xl font-bold text-success-text tabular-nums">
              {loading ? '—' : (inboxStatus?.ingestedCount ?? 0)}
            </span>
          </div>
        </div>
      </section>

      <div id="web-clipper-section" className="grid grid-cols-1 gap-5 lg:grid-cols-2 scroll-mt-20">
        {/* Form Smart Web Clipper */}
        <div className="rounded-2xl border border-border-subtle bg-surface p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink">
              <Sparkles className="h-5 w-5 text-brand-text" />
              Trình lưu nhanh nội dung web bằng AI
            </h2>
            {!status?.connected && (
              <Button variant="secondary" size="sm" onClick={handleConnectGoogle}>
                Kết nối Gmail/Drive
              </Button>
            )}
          </div>

          {/* Thanh kết nối nhanh Tiện ích trình duyệt */}
          <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-brand-border bg-brand-soft/40 p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <Puzzle className="h-3.5 w-3.5 shrink-0 text-brand-text" />
                Kết nối Tiện ích trình duyệt (Facebook / Web)
              </p>
              <p className="mt-0.5 text-[11px] leading-snug text-ink-secondary">
                Tải thư mục{' '}
                <code className="rounded border border-border-subtle bg-surface px-1 py-0.5 font-mono text-[10px] text-ink">
                  chrome-extension/
                </code>{' '}
                vào Chrome/Edge, rồi sao chép mã bên cạnh để dán vào tiện ích.
              </p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0"
              leftIcon={
                copiedExtCode ? (
                  <Check className="h-3.5 w-3.5 text-success-text" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )
              }
              onClick={() => void handleCopyExtensionCode()}
            >
              {copiedExtCode ? 'Đã sao chép mã' : 'Sao chép mã kết nối tiện ích'}
            </Button>
          </div>

          <form onSubmit={handleSubmitClip} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Nền tảng nguồn
                </label>
                <select
                  value={sourcePlatform}
                  onChange={(e) => setSourcePlatform(e.target.value as 'google' | 'facebook' | 'web')}
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                >
                  <option value="facebook">Facebook</option>
                  <option value="google">Google</option>
                  <option value="web">Trang web khác</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                  Tiêu đề trang (tuỳ chọn)
                </label>
                <input
                  type="text"
                  value={pageTitle}
                  onChange={(e) => setPageTitle(e.target.value)}
                  placeholder="VD: Thông tư thuế 2026 trên Facebook"
                  className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                URL nguồn
              </label>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                className="h-9 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-ink-secondary">
                Đoạn dữ liệu đã chọn
              </label>
              <textarea
                rows={4}
                required
                value={selectedText}
                onChange={(e) => setSelectedText(e.target.value)}
                placeholder="Dán đoạn văn bản từ Google hoặc Facebook để AI phân loại, tạo SHA-256 và lưu vào kho cá nhân..."
                className="w-full rounded-lg border border-border-strong bg-surface p-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/20"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={notifyGmail}
                onChange={(e) => setNotifyGmail(e.target.checked)}
                className="h-4 w-4 rounded border-border-strong accent-brand"
              />
              Gửi bản tóm tắt về Gmail sau khi phân loại
            </label>

            <Button type="submit" variant="primary" fullWidth loading={clipping}>
              AI Phân loại &amp; Lưu vào DocuGuard + Drive
            </Button>
          </form>
        </div>

        {/* Google Drive Files & Recent Clips */}
        <div className="space-y-5 min-w-0">
          <div className="rounded-2xl border border-border-subtle bg-surface p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink">
              <FileCode2 className="h-5 w-5 text-success-text" />
              Dữ liệu đã lưu từ web ({clips.length})
            </h2>
            <div className="mt-3 max-h-64 space-y-2.5 overflow-y-auto pr-1">
              {clips.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Chưa có đoạn dữ liệu nào được lưu từ Google hoặc Facebook.
                </p>
              ) : (
                clips.map((clip) => (
                  <div
                    key={clip._id}
                    className="rounded-xl border border-border-subtle bg-surface-subtle p-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-semibold text-ink">
                        {clip.title}
                      </p>
                      <span className="shrink-0 rounded-full border border-brand-border bg-brand-soft px-2 py-0.5 text-[10px] font-bold uppercase text-brand-text">
                        {DOCUMENT_CATEGORY_LABELS[clip.category] || clip.category}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-ink-secondary">
                      {clip.description}
                    </p>
                    <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
                      <span className="flex items-center gap-1">
                        <Globe className="h-3 w-3" />
                        {String(clip.metadata?.sourcePlatform || 'web').toUpperCase()}
                      </span>
                      <span className="flex items-center gap-1 text-success-text">
                        <CheckCircle2 className="h-3 w-3" />
                        SHA-256: {clip.fileHash.slice(0, 10)}...
                      </span>
                      {Boolean(clip.metadata?.driveWebViewLink) && (
                        <a
                          href={String(clip.metadata?.driveWebViewLink)}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-brand-text hover:underline"
                        >
                          Drive <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-border-subtle bg-surface p-6">
            <h2 className="flex items-center gap-2 text-base font-bold text-ink">
              <Cloud className="h-5 w-5 text-brand-text" />
              Tệp trên Google Drive ({driveFiles.length})
            </h2>
            <div className="mt-3 max-h-48 space-y-2 overflow-y-auto pr-1">
              {driveFiles.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  {status?.connected
                    ? 'Không có tệp nào trong Google Drive hoặc bấm "Đồng bộ & Quét Drive".'
                    : 'Đăng nhập bằng Google để xem và quét tài liệu từ Google Drive.'}
                </p>
              ) : (
                driveFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex items-center justify-between rounded-xl border border-border-subtle bg-surface-subtle px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-ink">
                      {file.name}
                    </span>
                    {file.webViewLink && (
                      <a
                        href={file.webViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-2 shrink-0 font-semibold text-brand-text hover:underline"
                      >
                        Mở Drive
                      </a>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
