import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight, Shield } from 'lucide-react';
import { IntegrityPlayground } from '@/components/landing/IntegrityPlayground';
import { ROUTES } from '@/constants';

interface StoryRow {
  eyebrow: string;
  titleLead: string;
  titleAccent: string;
  description: string;
  imageSrc: string;
  imageAlt: string;
  ctaLabel: string;
  ctaHref: string;
  isAnchor?: boolean;
  reverse?: boolean;
  frameClass: string;
  pillClass: string;
  dotClass: string;
  accentTextClass: string;
  ctaClass: string;
}

const STORY_ROWS: StoryRow[] = [
  {
    eyebrow: '01 · Kho riêng tư & Tự sắp xếp',
    titleLead: 'Tự động vào đúng thư mục — ',
    titleAccent: 'và luôn thuộc về bạn.',
    description:
      'Mọi tài liệu tải lên hay đồng bộ từ Google Drive đều được phân loại gọn gàng vào đúng nhóm. Tất cả mặc định riêng tư, chỉ mở cho đúng người bạn chủ động chia sẻ.',
    imageSrc: '/illustrations/vault-organize.jpg',
    imageAlt: 'Minh họa phân loại thư mục thông minh và bảo mật riêng tư DocuGuard',
    ctaLabel: 'Mở Kho tài liệu',
    ctaHref: `${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DOCUMENTS)}`,
    frameClass:
      'border-[#BFDBFE] bg-gradient-to-br from-[#EAF2FE] via-[#F3F8FF] to-[#DBEAFE] shadow-[0_20px_44px_-22px_rgba(37,99,235,0.28)]',
    pillClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    dotClass: 'bg-[#2563EB]',
    accentTextClass: 'text-[#2563EB]',
    ctaClass:
      'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8] hover:border-[#2563EB] hover:bg-[#2563EB] hover:text-white',
  },
  {
    eyebrow: '02 · Toàn vẹn SHA-256',
    titleLead: 'Thay đổi một ký tự cũng phát hiện, ',
    titleAccent: 'hoàn nguyên một chạm.',
    description:
      'Từng phiên bản tệp được niêm phong bằng dấu vân tay mật mã học SHA-256. Khi có chỉnh sửa bất thường, hệ thống gửi cảnh báo ngay lập tức và sẵn sàng khôi phục bản gốc sạch.',
    imageSrc: '/illustrations/integrity-seal.jpg',
    imageAlt: 'Minh họa niêm phong chữ ký số SHA-256 và khôi phục 1-Click',
    ctaLabel: 'Thử kiểm chứng trực tiếp',
    ctaHref: '#playground',
    isAnchor: true,
    reverse: true,
    frameClass:
      'border-[#A7F3D0] bg-gradient-to-br from-[#E7F8F1] via-[#F2FDF8] to-[#D1FAE5] shadow-[0_20px_44px_-22px_rgba(5,150,105,0.24)]',
    pillClass: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]',
    dotClass: 'bg-[#059669]',
    accentTextClass: 'text-[#059669]',
    ctaClass:
      'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857] hover:border-[#059669] hover:bg-[#059669] hover:text-white',
  },
  {
    eyebrow: '03 · Trợ lý tri thức AI',
    titleLead: 'Hỏi bằng ngôn ngữ tự nhiên, ',
    titleAccent: 'đối chiếu tận tệp gốc.',
    description:
      'Đặt câu hỏi trên toàn bộ kho tài liệu trong phạm vi quyền truy cập của bạn. Trợ lý AI tổng hợp nhanh điều khoản, số liệu quan trọng và luôn gắn trích dẫn đến đúng nguồn.',
    imageSrc: '/illustrations/ai-citations.jpg',
    imageAlt: 'Minh họa trợ lý AI tìm kiếm ngữ nghĩa và gắn trích dẫn tài liệu',
    ctaLabel: 'Khám phá Trợ lý AI',
    ctaHref: `${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.AI_CHAT)}`,
    frameClass:
      'border-[#C7D2FE] bg-gradient-to-br from-[#EEF0FF] via-[#F6F7FF] to-[#E0E7FF] shadow-[0_20px_44px_-22px_rgba(79,70,229,0.24)]',
    pillClass: 'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA]',
    dotClass: 'bg-[#4F46E5]',
    accentTextClass: 'text-[#4F46E5]',
    ctaClass:
      'border-[#C7D2FE] bg-[#EEF2FF] text-[#4338CA] hover:border-[#4F46E5] hover:bg-[#4F46E5] hover:text-white',
  },
];

