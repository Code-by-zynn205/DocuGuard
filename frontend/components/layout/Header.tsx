'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bell,
  ChevronRight,
  LogOut,
  Menu,
  Moon,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  UserCheck,
} from 'lucide-react';
import { NAV_ITEMS, ROLE_COLORS, ROLE_LABELS, ROUTES } from '@/constants';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import {
  AUTH_CHANGE_EVENT,
  clearAuthSession,
  DOCUGUARD_SYNC_EVENT,
  getAuthUser,
  getUserInitials,
  type AuthSessionUser,
} from '@/lib/auth';
import { CommandPalette } from '@/components/common/CommandPalette';
import { Badge } from '@/components/ui/Badge';
import type { Incident, SystemHealthCheck } from '@/types';

export interface HeaderProps {
  onMenuClick?: () => void;
}

const THEME_STORAGE_KEY = 'docuguard_theme_v2';

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Tổng quan',
  documents: 'Kho tài liệu',
  'ai-chat': 'Trợ lý AI',
  'health-scanner': 'Kiểm tra an toàn',
  incidents: 'Cảnh báo & Sự cố',
  recovery: 'Khôi phục dữ liệu',
  'drive-clipper': 'Google Drive & Lưu web',
  'audit-logs': 'Nhật ký hoạt động',
  automation: 'Quy tắc tự động',
  settings: 'Cài đặt',
};

