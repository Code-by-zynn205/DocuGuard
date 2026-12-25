'use client';

import React from 'react';
import {
  ExternalLink,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { TamperAlertState } from './document-helpers';

export interface TamperAlertBarProps {
  alert: TamperAlertState;
  actionLoading: 'recover' | 'reseal' | null;
  onViewIncident: () => void;
  onRecover: () => void;
  onReseal: () => void;
  onDismiss: () => void;
}

/**
 * Thanh cảnh báo lệch SHA-256 kết nối trực tiếp từ thao tác chỉnh sửa nội dung,
 * cho phép xem sự cố, khôi phục 1-Click hoặc niêm phong lại phiên bản v+1.
 */
export function TamperAlertBar({
  alert,
  actionLoading,
  onViewIncident,
  onRecover,
  onReseal,
  onDismiss,
}: TamperAlertBarProps) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-xl border border-danger-border bg-danger-soft p-4 text-danger-text lg:flex-row lg:items-center lg:justify-between"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-danger text-brand-foreground">
          <ShieldAlert className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="space-y-0.5">
          <p className="text-sm font-bold text-danger-text">
            Phát hiện thay đổi lệch SHA-256 ({alert.incidentCode ?? 'SỰ CỐ MỚI'}) — Sự cố đang mở
          </p>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Nội dung <strong className="text-ink">&ldquo;{alert.title}&rdquo;</strong> khác với bản niêm phong gốc. Hệ thống giám sát đã cập nhật <strong className="text-ink">Chuông cảnh báo</strong>, gửi email và chuẩn bị sẵn điểm khôi phục{' '}
            <code className="rounded border border-danger-border bg-surface px-1.5 py-0.5 font-mono font-semibold text-danger-text">
              {alert.recoveryCode ?? 'Khôi phục an toàn'}
            </code>
            . Chọn hướng xử lý ngay bên dưới:
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <Button
          variant="secondary"
          size="sm"
          onClick={onViewIncident}
          leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
        >
          Xem sự cố
        </Button>
        <Button
          variant="primary"
          size="sm"
          loading={actionLoading === 'recover'}
          disabled={actionLoading !== null}
          onClick={onRecover}
          leftIcon={<RotateCcw className="h-3.5 w-3.5" />}
        >
          Khôi phục bản gốc 1-Click
        </Button>
        <Button
          variant="secondary"
          size="sm"
          loading={actionLoading === 'reseal'}
          disabled={actionLoading !== null}
          onClick={onReseal}
          leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
        >
          Chấp nhận &amp; Niêm phong v+1
        </Button>
        <button
          type="button"
          onClick={onDismiss}
          className="px-2 py-1 text-xs font-semibold text-danger-text opacity-80 hover:opacity-100 cursor-pointer"
        >
          Đóng
        </button>
      </div>
    </div>
  );
}
