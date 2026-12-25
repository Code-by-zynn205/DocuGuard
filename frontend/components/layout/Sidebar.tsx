'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  AlertTriangle,
  Cloud,
  FileText,
  MessagesSquare,
  History,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  ScrollText,
  Settings,
  Shield,
  ShieldCheck,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import { NAV_ITEMS, ROUTES, type NavItem } from '@/constants';
import { useAuth } from '@/contexts/AuthContext';
import { AUTH_CHANGE_EVENT, getAuthUser } from '@/lib/auth';
import type { UserRole } from '@/types';

const ICON_MAP: Record<string, LucideIcon> = {
  MessagesSquare,
  LayoutDashboard,
  FileText,
  ShieldCheck,
  Activity,
  AlertTriangle,
  RotateCcw,
  RefreshCw,
  ScrollText,
  History,
  Workflow,
  Cloud,
  Settings,
};

const SECTION_LABELS: Record<NavItem['section'], string> = {
  overview: 'Tổng quan',
  security: 'Giám sát',
  operations: 'Hệ thống',
};

const SECTION_ORDER: NavItem['section'][] = [
  'overview',
  'security',
  'operations',
];

export interface SidebarProps {
  mobileOpen?: boolean;
  onClose?: () => void;
}

/**
 * Thanh điều hướng tinh gọn theo hệ Warm Matte Paper (w-64).
 * Đồng bộ vai trò tức thì qua AuthContext mà không unmount khi chuyển trang.
 */
export function Sidebar({ mobileOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname() ?? '';
  const { user: authUser } = useAuth();
  const [fallbackRole, setFallbackRole] = useState<UserRole>('viewer');

  useEffect(() => {
    if (authUser) return;
    const syncFallbackRole = () => {
      setFallbackRole(getAuthUser()?.role ?? 'viewer');
    };
    const timer = window.setTimeout(syncFallbackRole, 0);
    window.addEventListener(AUTH_CHANGE_EVENT, syncFallbackRole);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(AUTH_CHANGE_EVENT, syncFallbackRole);
    };
  }, [authUser]);

  const userRole: UserRole = authUser?.role ?? fallbackRole;

  useEffect(() => {
    if (mobileOpen && onClose) {
      onClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const isActiveRoute = (href: string) =>
    pathname === href || (href !== '/' && pathname.startsWith(`${href}/`));

  const canAccessNavItem = (item: NavItem) =>
    !item.allowedRoles || item.allowedRoles.includes(userRole);

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col border-r border-border-subtle bg-surface-muted text-ink-secondary">
      {/* Đầu thanh điều hướng */}
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-border-subtle px-5">
        <Link
          href={ROUTES.HOME}
          className="group flex items-center gap-2.5"
          onClick={onClose}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-brand-foreground shadow-2xs">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-bold tracking-tight text-ink">
            DocuGuard
          </span>
        </Link>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh điều hướng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-ink-secondary hover:bg-surface-hover hover:text-ink lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Các nhóm điều hướng */}
      <nav
        aria-label="Điều hướng chính"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-4"
      >
        {SECTION_ORDER.map((section) => {
          const items = NAV_ITEMS.filter(
            (item) => item.section === section && canAccessNavItem(item),
          );
          if (items.length === 0) return null;

          return (
            <div key={section}>
              <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-ink-muted">
                {SECTION_LABELS[section]}
              </p>

              <ul className="space-y-1">
                {items.map((item) => {
                  const Icon = ICON_MAP[item.icon] ?? ShieldCheck;
                  const active = isActiveRoute(item.href);

                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={active ? 'page' : undefined}
                        className={[
                          'group relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-[14.5px] font-medium transition-colors duration-150',
                          active
                            ? 'bg-brand-soft text-brand-text font-semibold'
                            : 'text-ink-secondary hover:bg-surface-hover hover:text-ink',
                        ].join(' ')}
                      >
                        <Icon
                          className={[
                            'h-[18px] w-[18px] shrink-0 transition-colors',
                            active
                              ? 'text-brand-text'
                              : 'text-ink-muted group-hover:text-ink',
                          ].join(' ')}
                          aria-hidden="true"
                        />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Chân thanh trạng thái bảo vệ */}
      <div className="shrink-0 border-t border-border-subtle px-5 py-3.5">
        <div className="flex items-center justify-between text-[13px]">
          <span className="font-medium text-ink-secondary">
            Bảo vệ SHA-256
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-success-text">
            <span className="h-2 w-2 rounded-full bg-success-dot" />
            TRỰC TUYẾN
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col">
        {renderSidebarContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink/45 dark:bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex w-64 max-w-[82vw] flex-col shadow-2xl">
            {renderSidebarContent()}
          </aside>
        </div>
      )}
    </>
  );
}
