'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Home, RotateCcw, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants';

export interface GlobalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalError({ error, reset }: GlobalErrorProps) {
  useEffect(() => {
    console.error('[DocuGuard Error Boundary]', error);
  }, [error]);

  return (
    <div className="flex min-h-[75vh] items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-lg rounded-2xl border border-danger-border bg-surface p-6 sm:p-8 shadow-lg text-center space-y-5">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-danger-border bg-danger-soft text-danger-text">
          <ShieldAlert className="h-7 w-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center rounded-full border border-danger-border bg-danger-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-danger-text">
            Lỗi thực thi giao diện
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            Đã xảy ra sự cố khi hiển thị giao diện
          </h1>
          <p className="text-sm text-ink-secondary">
            Hệ thống phát hiện lỗi không mong muốn trong phiên làm việc. Dữ liệu trong Kho tài liệu vẫn được bảo vệ an toàn.
          </p>
        </div>

        {(error.message || error.digest) && (
          <div className="rounded-xl border border-border-subtle bg-surface-subtle p-3.5 text-left font-mono text-xs text-ink-secondary space-y-1">
            {error.message && (
              <p className="break-words text-danger-text">
                {error.message}
              </p>
            )}
            {error.digest && (
              <p className="text-[11px] text-ink-muted">
                Mã truy vết: {error.digest}
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Button
            variant="primary"
            size="md"
            onClick={() => reset()}
            leftIcon={<RotateCcw className="h-4 w-4" />}
          >
            Thử lại
          </Button>
          <Link href={ROUTES.DASHBOARD}>
            <Button
              variant="secondary"
              size="md"
              leftIcon={<Home className="h-4 w-4" />}
            >
              Về Tổng quan
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
