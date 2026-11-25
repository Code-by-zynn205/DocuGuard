import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Cloud,
  Cpu,
  FileCheck2,
  FileSearch,
  Fingerprint,
  Lock,
  MailCheck,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Workflow,
  Zap,
} from 'lucide-react';
import { IntegrityPlayground } from '@/components/landing/IntegrityPlayground';
import { ROUTES } from '@/constants';

const TRUST_STACK = [
  'SHA-256 Cryptographic Seal',
  'NestJS 12 API',
  'Next.js 16 App Router',
  'Groq Llama 3.3 70B',
  'n8n Workflow Engine',
  'Google Workspace OAuth2',
];

const PIPELINE_STEPS = [
  {
    step: '01',
    node: 'Webhook / Cron Trigger',
    category: 'INGEST',
    latency: '12ms',
    accent: 'from-cyan-400 to-sky-500',
    badgeClass: 'text-cyan-300 bg-cyan-500/15 border-cyan-400/30',
    detail: 'Xác thực header X-DocuGuard-Secret hoặc lịch quét tự động 02:00 AM mỗi ngày.',
  },
  {
    step: '02',
    node: 'SHA-256 & Groq AI Engine',
    category: 'VERIFY',
    latency: '340ms',
    accent: 'from-indigo-400 to-violet-500',
    badgeClass: 'text-indigo-300 bg-indigo-500/15 border-indigo-400/30',
    detail: 'Đối chiếu chữ ký số từng phiên bản, bóc tách metadata hợp đồng & hóa đơn VAT.',
  },
  {
    step: '03',
    node: 'Risk Router (IF / Switch)',
    category: 'DECIDE',
    latency: '8ms',
    accent: 'from-amber-400 to-orange-500',
    badgeClass: 'text-amber-300 bg-amber-500/15 border-amber-400/30',
    detail: 'Phân luồng Healthy / Expiring / Tampered theo ngưỡng SLA và cấp độ bảo mật.',
  },
  {
    step: '04',
    node: 'Safe Recovery + Error Guard',
    category: 'RESPOND',
    latency: '1.2s',
    accent: 'from-emerald-400 to-teal-500',
    badgeClass: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/30',
    detail: 'Gửi Gmail phê duyệt khôi phục 1-Click & ghi nhận Global Dead-Letter Error Trigger.',
  },
];