export function Header({ onMenuClick }: HeaderProps) {
  const pathname = usePathname() ?? '/dashboard';
  const router = useRouter();
  const toast = useToast();

  const [currentUser, setCurrentUser] = useState<AuthSessionUser | null>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [commandOpen, setCommandOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  const {
    data: healthData,
    isMock: isMockHealth,
    refetch: refetchHealth,
  } = useApi<SystemHealthCheck>('/health');
  const { data: incidentsData, refetch: refetchIncidents } =
    useApi<Incident[]>('/incidents');

  // Đồng bộ user & theme từ localStorage khi mount
  useEffect(() => {
    const syncAuthAndTheme = () => {
      setCurrentUser(getAuthUser());

      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      // Mặc định Light-First sáng sủa, dễ đọc (chỉ chuyển Dark khi người dùng chủ động bật)
      const resolvedTheme: 'light' | 'dark' =
        savedTheme === 'dark' ? 'dark' : 'light';

      setTheme(resolvedTheme);
      document.documentElement.classList.toggle(
        'dark',
        resolvedTheme === 'dark',
      );
    };

    void Promise.resolve().then(syncAuthAndTheme);

    const handleAuthChange = () => setCurrentUser(getAuthUser());
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
  }, []);

  // Đồng bộ tức thì khi có thao tác sửa/khôi phục/quét tài liệu + heartbeat mỗi 30s
  useEffect(() => {
    const handleDataSync = () => {
      void refetchIncidents();
      void refetchHealth();
    };
    window.addEventListener(DOCUGUARD_SYNC_EVENT, handleDataSync);

    const interval = setInterval(() => {
      void refetchHealth();
      void refetchIncidents();
    }, 30_000);

    return () => {
      window.removeEventListener(DOCUGUARD_SYNC_EVENT, handleDataSync);
      clearInterval(interval);
    };
  }, [refetchHealth, refetchIncidents]);

  // Phím tắt Ctrl+K / Cmd+K mở Command Palette
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setCommandOpen((prev) => !prev);
        setNotificationsOpen(false);
        setProfileOpen(false);
      } else if (event.key === 'Escape') {
        setNotificationsOpen(false);
        setProfileOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(target)
      ) {
        setNotificationsOpen(false);
      }
      if (profileRef.current && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleTheme = () => {
    const nextTheme = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
  };

  const breadcrumbs = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) {
      return [{ label: 'Dashboard', href: ROUTES.DASHBOARD }];
    }

    return segments.map((segment, idx) => {
      const href = `/${segments.slice(0, idx + 1).join('/')}`;
      const matchedNav = NAV_ITEMS.find((item) => item.href === href);
      const label =
        matchedNav?.label ??
        SEGMENT_LABELS[segment] ??
        decodeURIComponent(segment);
      return { label, href };
    });
  }, [pathname]);

  const openIncidents = useMemo(
    () =>
      (incidentsData ?? []).filter(
        (inc) => inc.status === 'open' || inc.status === 'in_progress',
      ),
    [incidentsData],
  );

  const systemStatusLabel =
    healthData?.status === 'ok'
      ? isMockHealth
        ? 'Sandbox'
        : 'All Systems Operational'
      : healthData?.status === 'degraded'
        ? 'Degraded'
        : 'Checking...';

  const systemDotClass =
    healthData?.status === 'ok'
      ? isMockHealth
        ? 'bg-teal-500'
        : 'bg-emerald-500'
      : healthData?.status === 'degraded'
        ? 'bg-amber-500'
        : 'bg-zinc-400';

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 w-full shrink-0 items-center justify-between gap-2.5 border-b border-[#DCD8CE] dark:border-[#2C3039] bg-[#F7F6F2]/95 dark:bg-[#1C1E22]/95 px-4 xl:px-6 backdrop-blur-md transition-colors">
        {/* Left: Mobile Menu Button + Breadcrumb */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {onMenuClick && (
            <button
              type="button"
              onClick={onMenuClick}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4D0C5] dark:border-[#343943] text-[#3F3C36] dark:text-[#D4D1C9] hover:bg-[#EAE7E0] dark:hover:bg-[#262A31] lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <nav
            aria-label="Breadcrumb"
            className="flex min-w-0 items-center gap-1.5 text-[14.5px]"
          >
            <Link
              href={ROUTES.DASHBOARD}
              className="hidden xl:inline shrink-0 font-medium text-[#6B665E] hover:text-[#24231F] dark:text-[#969288] dark:hover:text-[#EAE8E3] transition-colors"
            >
              DocuGuard
            </Link>

            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb.href}>
                  <ChevronRight
                    className="hidden xl:inline h-4 w-4 shrink-0 text-[#9B968D]"
                    aria-hidden="true"
                  />
                  {isLast ? (
                    <span className="truncate font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                      {crumb.label}
                    </span>
                  ) : (
                    <Link
                      href={crumb.href}
                      className="truncate font-medium text-[#57534E] hover:text-[#24231F] dark:text-[#A8A49B] dark:hover:text-[#EAE8E3] transition-colors"
                    >
                      {crumb.label}
                    </Link>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {/* Right: Command Palette Trigger + Live Pulse + Theme Toggle + Notifications + Avatar */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Mở Tìm kiếm nhanh (Ctrl+K)"
            className="hidden md:flex h-9 w-44 xl:w-56 items-center justify-between rounded-lg border border-[#D4D0C5] dark:border-[#343943] bg-[#EFECE5] dark:bg-[#23262C] px-2.5 text-[13px] text-[#57534E] dark:text-[#A8A49B] hover:border-[#C2BDB1] hover:bg-[#E8E4DC] dark:hover:bg-[#2A2E36] transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#78716C] dark:text-[#8E8A82]" />
              <span className="truncate">Tìm tài liệu...</span>
            </span>
            <kbd className="rounded border border-[#D4D0C5] dark:border-[#3A404B] bg-[#FAF9F5] dark:bg-[#1C1E22] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#6B665E] dark:text-[#969288]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Tìm kiếm nhanh"
            className="flex md:hidden h-9 w-9 items-center justify-center rounded-lg text-[#57534E] dark:text-[#C5C2B9] hover:bg-[#EAE7E0] dark:hover:bg-[#262A31] cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Real-time Live Pulse Indicator (compact on laptop 1280px, full text on 2xl) */}
          <div
            title={`Trạng thái hệ thống | Máy chủ: ${healthData?.checks?.server ?? 'đang kiểm tra'} | Dữ liệu: ${healthData?.checks?.database ?? 'đang kiểm tra'} | Tác vụ nền: ${healthData?.checks?.n8n ?? 'đang kiểm tra'}`}
            className="hidden xl:inline-flex items-center gap-1.5 rounded-full bg-[#E6F2EC] dark:bg-[#1E332A] border border-[#C2DFD0] dark:border-[#2E4D40] px-2.5 py-1 text-xs font-medium text-[#21634A] dark:text-[#86CFAF]"
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${systemDotClass}`}
              />
            </span>
            <span className="hidden 2xl:inline whitespace-nowrap">{systemStatusLabel}</span>
            <span className="2xl:hidden whitespace-nowrap">Online</span>
          </div>

          {/* Dark / Light Mode Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={
              theme === 'dark'
                ? 'Chuyển sang giao diện Sáng dịu'
                : 'Chuyển sang giao diện Tối dịu'
            }
            title={
              theme === 'dark'
                ? 'Chuyển sang giao diện Sáng dịu'
                : 'Chuyển sang giao diện Tối dịu'
            }
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D0C5] dark:border-[#343943] bg-[#FAF9F5] dark:bg-[#23262C] text-[#57534E] dark:text-[#C5C2B9] hover:bg-[#EAE7E0] dark:hover:bg-[#2C3038] hover:text-[#24231F] dark:hover:text-[#EAE8E3] transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px] text-[#E2B474]" />
            ) : (
              <Moon className="h-[18px] w-[18px] text-[#44403C]" />
            )}
          </button>

          {/* Notifications Dropdown */}
          <div ref={notificationsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((prev) => !prev);
                setProfileOpen(false);
              }}
              aria-label="Thông báo bảo mật"
              aria-expanded={notificationsOpen}
              className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[#D4D0C5] dark:border-[#343943] bg-[#FAF9F5] dark:bg-[#23262C] text-[#57534E] dark:text-[#C5C2B9] hover:bg-[#EAE7E0] dark:hover:bg-[#2C3038] hover:text-[#24231F] dark:hover:text-[#EAE8E3] transition-colors cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" />
              {openIncidents.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#A63A48] px-1 text-[10px] font-bold text-[#FAF9F5]">
                  {openIncidents.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 top-12 z-40 w-88 overflow-hidden rounded-xl border border-[#D4D0C5] dark:border-[#343943] bg-[#FAF9F5] dark:bg-[#23262C] shadow-lg">
                <div className="flex items-center justify-between border-b border-[#E5E2D9] dark:border-[#2F343D] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-[#A63A48] dark:text-[#E2939D]" />
                    <span className="text-sm font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                      Cảnh báo bảo mật ({openIncidents.length})
                    </span>
                  </div>
                  <Link
                    href={ROUTES.INCIDENTS}
                    onClick={() => setNotificationsOpen(false)}
                    className="text-xs font-semibold text-[#36537E] dark:text-[#8FB3E6] hover:underline"
                  >
                    Xem tất cả
                  </Link>
                </div>

                <div className="max-h-72 divide-y divide-[#EAE7E0] dark:divide-[#2F343D] overflow-y-auto">
                  {openIncidents.length > 0 ? (
                    openIncidents.slice(0, 5).map((inc) => (
                      <Link
                        key={inc._id}
                        href={`${ROUTES.INCIDENTS}?incidentId=${inc._id}`}
                        onClick={() => setNotificationsOpen(false)}
                        className="block px-4 py-3 hover:bg-[#F2F0EB] dark:hover:bg-[#2A2E36] transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-[#36537E] dark:text-[#8FB3E6]">
                            {inc.incidentCode}
                          </span>
                          <Badge severity={inc.severity} />
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[13px] font-medium text-[#24231F] dark:text-[#E6E4DF]">
                          {inc.title}
                        </p>
                      </Link>
                    ))
                  ) : (
                    <p className="px-4 py-6 text-center text-sm text-[#6B665E]">
                      Không có cảnh báo nào đang mở.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* User Avatar & Menu */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((prev) => !prev);
                setNotificationsOpen(false);
              }}
              aria-label="Tài khoản quản trị"
              aria-expanded={profileOpen}
              className="flex items-center gap-2.5 rounded-lg py-1 pl-1.5 pr-2.5 hover:bg-[#EAE7E0] dark:hover:bg-[#262A31] transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#36537E] dark:bg-[#4A6FA5] text-xs font-bold text-[#FAF9F5]">
                {getUserInitials(currentUser?.fullName)}
              </div>
              <div className="hidden text-left sm:block leading-tight max-w-[148px]">
                <div className="flex items-center gap-1.5">
                  <p className="truncate max-w-[100px] text-[13px] font-semibold text-[#24231F] dark:text-[#EAE8E3]">
                    {currentUser?.fullName ?? 'Đang tải...'}
                  </p>
                  {currentUser && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${ROLE_COLORS[currentUser.role]}`}
                    >
                      {ROLE_LABELS[currentUser.role]}
                    </span>
                  )}
                </div>
                <p className="truncate text-[11.5px] text-[#6B665E] dark:text-[#969288]">
                  {currentUser?.title ?? 'Tài khoản'}
                </p>
              </div>
            </button>

            {profileOpen && (
              <div className="absolute right-0 top-12 z-40 w-68 overflow-hidden rounded-xl border border-[#D4D0C5] dark:border-[#343943] bg-[#FAF9F5] dark:bg-[#23262C] shadow-lg">
                <div className="border-b border-[#E5E2D9] dark:border-[#2F343D] px-4 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#24231F] dark:text-[#EAE8E3] truncate">
                      {currentUser?.fullName ?? 'Chưa đăng nhập'}
                    </p>
                    {currentUser && (
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${ROLE_COLORS[currentUser.role]}`}
                      >
                        {ROLE_LABELS[currentUser.role]}
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-[#6B665E] dark:text-[#969288] truncate">
                    {currentUser?.email ?? 'guest@docuguard.io'}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-[#21634A] dark:text-[#86CFAF]">
                    <UserCheck className="h-3.5 w-3.5" />
                    {currentUser?.department ?? 'Phiên làm việc đã xác thực'}
                  </p>
                </div>

                <div className="p-2 space-y-1">
                  {currentUser?.role === 'admin' && (
                    <Link
                      href={ROUTES.SETTINGS}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#3F3C36] dark:text-[#D4D1C9] hover:bg-[#EFECE5] dark:hover:bg-[#2A2E36]"
                    >
                      <Settings className="h-4 w-4 text-[#6B665E]" />
                      Cấu hình &amp; Phân quyền
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      clearAuthSession();
                      setProfileOpen(false);
                      toast.info(
                        'Đã đăng xuất',
                        'Phiên làm việc của bạn đã được xóa an toàn.',
                      );
                      router.replace(ROUTES.LOGIN);
                      router.refresh();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-[#9E3542] dark:text-[#E2939D] hover:bg-[#F7E7E9] dark:hover:bg-[#362125] cursor-pointer"
                  >
                    <LogOut className="h-4 w-4" />
                    Đăng xuất
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <CommandPalette
        isOpen={commandOpen}
        onClose={() => setCommandOpen(false)}
      />
    </>
  );
}
