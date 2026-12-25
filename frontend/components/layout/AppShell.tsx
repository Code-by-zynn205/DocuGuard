'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, Shield, ShieldAlert } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { ToastProvider } from '@/components/ui/Toast';
import {
  AuthProvider,
  canRoleAccessPath,
  useAuth,
} from '@/contexts/AuthContext';
import { ROUTES } from '@/constants';
import { getAuthToken } from '@/lib/api';

export interface AppShellProps {
  children: React.ReactNode;
}

function isPublicStandalonePath(pathname: string): boolean {
  return pathname === ROUTES.HOME || pathname === ROUTES.LOGIN;
}

function AppShellContent({ children }: AppShellProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const { user, status, refreshProfile } = useAuth();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const isStandalonePage = isPublicStandalonePath(pathname);
  const canAccessCurrentPath = user
    ? canRoleAccessPath(user.role, pathname)
    : false;

  useEffect(() => {
    if (isStandalonePage) return;

    if (status === 'unauthenticated') {
      if (getAuthToken()) {
        void refreshProfile();
        return;
      }
      const redirect = encodeURIComponent(pathname + window.location.search);
      router.replace(`${ROUTES.LOGIN}?redirect=${redirect}`);
      return;
    }

    if (status === 'authenticated' && user && !canAccessCurrentPath) {
      router.replace(`${ROUTES.DASHBOARD}?forbidden=1`);
    }
  }, [
    isStandalonePage,
    status,
    user,
    canAccessCurrentPath,
    pathname,
    router,
    refreshProfile,
  ]);

  if (isStandalonePage) {
    return <>{children}</>;
  }

  // Tuyệt đối KHÔNG render khung ứng dụng bảo mật trước khi phiên đăng nhập được xác thực
  if (status !== 'authenticated' || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-canvas text-ink">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand text-brand-foreground shadow-xs">
          <Shield className="h-6 w-6" aria-hidden="true" />
        </div>
        <div className="flex items-center gap-2.5 text-sm font-medium text-ink-secondary">
          <Loader2
            className="h-4 w-4 animate-spin text-brand-text"
            aria-hidden="true"
          />
          <span>Đang xác thực quyền truy cập...</span>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen w-full max-w-full overflow-x-hidden bg-canvas text-ink">
      <Sidebar
        mobileOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col overflow-x-hidden lg:pl-64">
        <Header onMenuClick={() => setMobileSidebarOpen(true)} />
        <main className="min-w-0 flex-1">
          {canAccessCurrentPath ? (
            children
          ) : (
            <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-warning-border bg-warning-soft text-warning-text">
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-ink">
                Bạn không có quyền truy cập mục này
              </p>
              <p className="text-xs text-ink-secondary">
                Đang chuyển về trang Tổng quan...
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  return (
    <AuthProvider>
      <ToastProvider>
        <AppShellContent>{children}</AppShellContent>
      </ToastProvider>
    </AuthProvider>
  );
}
