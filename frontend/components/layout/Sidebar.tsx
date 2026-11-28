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
 * Minimal Linear / Vercel Navigation Rail (w-60)
 * Không hộp lồng hộp, không viền thừa — tập trung vào chữ rõ, icon mảnh, khoảng thở rộng.
 */
export function Sidebar({ mobileOpen = false, onClose }: SidebarProps) {
  const pathname = usePathname() ?? '';
  const [userRole, setUserRole] = useState<UserRole>('viewer');

  useEffect(() => {
    const syncRole = () => {
      const user = getAuthUser();
      setUserRole(user?.role ?? 'viewer');
    };
    syncRole();
    window.addEventListener(AUTH_CHANGE_EVENT, syncRole);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, syncRole);
  }, []);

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
    <div className="flex h-full flex-col bg-[#fbfbfc] dark:bg-[#09090b] text-slate-700 dark:text-zinc-300 border-r border-slate-200/75 dark:border-white/[0.06]">
      {/* Brand Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4">
        <Link
          href={ROUTES.HOME}
          className="flex items-center gap-2.5 group"
          onClick={onClose}
        >
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-xs">
            <Shield className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-slate-950 dark:text-zinc-50">
            DocuGuard
          </span>
          <span className="font-mono text-[10px] text-slate-400 dark:text-zinc-500">
            v2.0
          </span>
        </Link>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh điều hướng"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
      <nav
        aria-label="Điều hướng chính"
        className="flex-1 space-y-6 overflow-y-auto px-3 py-3"
      >
        {SECTION_ORDER.map((section) => {
          const items = NAV_ITEMS.filter(
            (item) => item.section === section && canAccessNavItem(item),
          );
          if (items.length === 0) return null;

          return (
            <div key={section}>
              <p className="mb-1.5 px-2 text-[11px] font-medium text-slate-400 dark:text-zinc-500">
                {SECTION_LABELS[section]}
              </p>

              <ul className="space-y-0.5">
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
                          'group relative flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-colors duration-150',
                          active
                            ? 'bg-slate-900/[0.06] dark:bg-white/[0.08] text-slate-950 dark:text-white'
                            : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-900/[0.04] dark:hover:bg-white/[0.04] hover:text-slate-950 dark:hover:text-zinc-100',
                        ].join(' ')}
                      >
                        {active && (
                          <span
                            className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-r-full bg-cyan-500"
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          className={[
                            'h-4 w-4 shrink-0 transition-colors',
                            active
                              ? 'text-cyan-600 dark:text-cyan-400'
                              : 'text-slate-400 dark:text-zinc-500 group-hover:text-slate-700 dark:group-hover:text-zinc-300',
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

      {/* Clean Single-Line Status Footer (No clunky box) */}
      <div className="shrink-0 border-t border-slate-200/75 dark:border-white/[0.06] px-4 py-3">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-500 dark:text-zinc-400">
            SHA-256 Watch
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            ONLINE
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-60 lg:flex-col">
        {renderSidebarContent()}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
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