export default function ProductLandingPage() {
  return (
    <div className="min-h-screen bg-[#F6F9FC] text-[#0F172A] selection:bg-[#DBEAFE] selection:text-[#0F172A]">
      {/* Clean Minimal Navbar */}
      <header className="sticky top-0 z-40 border-b border-[#E2E8F0] bg-white/92 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href={ROUTES.HOME} className="flex items-center gap-2.5 group">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#2563EB] text-white shadow-xs transition-transform duration-200 group-hover:scale-105">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-base font-bold tracking-tight text-[#0F172A]">
              DocuGuard
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#475569]">
            <a href="#playground" className="hover:text-[#0F172A] transition-colors">
              Kiểm chứng
            </a>
            <a href="#story" className="hover:text-[#0F172A] transition-colors">
              Khả năng
            </a>
          </nav>

          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.LOGIN}
              prefetch={false}
              className="rounded-lg px-4 py-2 text-sm font-medium text-[#334155] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
            >
              Đăng nhập
            </Link>
            <Link
              href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#1D4ED8] transition-all"
            >
              Mở Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-[#F6F9FC] bg-hero-mesh">
        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-6 space-y-6">
              <h1 className="text-4xl font-bold tracking-tight text-[#0F172A] sm:text-5xl leading-[1.14]">
                Sắp xếp gọn gàng.{' '}
                <span className="text-[#2563EB]">
                  Bảo vệ toàn vẹn tài liệu tức thì.
                </span>
              </h1>

              <p className="max-w-lg text-base sm:text-[17px] leading-relaxed text-[#475569]">
                Lưu trữ riêng tư, tự động phân loại thư mục, giám sát chữ ký số{' '}
                <strong className="font-semibold text-[#0F172A]">SHA-256</strong> và hỏi đáp AI có trích dẫn — tất cả trong một không gian làm việc gọn gàng.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <Link
                  href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3.5 text-[15px] font-semibold text-white shadow-xs hover:bg-[#1D4ED8] transition-all"
                >
                  Bắt đầu sử dụng
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#story"
                  className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-5 py-3.5 text-[15px] font-semibold text-[#334155] hover:bg-[#F8FAFC] hover:border-[#94A3B8] transition-all"
                >
                  Xem cách hoạt động
                </a>
              </div>
            </div>

            <div id="playground" className="lg:col-span-6">
              <IntegrityPlayground />
            </div>
          </div>
        </div>
      </section>

      {/* Alternating 2-Column Editorial Storytelling with Custom Brand Artwork */}
      <section
        id="story"
        className="border-t border-[#E2E8F0] bg-white"
      >
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-28 space-y-24 lg:space-y-32">
          {STORY_ROWS.map((row) => (
            <div
              key={row.eyebrow}
              className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-center lg:gap-16"
            >
              {/* Full-Bleed Vibrant 3D Glassmorphic Artwork */}
              <div
                className={[
                  'lg:col-span-6',
                  row.reverse ? 'lg:order-2' : 'lg:order-1',
                ].join(' ')}
              >
                <div
                  className={[
                    'overflow-hidden rounded-3xl border transition-transform duration-300 hover:-translate-y-1',
                    row.frameClass,
                  ].join(' ')}
                >
                  <Image
                    src={row.imageSrc}
                    alt={row.imageAlt}
                    width={1200}
                    height={900}
                    unoptimized
                    className="block h-auto w-full object-cover"
                  />
                </div>
              </div>

              {/* Balanced Editorial Copy Column */}
              <div
                className={[
                  'lg:col-span-6 space-y-4',
                  row.reverse ? 'lg:order-1 lg:pr-4' : 'lg:order-2 lg:pl-4',
                ].join(' ')}
              >
                <span
                  className={[
                    'inline-flex items-center gap-2 rounded-full border px-3.5 py-1 text-[13.5px] font-semibold tracking-tight',
                    row.pillClass,
                  ].join(' ')}
                >
                  <span className={`h-2 w-2 rounded-full ${row.dotClass}`} />
                  {row.eyebrow}
                </span>

                <h2 className="text-[25px] sm:text-[27px] font-bold tracking-tight text-[#1E293B] leading-[1.3]">
                  {row.titleLead}
                  <span className={row.accentTextClass}>{row.titleAccent}</span>
                </h2>

                <p className="max-w-lg text-[16.5px] leading-[1.7] text-[#475569]">
                  {row.description}
                </p>

                <div className="pt-1.5">
                  {row.isAnchor ? (
                    <a
                      href={row.ctaHref}
                      className={[
                        'inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[15px] font-semibold transition-all',
                        row.ctaClass,
                      ].join(' ')}
                    >
                      {row.ctaLabel}
                      <ArrowUpRight className="h-4 w-4" />
                    </a>
                  ) : (
                    <Link
                      href={row.ctaHref}
                      prefetch={false}
                      className={[
                        'inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-[15px] font-semibold transition-all',
                        row.ctaClass,
                      ].join(' ')}
                    >
                      {row.ctaLabel}
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Quiet Editorial Closing CTA */}
      <section className="border-t border-[#E2E8F0] bg-[#F6F9FC]">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-2xl text-center space-y-6">
            <h2 className="text-3xl font-bold tracking-tight text-[#0F172A] sm:text-4xl">
              Sẵn sàng đưa kho tài liệu về đúng trật tự?
            </h2>
            <p className="text-base leading-relaxed text-[#475569]">
              Đăng nhập để bắt đầu lưu trữ riêng tư, bảo vệ toàn vẹn SHA-256 và hỏi đáp AI trên tài liệu của chính bạn.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href={`${ROUTES.LOGIN}?redirect=${encodeURIComponent(ROUTES.DASHBOARD)}`}
                prefetch={false}
                className="inline-flex items-center gap-2 rounded-xl bg-[#2563EB] px-6 py-3.5 text-[15px] font-semibold text-white shadow-xs hover:bg-[#1D4ED8] transition-all"
              >
                Mở Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href={ROUTES.LOGIN}
                prefetch={false}
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-white px-6 py-3.5 text-[15px] font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-all"
              >
                Đăng nhập
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Clean Single-Line Footer */}
      <footer className="border-t border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-7 text-sm text-[#64748B] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#2563EB]" />
            <span className="font-semibold text-[#0F172A]">DocuGuard</span>
          </div>
          <div className="flex items-center gap-6 font-medium">
            <a href="#playground" className="hover:text-[#0F172A] transition-colors">
              Kiểm chứng
            </a>
            <a href="#story" className="hover:text-[#0F172A] transition-colors">
              Khả năng
            </a>
            <Link href={ROUTES.LOGIN} prefetch={false} className="hover:text-[#0F172A] transition-colors">
              Đăng nhập
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