export default function ProductLandingPage() {
  return (
    <div className="min-h-screen bg-[#06080f] text-slate-100 selection:bg-cyan-500/30 selection:text-cyan-100">
      {/* Floating Glass Navbar */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#06080f]/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href={ROUTES.HOME} className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400 to-indigo-600 text-white shadow-lg shadow-cyan-500/25 ring-1 ring-white/20 transition-transform duration-200 group-hover:scale-105">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold tracking-tight text-white">
                DocuGuard
              </span>
              <span className="hidden sm:inline-flex items-center rounded-md border border-cyan-400/30 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                v2.0
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-7 text-xs font-medium text-slate-400">
            <a href="#capabilities" className="hover:text-white transition-colors">
              Tính năng
            </a>
            <a href="#playground" className="hover:text-white transition-colors">
              Sandbox SHA-256
            </a>
            <a href="#automation" className="hover:text-white transition-colors">
              n8n Pipeline
            </a>
            <a href="#architecture" className="hover:text-white transition-colors">
              Kiến trúc
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <Link
              href={ROUTES.LOGIN}
              prefetch={false}
              className="rounded-lg px-3.5 py-2 text-xs font-medium text-slate-300 hover:bg-white/8 hover:text-white transition-colors"
            >
              Đăng nhập
            </Link>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-500/25 hover:from-cyan-400 hover:to-indigo-500 transition-all"
            >
              Mở Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Atmospheric Hero Section */}
      <section className="relative overflow-hidden border-b border-white/8 bg-hero-mesh">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle opacity-60 [mask-image:radial-gradient(ellipse_at_center,black_45%,transparent_85%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3.5 py-1.5 text-xs font-medium text-cyan-200 shadow-sm shadow-cyan-500/10">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                <span>Zero-Trust Document Integrity &amp; n8n Automation</span>
              </div>

              <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl lg:text-[52px] leading-[1.08]">
                Bảo vệ toàn vẹn tài liệu.{' '}
                <span className="text-gradient-brand">
                  Phản ứng sự cố trong tích tắc.
                </span>
              </h1>

              <p className="max-w-xl text-base leading-relaxed text-slate-400">
                DocuGuard giám sát chữ ký <strong className="text-slate-200 font-semibold">SHA-256</strong> liên tục,
                chấm điểm rủi ro kho tài liệu theo thời gian thực, điều phối{' '}
                <strong className="text-slate-200 font-semibold">8 workflow n8n + Groq AI</strong> và khôi phục an toàn 1-Click qua Gmail.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-500/25 hover:from-cyan-400 hover:to-indigo-500 hover:-translate-y-0.5 transition-all"
                >
                  Khởi chạy Workspace
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.AUTOMATION)}`}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-5 py-3 text-sm font-semibold text-slate-200 hover:bg-white/[0.08] hover:border-cyan-400/40 transition-all"
                >
                  <Workflow className="h-4 w-4 text-cyan-400" />
                  Xem n8n Studio
                </Link>
              </div>

              {/* Proof Metrics */}
              <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-6">
                <div>
                  <p className="font-mono text-2xl font-bold text-white tabular-nums">
                    SHA-256
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Niêm phong từng phiên bản
                  </p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-bold text-cyan-300 tabular-nums">
                    8 Flows
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Tự động hóa n8n &amp; Groq AI
                  </p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                    1-Click
                  </p>
                  <p className="mt-1 text-xs text-slate-400">
                    Safe Recovery qua Gmail
                  </p>
                </div>
              </div>
            </div>

            <div id="playground" className="lg:col-span-6">
              <IntegrityPlayground />
            </div>
          </div>
        </div>
      </section>

      {/* Powered-By Trust Strip */}
      <div className="border-b border-white/8 bg-[#090d16]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
          <span className="font-mono text-[11px] uppercase tracking-widest text-slate-500">
            Powered by
          </span>
          {TRUST_STACK.map((tech) => (
            <span
              key={tech}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400"
            >
              <span className="h-1 w-1 rounded-full bg-cyan-400/70" />
              {tech}
            </span>
          ))}
        </div>
      </div>

      {/* Asymmetric Bento Grid — Core Capabilities */}
      <section id="capabilities" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-indigo-300">
            <Sparkles className="h-3.5 w-3.5" />
            Core Security Platform
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
            Thiết kế chuẩn SOC cho vận hành tài liệu doanh nghiệp
          </h2>
          <p className="text-sm leading-relaxed text-slate-400">
            Mỗi module kết hợp giữa giám sát mật mã học, phân loại AI và tự động hóa khôi phục — mọi thao tác đều bất biến trong Audit Logs.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-5 lg:grid-cols-3">
          {/* Featured Bento Card 1: Document Vault (2 cols) */}
          <div className="bento-card rounded-2xl p-6 lg:col-span-2 flex flex-col justify-between gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-md space-y-2">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-400 ring-1 ring-cyan-400/30">
                  <Lock className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-white">
                  Document Vault &amp; SHA-256 Cryptographic Seal
                </h3>
                <p className="text-xs leading-relaxed text-slate-400">
                  Mọi tệp tải lên được băm SHA-256 theo từng phiên bản, lưu bản sao lưu cô lập và tự động phát hiện thay đổi dù chỉ 1 byte.
                </p>
              </div>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-300">
                100% Tamper-Evident
              </span>
            </div>

            {/* Mini Live Ledger Preview */}
            <div className="rounded-xl border border-white/8 bg-[#060913]/90 p-3.5 font-mono text-[11px] space-y-2">
              {[
                {
                  file: 'HopDong_NDA_Enterprise_2026.pdf',
                  ver: 'v3',
                  hash: '8f4b2c...91e0a4',
                  status: 'VERIFIED',
                  ok: true,
                },
                {
                  file: 'BaoCao_TaiChinh_Q4_Audited.pdf',
                  ver: 'v2',
                  hash: '3a9d11...c74f02',
                  status: 'VERIFIED',
                  ok: true,
                },
                {
                  file: 'HoaDon_VAT_CloudInfra_Q4.pdf',
                  ver: 'v1',
                  hash: 'e019fa...44b8d9',
                  status: 'QUARANTINED',
                  ok: false,
                },
              ].map((row) => (
                <div
                  key={row.file}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Fingerprint
                      className={`h-3.5 w-3.5 shrink-0 ${row.ok ? 'text-cyan-400' : 'text-rose-400'}`}
                    />
                    <span className="truncate text-slate-200">{row.file}</span>
                    <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-slate-400">
                      {row.ver}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="hidden sm:inline text-slate-500">{row.hash}</span>
                    <span
                      className={[
                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                        row.ok
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300',
                      ].join(' ')}
                    >
                      {row.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Bento Card 2: Health Scanner & Risk Radar */}
          <div className="bento-card rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/30">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-white">
                Health Scanner &amp; Risk Radar
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                Chấm điểm sức khỏe toàn bộ kho tài liệu (0–100), cảnh báo hợp đồng sắp hết hạn hoặc sai lệch chữ ký số.
              </p>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#060913]/90 p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-medium text-slate-400">Vault Health Score</span>
                <span className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">
                  96<span className="text-xs text-slate-500">/100</span>
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/8">
                <div className="h-full w-[96%] rounded-full bg-gradient-to-r from-cyan-400 via-emerald-400 to-teal-300" />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[10px]">
                <div className="rounded-lg bg-emerald-500/10 py-1.5 text-emerald-300">
                  94% Healthy
                </div>
                <div className="rounded-lg bg-amber-500/10 py-1.5 text-amber-300">
                  4% Expiring
                </div>
                <div className="rounded-lg bg-rose-500/10 py-1.5 text-rose-300">
                  2% Alert
                </div>
              </div>
            </div>
          </div>

          {/* Bento Card 3: Safe Recovery 1-Click */}
          <div className="bento-card rounded-2xl p-6 flex flex-col justify-between gap-6">
            <div className="space-y-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400 ring-1 ring-amber-400/30">
                <MailCheck className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold text-white">
                Safe Recovery 1-Click qua Gmail
              </h3>
              <p className="text-xs leading-relaxed text-slate-400">
                Tài liệu tối mật gửi email phê duyệt 2 lớp trực tiếp qua Gmail API; khôi phục bản sao lưu sạch chỉ với 1 lần nhấn.
              </p>
            </div>

            <div className="rounded-xl border border-white/8 bg-[#060913]/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-white">Gmail Approval #REC-409</span>
                <span className="font-mono text-[10px] text-amber-300">AWAITING</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Khôi phục <code className="text-cyan-300">NDA_2026.pdf</code> từ snapshot SHA-256 sạch?
              </p>
              <div className="flex items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-1 text-[10px] font-semibold text-emerald-300">
                  <CheckCircle2 className="h-3 w-3" />
                  Approve 1-Click
                </span>
                <span className="rounded-md border border-white/10 px-2.5 py-1 text-[10px] text-slate-400">
                  Quarantine
                </span>
              </div>
            </div>
          </div>

          {/* Featured Bento Card 4: Groq AI Classifier (2 cols) */}
          <div className="bento-card rounded-2xl p-6 lg:col-span-2 flex flex-col justify-between gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg space-y-2">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-400 ring-1 ring-indigo-400/30">
                  <Bot className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-bold text-white">
                  PDF Classifier &amp; Invoice Audit AI (Groq Llama 3.3 70B)
                </h3>
                <p className="text-xs leading-relaxed text-slate-400">
                  Tự động đọc nội dung PDF, chuẩn hóa tên tệp theo quy ước doanh nghiệp, đối chiếu VAT &amp; tài khoản thụ hưởng để chặn gian lận hóa đơn.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-2.5 py-1 font-mono text-[11px] font-semibold text-indigo-300">
                <Cpu className="h-3 w-3" />
                llama-3.3-70b
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-white/8 bg-[#060913]/90 p-3.5 text-xs">
              <div className="rounded-lg border border-white/6 bg-white/[0.02] p-3 space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  AI Normalized Filename
                </p>
                <p className="font-mono text-xs font-semibold text-cyan-300 truncate">
                  [HoaDon]_VietCloud_2026-11.pdf
                </p>
                <p className="text-[11px] text-slate-400">
                  Confidence: <span className="text-emerald-400 font-semibold">99.4%</span> • Department: Tài chính
                </p>
              </div>
              <div className="rounded-lg border border-white/6 bg-white/[0.02] p-3 space-y-1.5">
                <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                  Invoice Audit Result
                </p>
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                  <FileCheck2 className="h-3.5 w-3.5" />
                  VAT &amp; Bank Account Verified
                </p>
                <p className="text-[11px] text-slate-400">
                  Tự động đồng bộ Google Drive &amp; ghi nhận AuditLog
                </p>
              </div>
            </div>
          </div>

          {/* Bento Card 5: Full-width Google Drive Sync & Chrome Web Clipper */}
          <div className="bento-card rounded-2xl p-6 lg:col-span-3 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400 ring-1 ring-sky-400/30">
                <Cloud className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">
                  Google Drive Sync &amp; Smart Web Clipper Extension
                </h3>
                <p className="max-w-2xl text-xs leading-relaxed text-slate-400">
                  Đồng bộ 2 chiều với Google Drive cá nhân/doanh nghiệp và bôi đen dữ liệu trực tiếp trên Google Search hoặc Facebook bằng Chrome Extension để Groq AI phân loại và niêm phong vào kho.
                </p>
              </div>
            </div>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DRIVE_CLIPPER)}`}
              prefetch={false}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-2.5 text-xs font-semibold text-white hover:border-cyan-400/40 hover:bg-white/[0.09] transition-all"
            >
              Mở Drive &amp; Clipper
              <ChevronRight className="h-3.5 w-3.5 text-cyan-400" />
            </Link>
          </div>
        </div>
      </section>

      {/* Visual n8n Orchestration Pipeline */}
      <section
        id="automation"
        className="relative border-y border-white/8 bg-[#090d16] overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-grid-subtle opacity-45"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-24 sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-500/10 px-3 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                <Workflow className="h-3.5 w-3.5" />
                n8n Orchestration Canvas
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Điều phối 8 luồng tự động hóa chuẩn Enterprise
              </h2>
              <p className="text-sm text-slate-400">
                Sẵn sàng import vào n8n: Quét sức khỏe, Xử lý sự cố, Safe Recovery, Web Clipper AI, Phân loại PDF, Kiểm toán hóa đơn, Giám sát hết hạn hợp đồng và Global Error Guard.
              </p>
            </div>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.AUTOMATION)}`}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-500/20 transition-all shrink-0"
            >
              Mở Automation Studio
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* Connected Workflow Nodes */}
          <div className="relative mt-12 grid grid-cols-1 gap-5 md:grid-cols-4">
            {/* Horizontal glowing beam connector on desktop */}
            <div
              aria-hidden="true"
              className="pointer-events-none hidden md:block absolute top-11 left-[12%] right-[12%] h-[2px] bg-gradient-to-r from-cyan-500/40 via-indigo-500/50 to-emerald-500/40"
            />

            {PIPELINE_STEPS.map((item) => (
              <div
                key={item.step}
                className="bento-card relative rounded-2xl p-5 flex flex-col justify-between gap-4 bg-[#0c111d]/90"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold ${item.badgeClass}`}
                    >
                      {item.step} • {item.category}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-400">
                      <Zap className="h-3 w-3 text-amber-400" />
                      {item.latency}
                    </span>
                  </div>

                  <div
                    className={`mt-4 h-1 w-12 rounded-full bg-gradient-to-r ${item.accent}`}
                  />

                  <h3 className="mt-3 text-sm font-bold text-white">
                    {item.node}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                    {item.detail}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-white/8 pt-3 font-mono text-[10px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400">
                    <Activity className="h-3 w-3" />
                    ACTIVE
                  </span>
                  <span>retry: 3x</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Architecture & High-Impact Final CTA */}
      <section id="architecture" className="mx-auto max-w-6xl px-4 py-24 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-white/12 bg-gradient-to-br from-[#0e1628] via-[#0b101d] to-[#08121f] p-8 sm:p-12 shadow-2xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-indigo-600/20 blur-3xl"
          />

          <div className="relative grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-cyan-400">
                Production-Ready Architecture
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Sẵn sàng triển khai lên hạ tầng cloud &amp; tên miền doanh nghiệp
              </h2>
              <p className="text-sm leading-relaxed text-slate-400">
                Kiến trúc tách biệt Next.js 16 Frontend, NestJS 12 API, MongoDB và n8n Orchestrator giúp bạn vận hành an toàn với HTTPS tự động, kiểm toán đầy đủ và phân quyền RBAC chi tiết.
              </p>
              <ul className="grid grid-cols-1 gap-2.5 pt-2 text-xs text-slate-300 sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  RBAC phân quyền Admin / Auditor / Viewer
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  Google OAuth2 + Gmail API + Drive Sync
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  Nhật ký kiểm toán AuditLog bất biến
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  Global Error Trigger &amp; Execution Replay
                </li>
              </ul>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-3">
              <Link
                href={ROUTES.LOGIN}
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 to-indigo-600 px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-cyan-500/25 hover:from-cyan-400 hover:to-indigo-500 transition-all"
              >
                <ShieldCheck className="h-4 w-4" />
                Đăng nhập vào DocuGuard SOC
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DOCUMENTS)}`}
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-6 py-3.5 text-sm font-semibold text-slate-200 hover:bg-white/[0.08] hover:border-cyan-400/40 transition-all"
              >
                <FileSearch className="h-4 w-4 text-cyan-400" />
                Khám phá Kho tài liệu
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/8 bg-[#05070d]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-xs text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-cyan-400" />
            <span className="font-semibold text-slate-200">DocuGuard</span>
            <span>— Zero-Trust Document Security &amp; Automation Suite</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#capabilities" className="hover:text-white transition-colors">
              Tính năng
            </a>
            <a href="#playground" className="hover:text-white transition-colors">
              Sandbox SHA-256
            </a>
            <a href="#automation" className="hover:text-white transition-colors">
              n8n Pipeline
            </a>
            <Link href={ROUTES.LOGIN} prefetch={false} className="hover:text-white transition-colors">
              Đăng nhập
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
