'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Lock,
  Mail,
  Shield,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ROUTES } from '@/constants';
import { useToast } from '@/hooks/useToast';
import { apiClient, getApiBaseUrl, normalizeApiError } from '@/lib/api';
import { setAuthSession, type AuthSessionUser } from '@/lib/auth';

interface LoginApiResponse {
  accessToken?: string;
  refreshToken?: string;
  token?: string;
  user?: Partial<AuthSessionUser>;
}

function getSafeRedirectTarget(rawTarget: string | null): string {
  if (!rawTarget || !rawTarget.startsWith('/') || rawTarget.startsWith('//')) {
    return ROUTES.DASHBOARD;
  }
  if (rawTarget === ROUTES.LOGIN) {
    return ROUTES.DASHBOARD;
  }
  return rawTarget;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const redirectTarget = getSafeRedirectTarget(searchParams.get('redirect'));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const googleError = searchParams.get('googleError');
      if (googleError) {
        setErrorMsg(
          googleError === 'missing_config'
            ? 'Chưa cấu hình GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET trong backend/.env để đăng nhập Google.'
            : `Đăng nhập Google thất bại (${googleError}).`,
        );
      }

      const hash = window.location.hash;
      if (!hash.startsWith('#googleAuth=')) return;
      try {
        const b64 = hash
          .slice('#googleAuth='.length)
          .replace(/-/g, '+')
          .replace(/_/g, '/');
        const json = decodeURIComponent(escape(window.atob(b64)));
        const parsed = JSON.parse(json) as {
          accessToken?: string;
          refreshToken?: string;
          user?: AuthSessionUser;
        };
        if (parsed.accessToken && parsed.user) {
          setAuthSession(parsed.accessToken, parsed.user, parsed.refreshToken);
          toast.success(
            'Đăng nhập Google thành công',
            `Đã liên kết Gmail ${parsed.user.email} & Google Drive`,
          );
          router.replace(redirectTarget);
        }
      } catch {
        setErrorMsg('Không thể đọc dữ liệu xác thực Google.');
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [redirectTarget, router, searchParams, toast]);

  const handleGoogleLogin = () => {
    const apiBase = getApiBaseUrl();
    window.location.assign(new URL(`${apiBase}/api/auth/google`));
  };

  const completeLogin = (token: string, user: AuthSessionUser, refreshToken?: string) => {
    setAuthSession(token, user, refreshToken);
    toast.success(
      'Đăng nhập thành công',
      `Chào mừng ${user.fullName} (${user.role.toUpperCase()})`,
    );
    router.replace(redirectTarget);
    router.refresh();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setErrorMsg('Vui lòng nhập đầy đủ email và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post<LoginApiResponse>(
        '/auth/login',
        { email: normalizedEmail, password },
      );

      const token = res.data?.accessToken ?? res.data?.token;
      const apiUser = res.data?.user;

      if (!token || !apiUser || !apiUser.role) {
        throw new Error('Phản hồi xác thực không hợp lệ từ máy chủ.');
      }

      const user: AuthSessionUser = {
        _id: apiUser._id ?? (apiUser as { id?: string }).id ?? '',
        email: apiUser.email ?? normalizedEmail,
        fullName: apiUser.fullName ?? normalizedEmail.split('@')[0],
        role: apiUser.role,
        department: apiUser.department ?? 'DocuGuard Workspace',
        title:
          apiUser.role === 'admin'
            ? 'Quản trị hệ thống'
            : apiUser.role === 'reviewer' || apiUser.role === 'auditor'
              ? 'Kiểm duyệt viên'
              : 'Thành viên',
      };

      completeLogin(token, user, res.data?.refreshToken);
    } catch (err) {
      const msg = normalizeApiError(err);
      setErrorMsg(msg || 'Email hoặc mật khẩu không chính xác.');
      toast.error('Đăng nhập thất bại', 'Vui lòng kiểm tra lại email và mật khẩu.');
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#F2F0EB] text-[#24231F] lg:grid-cols-12">
      {/* Left Showcase Panel (Desktop — Warm Matte Paper) */}
      <div className="relative hidden overflow-hidden border-r border-[#DCD8CE] bg-[#EAE7E0] p-10 lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:p-14">
        {/* Brand + Back link */}
        <div className="flex items-center justify-between">
          <Link href={ROUTES.HOME} className="flex items-center gap-3 group">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#36537E] text-[#FAF9F5]">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-[#24231F]">
                DocuGuard
              </span>
              <p className="text-xs font-medium text-[#36537E]">
                Quản trị &amp; Bảo vệ Tài liệu
              </p>
            </div>
          </Link>

          <Link
            href={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4D0C5] bg-[#FAF9F5] px-3.5 py-2 text-sm font-medium text-[#3F3C36] hover:bg-[#F2F0EB] transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Trang chủ
          </Link>
        </div>

        {/* Center Narrative */}
        <div className="space-y-7 max-w-lg">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#C2DFD0] bg-[#E6F2EC] px-3.5 py-1 text-xs font-semibold text-[#21634A]">
              <span className="h-2 w-2 rounded-full bg-[#2E7D5E]" />
              Hệ thống bảo vệ SHA-256 đang hoạt động
            </span>
            <h2 className="text-3xl font-bold tracking-tight text-[#24231F] xl:text-4xl leading-tight">
              Kho tài liệu gọn gàng,{' '}
              <span className="text-[#36537E]">an toàn &amp; tự động sắp xếp</span>{' '}
              trong một không gian duy nhất.
            </h2>
            <p className="text-base leading-relaxed text-[#57534E]">
              Đăng nhập để truy cập Thư mục thông minh, kiểm tra sức khỏe tài liệu, khôi phục 1-Click và đồng bộ Google Drive.
            </p>
          </div>

          {/* Security Principles Card */}
          <div className="rounded-2xl border border-[#D8D4CA] bg-[#FAF9F5] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#57534E]">
                Tiêu chuẩn bảo mật DocuGuard
              </span>
              <span className="font-mono text-xs font-bold text-[#21634A]">
                SHA-256 · RBAC
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              {[
                {
                  title: 'Riêng tư mặc định (Private-by-Default)',
                  detail: 'Tài liệu mới chỉ chủ sở hữu thấy cho đến khi chủ động chia sẻ.',
                },
                {
                  title: 'Niêm phong toàn vẹn SHA-256 & Khôi phục 1-Click',
                  detail: 'Phát hiện chỉnh sửa trái phép theo thời gian thực từ bản sao lưu gốc.',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-[#E5E2D9] bg-[#F2F0EB] px-3.5 py-2.5 space-y-0.5"
                >
                  <p className="inline-flex items-center gap-2 font-semibold text-[#24231F]">
                    <Fingerprint className="h-4 w-4 text-[#36537E] shrink-0" />
                    <span>{item.title}</span>
                  </p>
                  <p className="pl-6 text-[#57534E] leading-relaxed">
                    {item.detail}
                  </p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-medium text-[#57534E]">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#36537E]" />
                Phân quyền RBAC
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#36537E]" />
                Nhật ký bất biến
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-[#36537E]" />
                Google Workspace
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Copyright */}
        <p className="text-xs font-medium text-[#6B665E]">
          DocuGuard Document Integrity Platform • v2.0
        </p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex flex-col items-center justify-center px-4 py-12 sm:px-8 lg:col-span-6">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#36537E] text-[#FAF9F5] lg:hidden">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight text-[#24231F] lg:mt-0">
              Đăng nhập DocuGuard
            </h1>
            <p className="mt-2 text-[15px] text-[#57534E]">
              Sử dụng tài khoản Google Workspace hoặc email doanh nghiệp để tiếp tục.
            </p>
          </div>

          {/* Warm Matte Login Card */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-6 sm:p-8 space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-[#E5C2C7] bg-[#F7E7E9] px-4 py-3 text-sm text-[#9E3542]"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-sm font-semibold text-[#24231F]"
                >
                  Email doanh nghiệp
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="h-11 w-full rounded-xl border border-[#D4D0C5] bg-[#F2F0EB] pl-10 pr-4 text-[15px] text-[#24231F] placeholder:text-[#8A857C] focus:border-[#36537E] focus:bg-[#FAF9F5] focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-sm font-semibold text-[#24231F]"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]"
                    aria-hidden="true"
                  />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-11 w-full rounded-xl border border-[#D4D0C5] bg-[#F2F0EB] pl-10 pr-11 text-[15px] text-[#24231F] placeholder:text-[#8A857C] focus:border-[#36537E] focus:bg-[#FAF9F5] focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[#6B665E] hover:text-[#24231F] transition-colors cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                variant="primary"
                size="lg"
                fullWidth
                loading={submitting}
                leftIcon={<ShieldCheck className="h-4 w-4" />}
              >
                Đăng nhập hệ thống
              </Button>

              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-[#DFDCD3]" />
                </div>
                <div className="relative flex justify-center text-xs">
                  <span className="bg-[#FAF9F5] px-3 font-medium text-[#6B665E]">
                    hoặc
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-[#D4D0C5] bg-[#F7F6F2] px-4 text-[15px] font-semibold text-[#24231F] transition-all hover:bg-[#EFECE5] cursor-pointer"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Đăng nhập bằng Google (Gmail &amp; Drive)
              </button>
            </form>

            {/* RBAC Security Notice */}
            <div className="rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-4 text-[13px] leading-relaxed text-[#57534E]">
              <div className="flex items-center gap-2 font-semibold text-[#24231F]">
                <UserCheck className="h-4 w-4 text-[#36537E]" />
                Chính sách phân quyền tài khoản
              </div>
              <p className="mt-1">
                Tài khoản đăng nhập lần đầu được cấp quyền{' '}
                <span className="font-mono font-semibold text-[#24231F]">VIEWER</span>.
                Quản trị viên có thể cấp quyền chỉnh sửa hoặc quản trị trong mục Cài đặt.
              </p>
            </div>
          </div>

          <div className="text-center lg:hidden">
            <Link
              href={ROUTES.HOME}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#57534E] hover:text-[#24231F] transition-colors"
            >
              <ArrowLeft className="h-4 w-4" />
              Quay lại trang giới thiệu
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F2F0EB]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
