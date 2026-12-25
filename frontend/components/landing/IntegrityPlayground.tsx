'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fingerprint,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Zap,
} from 'lucide-react';

interface SampleDoc {
  id: string;
  name: string;
  department: string;
  content: string;
  tamperedContent: string;
}

const SAMPLE_DOCS: SampleDoc[] = [
  {
    id: 'nda',
    name: 'HopDong_NDA_Enterprise_2026.pdf',
    department: 'Pháp chế',
    content:
      'DOCUGUARD SEALED RECORD\nMã: NDA-2026-0041\nGiá trị cam kết bảo mật: 2.500.000.000 VNĐ\nHiệu lực: 01/01/2026 - 31/12/2027\nTrạng thái: Đã ký số bởi Ban Giám Đốc.',
    tamperedContent:
      'DOCUGUARD SEALED RECORD\nMã: NDA-2026-0041\nGiá trị cam kết bảo mật: 250.000.000 VNĐ\nHiệu lực: 01/01/2026 - 31/12/2027\nTrạng thái: Đã ký số bởi Ban Giám Đốc.',
  },
  {
    id: 'invoice',
    name: 'HoaDon_VAT_CloudInfra_Q4.pdf',
    department: 'Tài chính',
    content:
      'HÓA ĐƠN GIÁ TRỊ GIA TĂNG #INV-88421\nNhà cung cấp: VietCloud Infrastructure JSC\nTổng thanh toán: 148.500.000 VNĐ\nTài khoản thụ hưởng: 1903-8821-0094 (Techcombank).',
    tamperedContent:
      'HÓA ĐƠN GIÁ TRỊ GIA TĂNG #INV-88421\nNhà cung cấp: VietCloud Infrastructure JSC\nTổng thanh toán: 148.500.000 VNĐ\nTài khoản thụ hưởng: 1903-9914-7720 (Techcombank).',
  },
];

