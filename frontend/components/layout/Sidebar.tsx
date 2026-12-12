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
    <div className="flex h-full flex-col bg-[#EAE7E0] dark:bg-[#16181C] text-[#3F3C36] dark:text-[#D4D1C9] border-r border-[#DCD8CE] dark:border-[#2C3039]">
      {/* Brand Header */}
      <div className="flex h-16 shrink-0 items-center justify-between px-5 border-b border-[#DCD8CE] dark:border-[#2C3039]">
        <Link
          href={ROUTES.HOME}
          className="flex items-center gap-2.5 group"
          onClick={onClose}
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#36537E] dark:bg-[#4A6FA5] text-[#FAF9F5] shadow-2xs">
            <Shield className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="text-base font-bold tracking-tight text-[#24231F] dark:text-[#EAE8E3]">
            DocuGuard
          </span>
        </Link>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng thanh điều hướng"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#57534E] hover:bg-[#DFDCD3] dark:hover:bg-[#23262C] hover:text-[#24231F] dark:hover:text-[#EAE8E3] lg:hidden cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Navigation Sections */}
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
              <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-[#6B665E] dark:text-[#8E8A82]">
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
                            ? 'bg-[#DDE4EE] dark:bg-[#242E3E] text-[#2A4266] dark:text-[#A3C0EA] font-semibold'
                            : 'text-[#3F3C36] dark:text-[#C5C2B9] hover:bg-[#E0DDD5] dark:hover:bg-[#22252B] hover:text-[#1F1E1A] dark:hover:text-[#EAE8E3]',
                        ].join(' ')}
                      >
                        <Icon
                          className={[
                            'h-[18px] w-[18px] shrink-0 transition-colors',
                            active
                              ? 'text-[#36537E] dark:text-[#8FB3E6]'
                              : 'text-[#6B665E] dark:text-[#8E8A82] group-hover:text-[#24231F] dark:group-hover:text-[#E6E4DF]',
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

      {/* Clean Single-Line Status Footer */}
      <div className="shrink-0 border-t border-[#DCD8CE] dark:border-[#2C3039] px-5 py-3.5">
        <div className="flex items-center justify-between text-[13px]">
          <span className="font-medium text-[#57534E] dark:text-[#A8A49B]">
            Bảo vệ SHA-256
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#21634A] dark:text-[#86CFAF]">
            <span className="h-2 w-2 rounded-full bg-[#2E7D5E] dark:bg-[#6BC4A0]" />
            ONLINE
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
