import { NextResponse, type NextRequest } from 'next/server';
import {
  AUTH_COOKIE_NAME,
  AUTH_ROLE_COOKIE_NAME,
  ROUTES,
} from '@/constants';

/**
 * DANH SÁCH DUY NHẤT các trang công khai khi chưa đăng nhập (Deny-by-default).
 * Mọi route khác trong ứng dụng BẮT BUỘC phải có JWT Access Token hợp lệ và còn hạn.
 */
const PUBLIC_EXACT_ROUTES = new Set<string>([ROUTES.HOME, ROUTES.LOGIN]);

const ADMIN_ONLY_PREFIXES = [ROUTES.SETTINGS, ROUTES.AUTOMATION];

const OPERATOR_ONLY_PREFIXES = [
  ROUTES.HEALTH_SCANNER,
  ROUTES.INCIDENTS,
  ROUTES.RECOVERY,
  ROUTES.AUDIT_LOGS,
];

interface DecodedJwtPayload {
  sub?: string;
  email?: string;
  role?: string;
  type?: string;
  exp?: number;
}

function parseValidAccessJwt(
  rawToken: string | undefined,
): DecodedJwtPayload | null {
  if (!rawToken) return null;

  const token = decodeURIComponent(rawToken).trim();
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const json = atob(padded);
    const payload = JSON.parse(json) as DecodedJwtPayload;

    if (!payload.sub || !payload.role || payload.type !== 'access') {
      return null;
    }

    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function redirectToLoginAndClearCookies(
  request: NextRequest,
  pathname: string,
): NextResponse {
  const loginUrl = new URL(ROUTES.LOGIN, request.url);
  loginUrl.searchParams.set('redirect', pathname + request.nextUrl.search);
  const res = NextResponse.redirect(loginUrl);
  res.cookies.delete(AUTH_COOKIE_NAME);
  res.cookies.delete(AUTH_ROLE_COOKIE_NAME);
  res.headers.set('Cache-Control', 'no-store, must-revalidate');
  return res;
}

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

/**
 * Next.js 16 Proxy — Chính sách Deny-by-Default:
 * 1. Chưa đăng nhập: CHỈ vào được `/` (Trang chủ) và `/login`.
 * 2. Mọi trang khác nếu thiếu JWT / JWT giả / JWT hết hạn → xóa cookie & redirect `/login`.
 * 3. Đã đăng nhập: kiểm tra RBAC trực tiếp từ JWT payload (không tin cookie role).
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const rawToken = request.cookies.get(AUTH_COOKIE_NAME)?.value;
  const jwtPayload = parseValidAccessJwt(rawToken);
  const role = jwtPayload?.role;

  const isPublicRoute = PUBLIC_EXACT_ROUTES.has(pathname);

  // Chặn mọi route không thuộc public allowlist khi chưa có JWT hợp lệ
  if (!isPublicRoute && !jwtPayload) {
    return redirectToLoginAndClearCookies(request, pathname);
  }

  // Đã đăng nhập rồi mà vào /login → đẩy vào /dashboard
  if (pathname === ROUTES.LOGIN && jwtPayload) {
    return NextResponse.redirect(new URL(ROUTES.DASHBOARD, request.url));
  }

  // Nếu có cookie rác/hết hạn khi vào trang public → dọn cookie sạch sẽ
  if (isPublicRoute && rawToken && !jwtPayload) {
    const res = NextResponse.next();
    res.cookies.delete(AUTH_COOKIE_NAME);
    res.cookies.delete(AUTH_ROLE_COOKIE_NAME);
    return res;
  }

  if (!isPublicRoute && jwtPayload) {
    if (matchesPrefix(pathname, ADMIN_ONLY_PREFIXES) && role !== 'admin') {
      const redirectUrl = new URL(ROUTES.DASHBOARD, request.url);
      redirectUrl.searchParams.set('forbidden', 'admin_only');
      return NextResponse.redirect(redirectUrl);
    }

    if (
      matchesPrefix(pathname, OPERATOR_ONLY_PREFIXES) &&
      role !== 'admin' &&
      role !== 'reviewer' &&
      role !== 'auditor'
    ) {
      const redirectUrl = new URL(ROUTES.DASHBOARD, request.url);
      redirectUrl.searchParams.set('forbidden', 'insufficient_role');
      return NextResponse.redirect(redirectUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Chạy Proxy trên MỌI route ngoại trừ static assets, _next và api
    '/((?!api|_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