async function sha256Hex(input: string): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
  }
  const encoded = new TextEncoder().encode(input);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function IntegrityPlayground() {
  const [selectedId, setSelectedId] = useState<string>(SAMPLE_DOCS[0].id);
  const selectedDoc =
    SAMPLE_DOCS.find((doc) => doc.id === selectedId) ?? SAMPLE_DOCS[0];

  const [currentText, setCurrentText] = useState<string>(selectedDoc.content);
  const [baselineHash, setBaselineHash] = useState<string>('');
  const [liveHash, setLiveHash] = useState<string>('');
  const [recoveryLog, setRecoveryLog] = useState<{
    type: 'alert' | 'success';
    message: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void sha256Hex(selectedDoc.content).then((hash) => {
      if (active) setBaselineHash(hash);
    });
    return () => {
      active = false;
    };
  }, [selectedDoc.content]);

  useEffect(() => {
    let active = true;
    void sha256Hex(currentText).then((hash) => {
      if (active) setLiveHash(hash);
    });
    return () => {
      active = false;
    };
  }, [currentText]);

  const isIntact = baselineHash !== '' && baselineHash === liveHash;

  const handleTamper = () => {
    setCurrentText(selectedDoc.tamperedContent);
    setRecoveryLog({
      type: 'alert',
      message:
        'Hệ thống phát hiện sai lệch chữ ký số SHA-256 → Tự động tạo cảnh báo khẩn cấp và gửi email xác nhận khôi phục.',
    });
  };

  const handleRestore = () => {
    setCurrentText(selectedDoc.content);
    setRecoveryLog({
      type: 'success',
      message:
        'Khôi phục 1-Click hoàn tất → Bản sao lưu gốc sạch 100% đã được phục hồi và xác minh toàn vẹn.',
    });
  };

  return (
    <div className="relative">
      {/* Soft atmospheric Apple/Stripe halo */}
      <div
        aria-hidden="true"
        className={[
          'pointer-events-none absolute -inset-3 rounded-3xl blur-2xl transition-colors duration-500',
          isIntact
            ? 'bg-gradient-to-tr from-[#3B82F6]/12 via-[#38BDF8]/10 to-[#10B981]/10'
            : 'bg-gradient-to-tr from-[#F43F5E]/15 via-[#FB7185]/10 to-[#F59E0B]/10',
        ].join(' ')}
      />

      <div
        className={[
          'relative overflow-hidden rounded-2xl border bg-white text-[#0F172A] shadow-[0_22px_50px_-16px_rgba(37,99,235,0.16),0_2px_8px_-2px_rgba(15,23,42,0.06)] transition-colors duration-300',
          isIntact ? 'border-[#D4E3F6]' : 'border-[#FECDD3]',
        ].join(' ')}
      >
        {/* Sleek top accent line */}
        <div
          aria-hidden="true"
          className={[
            'h-[3px] w-full bg-gradient-to-r transition-colors duration-300',
            isIntact
              ? 'from-[#2563EB] via-[#38BDF8] to-[#10B981]'
              : 'from-[#E11D48] via-[#FB7185] to-[#F59E0B]',
          ].join(' ')}
        />

        {/* Ice-Blue Frosted Window Header */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[#DCE8F7] bg-gradient-to-r from-[#EEF5FD] via-[#F5F9FF] to-[#EEF5FD] px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#FDA4AF]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#FCD34D]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#6EE7B7]" />
            </div>
            <div className="flex items-center gap-1.5 rounded-lg border border-[#D4E3F6] bg-white/95 px-2.5 py-1 shadow-2xs">
              <Terminal className="h-3.5 w-3.5 text-[#2563EB]" />
              <span className="font-mono text-xs font-semibold text-[#1E3A5F]">
                Kiểm chứng SHA-256 trực tiếp
              </span>
            </div>
          </div>

          {/* Apple-style Segmented Control */}
          <div className="flex items-center gap-0.5 rounded-lg border border-[#D4E3F6] bg-[#E5EFFB] p-0.5">
            {SAMPLE_DOCS.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => {
                  if (doc.id === selectedId) return;
                  setSelectedId(doc.id);
                  setCurrentText(doc.content);
                  setRecoveryLog(null);
                }}
                className={[
                  'rounded-md px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  doc.id === selectedId
                    ? 'bg-white text-[#1D4ED8] shadow-xs'
                    : 'text-[#4B6485] hover:text-[#1E3A5F]',
                ].join(' ')}
              >
                {doc.department}
              </button>
            ))}
          </div>
        </div>

        {/* Clean Airy Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* File Name & Status Pill aligned cleanly on one row */}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[13.5px] font-semibold text-[#0F172A] truncate">
                {selectedDoc.name}
              </p>

              <span
                className={[
                  'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight transition-all',
                  isIntact
                    ? 'border-[#A7F3D0] bg-[#ECFDF5] text-[#047857]'
                    : 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C]',
                ].join(' ')}
              >
                {isIntact ? (
                  <>
                    <ShieldCheck className="h-3.5 w-3.5 text-[#059669]" />
                    Nguyên vẹn · 100%
                  </>
                ) : (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5 text-[#E11D48]" />
                    Phát hiện giả mạo!
                  </>
                )}
              </span>
            </div>
            <p className="text-[12.5px] text-[#64748B]">
              Thử sửa bất kỳ ký tự nào bên dưới để xem chữ ký SHA-256 phát hiện sai lệch tức thì
            </p>
          </div>

          {/* Spacious 5-line editor well — zero clipped text */}
          <textarea
            value={currentText}
            onChange={(e) => {
              setCurrentText(e.target.value);
              setRecoveryLog(null);
            }}
            rows={5}
            aria-label="Nội dung tài liệu kiểm thử SHA-256"
            className={[
              'w-full resize-none rounded-xl border p-3.5 font-mono text-[12.5px] leading-[1.65] text-[#0F172A] focus:bg-white focus:outline-none focus:ring-3 transition-all',
              isIntact
                ? 'border-[#D4E3F6] bg-[#F7FAFE] focus:border-[#2563EB] focus:ring-[#2563EB]/12'
                : 'border-[#FDA4AF] bg-[#FFF8F9] focus:border-[#E11D48] focus:ring-[#E11D48]/12',
            ].join(' ')}
          />

          {/* Cryptographic Hash Comparison */}
          <div className="space-y-2 rounded-xl border border-[#DCE8F7] bg-[#F7FAFE] px-3.5 py-3 font-mono text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155] shrink-0">
                <Fingerprint className="h-3.5 w-3.5 text-[#2563EB]" />
                Mã gốc SHA-256
              </span>
              <span className="truncate text-[#64748B]">
                {baselineHash || 'Đang tính toán...'}
              </span>
            </div>
            <div className="h-px bg-[#E2ECF8]" />
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155] shrink-0">
                <Fingerprint
                  className={
                    isIntact
                      ? 'h-3.5 w-3.5 text-[#059669]'
                      : 'h-3.5 w-3.5 text-[#E11D48]'
                  }
                />
                Mã hiện tại
              </span>
              <span
                className={[
                  'truncate font-semibold',
                  isIntact ? 'text-[#047857]' : 'text-[#BE123C]',
                ].join(' ')}
              >
                {liveHash || 'Đang tính toán...'}
              </span>
            </div>
          </div>

          {/* Crisp Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={handleTamper}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#FECDD3] bg-[#FFF1F2] px-4 py-2 text-[13px] font-semibold text-[#BE123C] shadow-2xs hover:bg-[#FFE4E6] hover:border-[#FDA4AF] transition-all cursor-pointer"
            >
              <Zap className="h-4 w-4 text-[#E11D48]" />
              Giả lập sửa đổi 1 giá trị
            </button>

            <button
              type="button"
              onClick={handleRestore}
              disabled={isIntact}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-[13px] font-semibold text-white shadow-xs hover:bg-[#1D4ED8] disabled:bg-[#E8F0FA] disabled:text-[#8BA3C2] disabled:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-4 w-4" />
              Khôi phục 1-Click
            </button>
          </div>

          {recoveryLog && (
            <div
              className={[
                'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed',
                recoveryLog.type === 'alert'
                  ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]'
                  : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
              ].join(' ')}
            >
              {recoveryLog.type === 'alert' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
              )}
              <span>{recoveryLog.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
