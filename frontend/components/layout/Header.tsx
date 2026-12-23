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
import { useAuth } from '@/contexts/AuthContext';
import { useApi } from '@/hooks/useApi';
import { useToast } from '@/hooks/useToast';
import {
  AUTH_CHANGE_EVENT,
  clearAuthSession,
  DOCUGUARD_SYNC_EVENT,
  emitDataSync,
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
  const { user: authUser } = useAuth();

  const [fallbackUser, setFallbackUser] = useState<AuthSessionUser | null>(
    null,
  );
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [commandOpen, setCommandOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const notificationsRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);
  const seenOpenIncidentIdsRef = useRef<Set<string> | null>(null);

  const {
    data: healthData,
    refetch: refetchHealth,
  } = useApi<SystemHealthCheck>('/health');
  const { data: incidentsData, refetch: refetchIncidents } =
    useApi<Incident[]>('/incidents');

  // Đồng bộ giao diện theo class thực tế của documentElement (đã được head script gán trước first paint)
  useEffect(() => {
    const syncThemeAndFallbackUser = () => {
      if (!authUser) {
        setFallbackUser(getAuthUser());
      }

      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const isDark =
        savedTheme === 'dark' ||
        (savedTheme === null &&
          document.documentElement.classList.contains('dark'));
      const resolvedTheme: 'light' | 'dark' = isDark ? 'dark' : 'light';

      setTheme(resolvedTheme);
      document.documentElement.classList.toggle(
        'dark',
        resolvedTheme === 'dark',
      );
    };

    const timer = window.setTimeout(syncThemeAndFallbackUser, 0);

    const handleAuthChange = () => {
      if (!authUser) {
        setFallbackUser(getAuthUser());
      }
    };
    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    };
  }, [authUser]);

  const currentUser = authUser ?? fallbackUser;

  // Đồng bộ tức thì khi có thao tác sửa/khôi phục/quét tài liệu, khi chuyển tab về DocuGuard và định kỳ mỗi 10 giây
  useEffect(() => {
    const handleDataSync = () => {
      void refetchIncidents();
      void refetchHealth();
    };
    const handleTabReturn = () => {
      if (document.visibilityState === 'visible') {
        void refetchIncidents();
      }
    };
    const handleWindowFocus = () => {
      void refetchIncidents();
    };

    window.addEventListener(DOCUGUARD_SYNC_EVENT, handleDataSync);
    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleTabReturn);

    const incidentsInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refetchIncidents();
      }
    }, 10_000);

    const healthInterval = setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refetchHealth();
      }
    }, 30_000);

    return () => {
      window.removeEventListener(DOCUGUARD_SYNC_EVENT, handleDataSync);
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleTabReturn);
      clearInterval(incidentsInterval);
      clearInterval(healthInterval);
    };
  }, [refetchHealth, refetchIncidents]);

  // Phím tắt Ctrl+K / Cmd+K mở Tìm kiếm nhanh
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

  // Đóng menu thả xuống khi bấm ra ngoài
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
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Bỏ qua lỗi lưu trữ trình duyệt khi ở chế độ ẩn danh bị hạn chế
    }
  };

  const breadcrumbs = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) {
      return [{ label: 'Tổng quan', href: ROUTES.DASHBOARD }];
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

  // Phát hiện sự cố mới từ luồng giám sát tự động 24/7 (Drive / Ổ đĩa) -> bật cảnh báo Toast + đồng bộ toàn trang tức thì
  useEffect(() => {
    if (!incidentsData) return;
    const currentOpenIds = new Set(openIncidents.map((inc) => inc._id));

    if (seenOpenIncidentIdsRef.current === null) {
      seenOpenIncidentIdsRef.current = currentOpenIds;
      return;
    }

    const newlyOpened = openIncidents.filter(
      (inc) => !seenOpenIncidentIdsRef.current?.has(inc._id),
    );
    seenOpenIncidentIdsRef.current = currentOpenIds;

    if (newlyOpened.length > 0) {
      const first = newlyOpened[0];
      toast.warning(
        newlyOpened.length === 1
          ? `Phát hiện cảnh báo mới (${first.incidentCode})`
          : `Phát hiện ${newlyOpened.length} cảnh báo toàn vẹn mới`,
        first.title,
      );
      emitDataSync('remote-incident-detected');
    }
  }, [incidentsData, openIncidents, toast]);

  const systemStatus = useMemo(() => {
    if (healthData?.status === 'ok') {
      return {
        fullLabel: 'Hệ thống ổn định',
        compactLabel: 'Ổn định',
        dotClass: 'bg-success-dot',
        pillClass: 'bg-success-soft border-success-border text-success-text',
      };
    }

    if (healthData?.status === 'degraded') {
      return {
        fullLabel: 'Cần kiểm tra',
        compactLabel: 'Cần kiểm tra',
        dotClass: 'bg-warning-dot',
        pillClass: 'bg-warning-soft border-warning-border text-warning-text',
      };
    }

    return {
      fullLabel: 'Đang kiểm tra...',
      compactLabel: 'Đang kiểm tra...',
      dotClass: 'bg-ink-muted',
      pillClass: 'bg-surface-muted border-border-subtle text-ink-secondary',
    };
  }, [healthData?.status]);

  return (
    <>
      <header className="sticky top-0 z-20 flex h-16 w-full shrink-0 items-center justify-between gap-2.5 border-b border-border-subtle bg-surface/95 px-4 xl:px-6 backdrop-blur-md transition-colors">
        {/* Bên trái: Nút mở menu di động + Đường dẫn trang */}
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {onMenuClick && (
            <button
              type="button"
              onClick={onMenuClick}
              aria-label="Mở menu điều hướng"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border-strong text-ink-secondary hover:bg-surface-hover hover:text-ink lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
          )}

          <nav
            aria-label="Đường dẫn trang"
            className="flex min-w-0 items-center gap-1.5 text-[14.5px]"
          >
            <Link
              href={ROUTES.DASHBOARD}
              className="hidden xl:inline shrink-0 font-medium text-ink-muted hover:text-ink transition-colors"
            >
              DocuGuard
            </Link>

            {breadcrumbs.map((crumb, index) => {
              const isLast = index === breadcrumbs.length - 1;
              return (
                <React.Fragment key={crumb.href}>
                  <ChevronRight
                    className="hidden xl:inline h-4 w-4 shrink-0 text-ink-muted"
                    aria-hidden="true"
                  />
                  {isLast ? (
                    <span className="truncate font-semibold text-ink">
                      {crumb.label}
                    </span>
                  ) : (
                    <Link
                      href={crumb.href}
                      className="truncate font-medium text-ink-secondary hover:text-ink transition-colors"
                    >
                      {crumb.label}
                    </Link>
                  )}
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        {/* Bên phải: Tìm kiếm nhanh + Trạng thái hệ thống + Giao diện + Thông báo + Tài khoản */}
        <div className="flex shrink-0 items-center gap-2">
          {/* Nút mở Tìm kiếm nhanh */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Mở Tìm kiếm nhanh (Ctrl+K)"
            className="hidden md:flex h-9 w-44 xl:w-56 items-center justify-between rounded-lg border border-border-subtle bg-surface-subtle px-2.5 text-[13px] text-ink-secondary hover:border-border-strong hover:bg-surface-hover transition-colors cursor-pointer"
          >
            <span className="flex items-center gap-2 truncate">
              <Search className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              <span className="truncate">Tìm tài liệu...</span>
            </span>
            <kbd className="rounded border border-border-strong bg-surface px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-muted">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            aria-label="Tìm kiếm nhanh"
            className="flex md:hidden h-9 w-9 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>

          {/* Trạng thái vận hành hệ thống (gọn ở màn hình 1280px, đầy đủ ở 2xl) */}
          <div
            title={`Trạng thái hệ thống | Máy chủ: ${healthData?.checks?.server ?? 'đang kiểm tra'} | Dữ liệu: ${healthData?.checks?.database ?? 'đang kiểm tra'} | Tác vụ nền: ${healthData?.checks?.n8n ?? 'đang kiểm tra'}`}
            className={`hidden xl:inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${systemStatus.pillClass}`}
          >
            <span className="relative flex h-2 w-2">
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${systemStatus.dotClass}`}
              />
            </span>
            <span className="hidden 2xl:inline whitespace-nowrap">
              {systemStatus.fullLabel}
            </span>
            <span className="2xl:hidden whitespace-nowrap">
              {systemStatus.compactLabel}
            </span>
          </div>

          {/* Chuyển đổi chế độ Sáng / Tối */}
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
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
          >
            {theme === 'dark' ? (
              <Sun className="h-[18px] w-[18px] text-warning-text" />
            ) : (
              <Moon className="h-[18px] w-[18px] text-ink-secondary" />
            )}
          </button>

          {/* Danh sách Cảnh báo bảo mật */}
          <div ref={notificationsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setNotificationsOpen((prev) => !prev);
                setProfileOpen(false);
              }}
              aria-label="Thông báo bảo mật"
              aria-expanded={notificationsOpen}
              className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-border-strong bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors cursor-pointer"
            >
              <Bell className="h-[18px] w-[18px]" />
              {openIncidents.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-brand-foreground">
                  {openIncidents.length}
                </span>
              )}
            </button>

            {notificationsOpen && (
              <div className="absolute right-0 top-12 z-40 w-88 overflow-hidden rounded-xl border border-border-strong bg-surface shadow-lg">
                <div className="flex items-center justify-between border-b border-border-subtle px-4 py-3">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 text-danger-text" />
                    <span className="text-sm font-semibold text-ink">
                      Cảnh báo bảo mật ({openIncidents.length})
                    </span>
                  </div>
                  <Link
                    href={ROUTES.INCIDENTS}
                    onClick={() => setNotificationsOpen(false)}
                    className="text-xs font-semibold text-brand-text hover:underline"
                  >
                    Xem tất cả
                  </Link>
                </div>

                <div className="max-h-72 divide-y divide-border-subtle overflow-y-auto">
                  {openIncidents.length > 0 ? (
                    openIncidents.slice(0, 5).map((inc) => (
                      <Link
                        key={inc._id}
                        href={`${ROUTES.INCIDENTS}?incidentId=${inc._id}`}
                        onClick={() => setNotificationsOpen(false)}
                        className="block px-4 py-3 hover:bg-surface-hover transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-xs font-semibold text-brand-text">
                            {inc.incidentCode}
                          </span>
                          <Badge severity={inc.severity} />
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[13px] font-medium text-ink">
                          {inc.title}
                        </p>
                      </Link>
                    ))
                  ) : (
                    <p className="px-4 py-6 text-center text-sm text-ink-muted">
                      Không có cảnh báo nào đang mở.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Tài khoản người dùng */}
          <div ref={profileRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((prev) => !prev);
                setNotificationsOpen(false);
              }}
              aria-label="Tài khoản người dùng"
              aria-expanded={profileOpen}
              className="flex items-center gap-2.5 rounded-lg py-1 pl-1.5 pr-2.5 hover:bg-surface-hover transition-colors cursor-pointer"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-bold text-brand-foreground">
                {getUserInitials(currentUser?.fullName)}
              </div>
              <div className="hidden text-left sm:block leading-tight max-w-[180px]">
                <div className="flex items-center gap-1.5">
                  <p className="truncate max-w-[104px] text-[13px] font-semibold text-ink">
                    {currentUser?.fullName ?? 'Đang tải...'}
                  </p>
                  {currentUser && (
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-bold tracking-wide ${ROLE_COLORS[currentUser.role]}`}
                    >
                      {ROLE_LABELS[currentUser.role]}
                    </span>
                  )}
                </div>
                <p className="truncate text-[11.5px] text-ink-muted">
                  {currentUser?.title ?? 'Tài khoản'}
                </p>
              </div>
            </button>

            {profileOpen && (
              <div className="absolute right-0 top-12 z-40 w-68 overflow-hidden rounded-xl border border-border-strong bg-surface shadow-lg">
                <div className="space-y-1 border-b border-border-subtle px-4 py-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-semibold text-ink">
                      {currentUser?.fullName ?? 'Chưa đăng nhập'}
                    </p>
                    {currentUser && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${ROLE_COLORS[currentUser.role]}`}
                      >
                        {ROLE_LABELS[currentUser.role]}
                      </span>
                    )}
                  </div>
                  <p className="truncate font-mono text-xs text-ink-muted">
                    {currentUser?.email ?? 'Chưa xác định email'}
                  </p>
                  <p className="flex items-center gap-1.5 text-xs text-success-text">
                    <UserCheck className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">
                      {currentUser?.department ?? 'Phiên làm việc đã xác thực'}
                    </span>
                  </p>
                </div>

                <div className="space-y-1 p-2">
                  {currentUser?.role === 'admin' && (
                    <Link
                      href={ROUTES.SETTINGS}
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink transition-colors"
                    >
                      <Settings className="h-4 w-4 text-ink-muted" />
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
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium text-danger-text hover:bg-danger-soft transition-colors cursor-pointer"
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
