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
          user?: AuthSessionUser;
        };
        if (parsed.accessToken && parsed.user) {
          setAuthSession(parsed.accessToken, parsed.user);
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

  const completeLogin = (token: string, user: AuthSessionUser) => {
    setAuthSession(token, user);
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
        { mockFallback: false },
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
            ? 'SOC Administrator'
            : apiUser.role === 'reviewer' || apiUser.role === 'auditor'
              ? 'Security Reviewer'
              : 'Document Viewer',
      };

      completeLogin(token, user);
    } catch (err) {
      const msg = normalizeApiError(err);
      setErrorMsg(msg || 'Email hoặc mật khẩu không chính xác.');
      toast.error('Đăng nhập thất bại', 'Vui lòng kiểm tra lại email và mật khẩu.');
      setSubmitting(false);
    }
  };

  return (
    <div className="relative grid min-h-screen grid-cols-1 bg-[#06080f] text-slate-100 lg:grid-cols-12">
      {/* Left Showcase Panel (Desktop) */}
      <div className="relative hidden overflow-hidden border-r border-white/8 bg-hero-mesh p-10 lg:col-span-6 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle opacity-50"
        />

        {/* Brand + Back link */}
        <div className="relative flex items-center justify-between">
          <Link href={ROUTES.HOME} className="flex items-center gap-2.5 group">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-lg shadow-cyan-500/25 ring-1 ring-white/20">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight text-white">
                DocuGuard
              </span>
              <p className="font-mono text-[10px] uppercase tracking-widest text-cyan-300">
                SOC Integrity Suite
              </p>
            </div>
          </Link>

          <Link
            href={ROUTES.HOME}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Trang chủ
          </Link>
        </div>

        {/* Center Narrative + Live Telemetry Preview */}
        <div className="relative space-y-7 max-w-lg">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Zero-Trust Document Vault Online
            </span>
            <h2 className="text-3xl font-bold tracking-tight text-white xl:text-4xl leading-tight">
              Giám sát toàn vẹn{' '}
              <span className="text-gradient-brand">SHA-256 &amp; Trợ lý AI</span>{' '}
              trong một bảng điều khiển duy nhất.
            </h2>
            <p className="text-sm leading-relaxed text-slate-400">
              Đăng nhập để quản trị kho tài liệu niêm phong, theo dõi Risk Radar, phê duyệt Safe Recovery 1-Click và đồng bộ Google Drive.
            </p>
          </div>

          {/* Live Security Posture Card */}
          <div className="bento-card rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Live Vault Telemetry
              </span>
              <span className="font-mono text-xs font-bold text-emerald-400">
                99.98% INTACT
              </span>
            </div>

            <div className="space-y-2 font-mono text-[11px]">
              {[
                { name: 'HopDong_NDA_2026.pdf', hash: '8f4b2c...91e0a4' },
                { name: 'BaoCao_KiemToan_Q4.pdf', hash: '3a9d11...c74f02' },
              ].map((doc) => (
                <div
                  key={doc.name}
                  className="flex items-center justify-between rounded-lg border border-white/6 bg-black/30 px-3 py-2"
                >
                  <span className="inline-flex items-center gap-2 text-slate-200 truncate">
                    <Fingerprint className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                    <span className="truncate">{doc.name}</span>
                  </span>
                  <span className="text-emerald-400 shrink-0">{doc.hash}</span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                RBAC JWT Auth
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                Immutable AuditLog
              </span>
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-cyan-400" />
                Google OAuth2
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Copyright */}
        <p className="relative text-xs text-slate-500">
          DocuGuard Zero-Trust Document Integrity Platform • v2.0
        </p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="relative flex flex-col items-center justify-center px-4 py-12 sm:px-8 lg:col-span-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(6,182,212,0.12),transparent_45%)] lg:hidden"
        />

        <div className="relative z-10 w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-lg shadow-cyan-500/25 ring-1 ring-white/20 lg:hidden">
              <Shield className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="mt-4 text-2xl font-bold tracking-tight text-white lg:mt-0">
              Đăng nhập DocuGuard SOC
            </h1>
            <p className="mt-1.5 text-sm text-slate-400">
              Nhập tài khoản quản trị hoặc sử dụng Google Workspace để tiếp tục.
            </p>
          </div>

          {/* Login Card */}
          <div className="rounded-2xl border border-white/10 bg-[#0c111d]/95 p-6 sm:p-7 shadow-2xl shadow-black/60 backdrop-blur-xl space-y-5">
            {errorMsg && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/35 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
              >
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Email doanh nghiệp
                </label>
                <div className="relative">
                  <Mail
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
                    aria-hidden="true"
                  />
                  <input
                    id="login-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@docuguard.io"
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#060913] pl-10 pr-3.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/25 transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="mb-1.5 block text-xs font-semibold text-slate-300"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <Lock
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500"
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
                    className="h-11 w-full rounded-xl border border-white/10 bg-[#060913] pl-10 pr-10 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/70 focus:outline-none focus:ring-2 focus:ring-cyan-500/25 transition-all"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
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

              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-white/12 bg-white/[0.04] px-4 text-sm font-semibold text-white transition-all hover:border-cyan-400/50 hover:bg-white/[0.08] cursor-pointer"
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
            <div className="rounded-xl border border-white/8 bg-white/[0.025] p-3.5 text-[11px] leading-relaxed text-slate-400">
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <UserCheck className="h-3.5 w-3.5 text-cyan-400" />
                Chính sách phân quyền RBAC (Least Privilege)
              </div>
              <p className="mt-1">
                Tài khoản đăng nhập Google lần đầu được cấp quyền{' '}
                <span className="font-mono font-semibold text-slate-200">VIEWER</span>.
                Quản trị viên (<span className="font-mono text-rose-300">ADMIN</span>) có thể nâng cấp lên{' '}
                <span className="font-mono text-cyan-300">REVIEWER</span> hoặc{' '}
                <span className="font-mono text-rose-300">ADMIN</span> trong mục Cài đặt → Phân quyền.
              </p>
            </div>
          </div>

          <div className="text-center lg:hidden">
            <Link
              href={ROUTES.HOME}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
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
    <Suspense fallback={<div className="min-h-screen bg-[#06080f]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
