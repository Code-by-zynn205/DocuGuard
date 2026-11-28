'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2, Shield } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Header } from '@/components/layout/Header';
import { ToastProvider } from '@/components/ui/Toast';
import { NAV_ITEMS, ROUTES } from '@/constants';
import { apiClient, getAuthToken } from '@/lib/api';
import {
  clearAuthSession,
  setAuthSession,
  type AuthSessionUser,
} from '@/lib/auth';
import type { UserRole } from '@/types';

export interface AppShellProps {
  children: React.ReactNode;
}

interface ProfileResponse {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  department?: string;
}

function isPublicStandalonePath(pathname: string): boolean {
  return pathname === ROUTES.HOME || pathname === ROUTES.LOGIN;
}

function canRoleAccessPath(role: UserRole, pathname: string): boolean {
  const matchedNav = NAV_ITEMS.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  if (!matchedNav || !matchedNav.allowedRoles) {
    return true;
  }
  return matchedNav.allowedRoles.includes(role);
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname() ?? '';
  const router = useRouter();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  // KHÔNG dùng boolean sticky (tránh lỗi giữ nguyên authChecked=true khi chuyển từ / sang /dashboard).
  // Lưu trực tiếp phiên đã xác thực với Backend + đường dẫn đã được kiểm duyệt.
  const [verifiedSession, setVerifiedSession] = useState<{ user: AuthSessionUser; pathname: string } | null>(null);

  const isStandalonePage = isPublicStandalonePath(pathname);

  useEffect(() => {
    if (isStandalonePage) return;

    let active = true;

    // Luôn xác thực thật với Backend (/api/auth/profile) để đảm bảo JWT còn hiệu lực và lấy role mới nhất
    const verifySession = async () => {
      const token = getAuthToken();
      const redirect = encodeURIComponent(pathname + window.location.search);
      if (!token) {
        setVerifiedSession(null);
        clearAuthSession();
        router.replace(`${ROUTES.LOGIN}?redirect=${redirect}`);
        return;
      }
      try {
        const res = await apiClient.get<ProfileResponse>('/auth/profile', {
          mockFallback: false,
        });
        if (!active) return;

        const profile = res.data;
        if (!profile || !profile.role) {
          throw new Error('Invalid profile');
        }

        const syncedUser: AuthSessionUser = {
          _id: profile.id,
          email: profile.email,
          fullName: profile.fullName,
          role: profile.role,
          department: profile.department ?? 'DocuGuard Workspace',
          title:
            profile.role === 'admin'
              ? 'SOC Administrator'
              : profile.role === 'reviewer' || profile.role === 'auditor'
                ? 'Security Reviewer'
                : 'Document Viewer',
        };
        setAuthSession(token, syncedUser);
        setVerifiedSession({ user: syncedUser, pathname });

        if (!canRoleAccessPath(syncedUser.role, pathname)) {
          router.replace(`${ROUTES.DASHBOARD}?forbidden=1`);
          return;
        }
      } catch {
        if (!active) return;
        setVerifiedSession(null);
        clearAuthSession();
        router.replace(`${ROUTES.LOGIN}?redirect=${redirect}`);
      }
    };

    const timer = window.setTimeout(() => void verifySession(), 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [isStandalonePage, pathname, router]);

  if (isStandalonePage) {
    return <ToastProvider>{children}</ToastProvider>;
  }

  // Tuyệt đối KHÔNG render nội dung trang bảo mật nếu chưa xác thực xong hoặc vai trò không đủ quyền
  const isAuthorizedForCurrentPath =
    verifiedSession?.pathname === pathname && canRoleAccessPath(verifiedSession.user.role, pathname);

  if (!isAuthorizedForCurrentPath) {
    return (
      <ToastProvider>
        <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#06080f] text-slate-300">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-lg shadow-cyan-500/25">
            <Shield className="h-5 w-5" />
          </div>
          <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
            <span>Đang xác thực quyền truy cập...</span>
          </div>
        </div>
      </ToastProvider>
    );
  }

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-white dark:bg-[#09090b] text-slate-950 dark:text-zinc-100">
        <Sidebar
          mobileOpen={mobileSidebarOpen}
          onClose={() => setMobileSidebarOpen(false)}
        />

        <div className="flex min-w-0 flex-1 flex-col lg:pl-60">
          <Header onMenuClick={() => setMobileSidebarOpen(true)} />
          <main className="flex-1">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
