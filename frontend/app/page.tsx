import Link from 'next/link';
import {
  Activity,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronRight,
  Cloud,
  FileCheck2,
  FileSearch,
  Fingerprint,
  FolderKanban,
  Lock,
  MailCheck,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { IntegrityPlayground } from '@/components/landing/IntegrityPlayground';
import { ROUTES } from '@/constants';

const TRUST_STACK = [
  'Tự động sắp xếp thư mục thông minh',
  'Niêm phong toàn vẹn SHA-256',
  'Giám sát tự động 24/7',
  'Trợ lý AI hỏi đáp tài liệu',
  'Đồng bộ Google Drive',
  'Khôi phục 1-Click qua Email',
];

const PIPELINE_STEPS = [
  {
    step: '01',
    node: 'Tự động sắp xếp & niêm phong',
    category: 'SẮP XẾP',
    latency: 'Tức thì',
    accent: 'bg-blue-600',
    badgeClass: 'text-blue-700 bg-blue-50 border-blue-200',
    detail:
      'Mỗi tài liệu cũ hay mới tải lên từ máy hoặc Google Drive đều tự động phân vào đúng thư mục và tạo dấu vân tay SHA-256.',
  },
  {
    step: '02',
    node: 'Phân loại & Kiểm toán AI',
    category: 'PHÂN TÍCH',
    latency: 'Tự động',
    accent: 'bg-indigo-600',
    badgeClass: 'text-indigo-700 bg-indigo-50 border-indigo-200',
    detail:
      'Chuẩn hóa tên tài liệu PDF, trích xuất ngày hết hạn hợp đồng và phát hiện sai lệch bất thường trên hóa đơn VAT.',
  },
  {
    step: '03',
    node: 'Cảnh báo & Cách ly tức thì',
    category: 'BẢO VỆ',
    latency: '24/7',
    accent: 'bg-amber-500',
    badgeClass: 'text-amber-700 bg-amber-50 border-amber-200',
    detail:
      'Rà soát định kỳ mỗi ngày, phát hiện chỉnh sửa trái phép hoặc hợp đồng sắp hết hạn và gửi cảnh báo ngay lập tức.',
  },
  {
    step: '04',
    node: 'Khôi phục 1-Click qua Email',
    category: 'PHỤC HỒI',
    latency: '1 chạm',
    accent: 'bg-emerald-600',
    badgeClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    detail:
      'Phê duyệt khôi phục tài liệu mật ngay trong email xác nhận và hoàn nguyên bản gốc sạch 100% chỉ với một cú nhấp.',
  },
];

export default function ProductLandingPage() {
  return (
    <div className="min-h-screen bg-[#F2F0EB] text-[#24231F] selection:bg-[#DDE4EE] selection:text-[#24231F]">
      {/* Warm Matte Clean Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#DCD8CE] bg-[#F7F6F2]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href={ROUTES.HOME} className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#36537E] text-[#FAF9F5] transition-transform duration-200 group-hover:scale-105">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-base font-bold tracking-tight text-[#24231F]">
                DocuGuard
              </span>
              <span className="hidden sm:inline-flex items-center rounded-md border border-[#C6D6E8] bg-[#E6EEF6] px-2 py-0.5 font-mono text-xs font-semibold text-[#2E4A73]">
                v2.0
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#57534E]">
            <a href="#capabilities" className="hover:text-[#36537E] transition-colors">
              Tính năng
            </a>
            <a href="#playground" className="hover:text-[#36537E] transition-colors">
              Kiểm chứng trực tiếp
            </a>
            <a href="#protection" className="hover:text-[#36537E] transition-colors">
              Cơ chế bảo vệ
            </a>
            <a href="#security" className="hover:text-[#36537E] transition-colors">
              Bảo mật
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.LOGIN}
              prefetch={false}
              className="rounded-lg px-4 py-2 text-sm font-medium text-[#44403C] hover:bg-[#EAE7E0] hover:text-[#24231F] transition-colors"
            >
              Đăng nhập
            </Link>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#36537E] px-4 py-2 text-sm font-semibold text-[#FAF9F5] hover:bg-[#2A4266] transition-all"
            >
              Mở Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Soft Warm Paper Hero Section (Zero White Glare) */}
      <section className="relative overflow-hidden border-b border-[#DCD8CE] bg-[#F7F6F2] bg-hero-mesh">
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-22">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2.5 rounded-full border border-[#C6D6E8] bg-[#E6EEF6] px-4 py-1.5 text-[13px] font-semibold text-[#2E4A73]">
                <span className="h-2 w-2 rounded-full bg-[#2E7D5E]" />
                <span>Quản trị, sắp xếp &amp; bảo vệ tài liệu thông minh</span>
              </div>

              <h1 className="text-4xl font-bold tracking-tight text-[#24231F] sm:text-5xl leading-[1.15]">
                Sắp xếp gọn gàng.{' '}
                <span className="text-[#36537E]">
                  Bảo vệ toàn vẹn tài liệu tức thì.
                </span>
              </h1>

              <p className="max-w-xl text-base sm:text-lg leading-relaxed text-[#57534E]">
                DocuGuard tự động phân loại mọi tài liệu cũ và mới vào{' '}
                <strong className="text-[#24231F] font-semibold">Thư mục thông minh</strong>,
                niêm phong <strong className="text-[#24231F] font-semibold">SHA-256</strong> cho từng tệp tin,
                cảnh báo chỉnh sửa trái phép và khôi phục an toàn chỉ với 1 lần nhấn qua Email.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#36537E] px-6 py-3.5 text-[15px] font-semibold text-[#FAF9F5] hover:bg-[#2A4266] transition-all"
                >
                  Bắt đầu sử dụng
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#capabilities"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#D4D0C5] bg-[#FAF9F5] px-5 py-3.5 text-[15px] font-semibold text-[#3F3C36] hover:bg-[#EFECE5] transition-all"
                >
                  <Sparkles className="h-4 w-4 text-[#36537E]" />
                  Khám phá tính năng
                </a>
              </div>

              {/* Proof Metrics */}
              <div className="grid grid-cols-3 gap-6 border-t border-[#DCD8CE] pt-6">
                <div>
                  <p className="font-mono text-2xl font-bold text-[#24231F] tabular-nums">
                    Auto-Sort
                  </p>
                  <p className="mt-1 text-[13px] text-[#57534E]">
                    Tự động chia thư mục
                  </p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-bold text-[#36537E] tabular-nums">
                    SHA-256
                  </p>
                  <p className="mt-1 text-[13px] text-[#57534E]">
                    Niêm phong từng phiên bản
                  </p>
                </div>
                <div>
                  <p className="font-mono text-2xl font-bold text-[#21634A] tabular-nums">
                    1-Click
                  </p>
                  <p className="mt-1 text-[13px] text-[#57534E]">
                    Khôi phục qua Email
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

      {/* Clean Trust Strip */}
      <div className="border-b border-[#DCD8CE] bg-[#EAE7E0]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-3 px-4 py-4 sm:px-6">
          {TRUST_STACK.map((tech) => (
            <span
              key={tech}
              className="inline-flex items-center gap-2 text-[13px] font-medium text-[#3F3C36]"
            >
              <CheckCircle2 className="h-4 w-4 text-[#36537E] shrink-0" />
              {tech}
            </span>
          ))}
        </div>
      </div>

      {/* Core Capabilities — Soft Warm Matte Cards */}
      <section id="capabilities" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#C6D6E8] bg-[#E6EEF6] px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#2E4A73]">
            <Sparkles className="h-3.5 w-3.5" />
            Tính năng cốt lõi
          </div>
          <h2 className="text-3xl font-bold tracking-tight text-[#24231F] sm:text-4xl">
            Gọn gàng như ổ đĩa hiện đại, an toàn chuẩn doanh nghiệp
          </h2>
          <p className="text-base leading-relaxed text-[#57534E]">
            Kết hợp sắp xếp thư mục tự động, giám sát mật mã học SHA-256, trợ lý AI và khôi phục 1-Click — rõ ràng và dịu mắt khi làm việc lâu dài.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Featured Card 1: Smart Folders & Document Vault (2 cols) */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-7 lg:col-span-2 flex flex-col justify-between gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg space-y-2.5">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#E6EEF6] text-[#36537E] border border-[#C6D6E8]">
                  <FolderKanban className="h-5 w-5" />
                </div>
                <h3 className="text-xl font-bold text-[#24231F]">
                  Thư mục thông minh &amp; Niêm phong SHA-256
                </h3>
                <p className="text-sm leading-relaxed text-[#57534E]">
                  Tự động dọn dẹp tài liệu cũ và phân loại ngay tài liệu mới vào đúng thư mục (Học tập, Tài chính, Hợp đồng, Nhân sự, Dự án...) kèm dấu vân tay SHA-256 chống chỉnh sửa trái phép.
                </p>
              </div>
              <span className="rounded-full border border-[#C2DFD0] bg-[#E6F2EC] px-3 py-1 font-mono text-xs font-semibold text-[#21634A]">
                100% Chống giả mạo
              </span>
            </div>

            {/* Clean Ledger Preview */}
            <div className="rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-4 font-mono text-xs space-y-2.5">
              {[
                {
                  file: 'HopDong_NDA_Enterprise_2026.pdf',
                  folder: 'Hợp đồng & Pháp lý',
                  hash: '8f4b2c...91e0a4',
                  status: 'VERIFIED',
                  ok: true,
                },
                {
                  file: 'BaoCao_TaiChinh_Q4_Audited.pdf',
                  folder: 'Tài chính & Hóa đơn',
                  hash: '3a9d11...c74f02',
                  status: 'VERIFIED',
                  ok: true,
                },
                {
                  file: 'HoaDon_VAT_CloudInfra_Q4.pdf',
                  folder: 'Tài chính & Hóa đơn',
                  hash: 'e019fa...44b8d9',
                  status: 'QUARANTINED',
                  ok: false,
                },
              ].map((row) => (
                <div
                  key={row.file}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Fingerprint
                      className={`h-4 w-4 shrink-0 ${row.ok ? 'text-[#36537E]' : 'text-[#9E3542]'}`}
                    />
                    <span className="truncate font-semibold text-[#24231F]">{row.file}</span>
                    <span className="hidden sm:inline rounded-md bg-[#E6EEF6] border border-[#C6D6E8] px-2 py-0.5 font-sans text-[11px] font-medium text-[#2E4A73]">
                      {row.folder}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="hidden md:inline text-[#6B665E]">{row.hash}</span>
                    <span
                      className={[
                        'rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                        row.ok
                          ? 'bg-[#E6F2EC] text-[#21634A] border border-[#C2DFD0]'
                          : 'bg-[#F7E7E9] text-[#9E3542] border border-[#E5C2C7]',
                      ].join(' ')}
                    >
                      {row.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Card 2: Health Scanner */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-7 flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#E6F2EC] text-[#21634A] border border-[#C2DFD0]">
                <ShieldAlert className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-bold text-[#24231F]">
                Kiểm tra sức khỏe kho
              </h3>
              <p className="text-sm leading-relaxed text-[#57534E]">
                Chấm điểm an toàn toàn bộ kho tài liệu (0–100), cảnh báo hợp đồng sắp hết hạn hoặc sai lệch chữ ký số.
              </p>
            </div>

            <div className="rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-4 space-y-3">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-[#57534E]">Điểm an toàn kho</span>
                <span className="font-mono text-2xl font-bold text-[#21634A] tabular-nums">
                  98<span className="text-xs text-[#6B665E]">/100</span>
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#DFDCD3]">
                <div className="h-full w-[98%] rounded-full bg-[#2E7D5E]" />
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px] font-semibold">
                <div className="rounded-lg bg-[#E6F2EC] border border-[#C2DFD0] py-1.5 text-[#21634A]">
                  94% An toàn
                </div>
                <div className="rounded-lg bg-[#F7EFE0] border border-[#E6D4B2] py-1.5 text-[#8F5312]">
                  4% Sắp hạn
                </div>
                <div className="rounded-lg bg-[#F7E7E9] border border-[#E5C2C7] py-1.5 text-[#9E3542]">
                  2% Cảnh báo
                </div>
              </div>
            </div>
          </div>

          {/* Card 3: Safe Recovery */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-7 flex flex-col justify-between gap-6">
            <div className="space-y-2.5">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#F7EFE0] text-[#8F5312] border border-[#E6D4B2]">
                <MailCheck className="h-5 w-5" />
              </div>
              <h3 className="text-xl font-bold text-[#24231F]">
                Khôi phục 1-Click qua Gmail
              </h3>
              <p className="text-sm leading-relaxed text-[#57534E]">
                Tài liệu quan trọng gửi email xác nhận 2 lớp trực tiếp qua Gmail; phục hồi bản gốc sạch chỉ với một chạm.
              </p>
            </div>

            <div className="rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-[#24231F]">Yêu cầu khôi phục #REC-409</span>
                <span className="font-mono text-[11px] font-semibold text-[#8F5312]">CHỜ DUYỆT</span>
              </div>
              <p className="text-[13px] text-[#57534E]">
                Khôi phục <code className="font-semibold text-[#36537E]">NDA_2026.pdf</code> từ bản sao lưu gốc?
              </p>
              <div className="flex items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1 rounded-md bg-[#2E7D5E] px-3 py-1.5 text-xs font-semibold text-[#FAF9F5]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Duyệt 1-Click
                </span>
                <span className="rounded-md border border-[#D4D0C5] bg-[#FAF9F5] px-3 py-1.5 text-xs font-medium text-[#3F3C36]">
                  Cách ly
                </span>
              </div>
            </div>
          </div>

          {/* Featured Card 4: AI Classifier & Invoice Audit (2 cols) */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-7 lg:col-span-2 flex flex-col justify-between gap-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-lg space-y-2.5">
                <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAE9F5] text-[#45417A] border border-[#CECCE6]">
                  <Bot className="h-5 w-5" />
                </div>
                <h3 className="text-xl font-bold text-[#24231F]">
                  Trợ lý AI phân loại, hỏi đáp &amp; kiểm toán hóa đơn
                </h3>
                <p className="text-sm leading-relaxed text-[#57534E]">
                  Tự động đọc nội dung tệp, chuẩn hóa tên theo quy chuẩn doanh nghiệp, đối chiếu VAT &amp; số tài khoản ngân hàng và cho phép hỏi đáp trực tiếp trên tài liệu.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#CECCE6] bg-[#EAE9F5] px-3 py-1 font-mono text-xs font-semibold text-[#45417A]">
                <Sparkles className="h-3.5 w-3.5" />
                Smart AI
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-4 text-sm">
              <div className="rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] p-3.5 space-y-1.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B665E]">
                  Tên chuẩn hóa bởi AI
                </p>
                <p className="font-mono text-[13px] font-bold text-[#36537E] truncate">
                  [HoaDon]_VietCloud_2026-11.pdf
                </p>
                <p className="text-xs text-[#57534E]">
                  Độ chính xác: <span className="text-[#21634A] font-semibold">99.4%</span> • Tài chính &amp; Hóa đơn
                </p>
              </div>
              <div className="rounded-lg border border-[#E5E2D9] bg-[#FAF9F5] p-3.5 space-y-1.5">
                <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#6B665E]">
                  Kết quả kiểm toán hóa đơn
                </p>
                <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#21634A]">
                  <FileCheck2 className="h-4 w-4" />
                  VAT &amp; Tài khoản thụ hưởng hợp lệ
                </p>
                <p className="text-xs text-[#57534E]">
                  Tự động lưu thư mục &amp; ghi nhận Nhật ký kiểm toán
                </p>
              </div>
            </div>
          </div>

          {/* Card 5: Full-width Google Drive & Web Clipper */}
          <div className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-7 lg:col-span-3 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E5F0F5] text-[#2B5D75] border border-[#C1DCE8]">
                <Cloud className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg font-bold text-[#24231F]">
                  Đồng bộ Google Drive &amp; Lưu nhanh từ trình duyệt
                </h3>
                <p className="max-w-2xl text-sm leading-relaxed text-[#57534E]">
                  Đồng bộ trực tiếp với Google Drive cá nhân/doanh nghiệp và lưu bài viết, ghi chú trực tiếp từ trình duyệt — mọi tệp mới đồng bộ sẽ tự động được chia vào đúng thư mục.
                </p>
              </div>
            </div>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DRIVE_CLIPPER)}`}
              prefetch={false}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#D4D0C5] bg-[#F2F0EB] px-5 py-3 text-sm font-semibold text-[#24231F] hover:bg-[#EAE7E0] transition-all"
            >
              Mở Drive &amp; Lưu web
              <ChevronRight className="h-4 w-4 text-[#36537E]" />
            </Link>
          </div>
        </div>
      </section>

      {/* 4-Layer Automatic Protection Flow */}
      <section
        id="protection"
        className="border-y border-[#DCD8CE] bg-[#EAE7E0]"
      >
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#C6D6E8] bg-[#E6EEF6] px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-[#2E4A73]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Quy trình vận hành tự động
              </div>
              <h2 className="text-3xl font-bold tracking-tight text-[#24231F] sm:text-4xl">
                4 lớp bảo vệ khép kín, vận hành âm thầm 24/7
              </h2>
              <p className="text-base text-[#57534E]">
                Từ lúc tải lên tài liệu, tự động phân vào thư mục, kiểm tra sức khỏe, nhắc hạn hợp đồng đến khôi phục 1-Click — tất cả diễn ra tự động hoàn toàn.
              </p>
            </div>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DOCUMENTS)}`}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#C6D6E8] bg-[#FAF9F5] px-5 py-3 text-sm font-semibold text-[#2E4A73] hover:bg-[#E6EEF6] transition-all shrink-0"
            >
              Mở Kho tài liệu
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-4">
            {PIPELINE_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-[#DFDCD3] bg-[#FAF9F5] p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center rounded-md border px-2.5 py-1 font-mono text-[11px] font-bold ${item.badgeClass}`}
                    >
                      {item.step} • {item.category}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono text-xs font-medium text-[#6B665E]">
                      <Zap className="h-3.5 w-3.5 text-[#9A5B13]" />
                      {item.latency}
                    </span>
                  </div>

                  <div className="mt-4 h-1 w-12 rounded-full bg-[#36537E]" />

                  <h3 className="mt-3.5 text-base font-bold text-[#24231F]">
                    {item.node}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#57534E]">
                    {item.detail}
                  </p>
                </div>

                <div className="flex items-center justify-between border-t border-[#E5E2D9] pt-3.5 font-mono text-[11px] font-medium text-[#6B665E]">
                  <span className="inline-flex items-center gap-1.5 text-[#21634A] font-semibold">
                    <Activity className="h-3.5 w-3.5" />
                    HOẠT ĐỘNG 24/7
                  </span>
                  <span>Tự động</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Final CTA Card (Calm Deep Slate Navy — Zero Glare) */}
      <section id="security" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-[#2C4263] bg-[#2D4263] p-8 sm:p-12 text-[#FAF9F5]">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 space-y-4">
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-[#BFD1EA]">
                An toàn chuẩn doanh nghiệp
              </p>
              <h2 className="text-2xl font-bold tracking-tight text-[#FAF9F5] sm:text-3xl">
                Quản lý gọn gàng, bảo vệ toàn vẹn và dịu mắt trên mọi thiết bị
              </h2>
              <p className="text-base leading-relaxed text-[#D8E2F0]">
                Phân quyền chặt chẽ theo vai trò, theo dõi lịch sử truy cập minh bạch và khôi phục dữ liệu tức thì mỗi khi phát sinh sự cố.
              </p>
              <ul className="grid grid-cols-1 gap-3 pt-2 text-sm text-[#EEF3FA] sm:grid-cols-2">
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#86CFAF]" />
                  Phân quyền Admin / Reviewer / Viewer
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#86CFAF]" />
                  Đồng bộ Google Drive &amp; xác nhận Email
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#86CFAF]" />
                  Nhật ký kiểm toán hoạt động bất biến
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#86CFAF]" />
                  Tự động sắp xếp tài liệu cũ &amp; mới
                </li>
              </ul>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-3">
              <Link
                href={ROUTES.LOGIN}
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#FAF9F5] px-6 py-3.5 text-[15px] font-bold text-[#2D4263] hover:bg-[#EFECE5] transition-all"
              >
                <Lock className="h-4 w-4" />
                Đăng nhập DocuGuard
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DOCUMENTS)}`}
                prefetch={false}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/25 bg-white/10 px-6 py-3.5 text-[15px] font-semibold text-[#FAF9F5] hover:bg-white/18 transition-all"
              >
                <FileSearch className="h-4 w-4" />
                Khám phá Kho tài liệu
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Footer */}
      <footer className="border-t border-[#DCD8CE] bg-[#EAE7E0]">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-[#57534E] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#36537E]" />
            <span className="font-bold text-[#24231F]">DocuGuard</span>
            <span>— Nền tảng Quản trị &amp; Bảo vệ Tài liệu Thông minh</span>
          </div>
          <div className="flex items-center gap-6 font-medium">
            <a href="#capabilities" className="hover:text-[#36537E] transition-colors">
              Tính năng
            </a>
            <a href="#playground" className="hover:text-[#36537E] transition-colors">
              Kiểm chứng
            </a>
            <a href="#protection" className="hover:text-[#36537E] transition-colors">
              Cơ chế bảo vệ
            </a>
            <Link href={ROUTES.LOGIN} prefetch={false} className="hover:text-[#36537E] transition-colors">
              Đăng nhập
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
