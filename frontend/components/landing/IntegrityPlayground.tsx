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
      {/* Subtle ambient glow behind dark terminal card */}
      <div
        aria-hidden="true"
        className={[
          'pointer-events-none absolute -inset-2 rounded-3xl blur-2xl transition-colors duration-500',
          isIntact ? 'bg-[#36537E]/18' : 'bg-[#A63A48]/22',
        ].join(' ')}
      />

      <div
        className={[
          'relative overflow-hidden rounded-2xl border bg-[#18212F] text-[#E8EEF5] shadow-[0_24px_48px_-16px_rgba(24,33,47,0.42)] transition-colors duration-300',
          isIntact ? 'border-[#2B3950]' : 'border-[#B84A58]',
        ].join(' ')}
      >
        {/* Top accent bar */}
        <div
          aria-hidden="true"
          className={[
            'h-1 w-full bg-gradient-to-r transition-colors duration-300',
            isIntact
              ? 'from-[#4F7CC2] via-[#3AA685] to-[#4F7CC2]'
              : 'from-[#D95367] via-[#E8915C] to-[#D95367]',
          ].join(' ')}
        />

        {/* Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#253247] bg-[#121925] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#E06C75]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#E5C07B]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#56B68B]" />
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-[#2F3F57] bg-[#1B2536] px-2.5 py-1">
              <Terminal className="h-3.5 w-3.5 text-[#7BA8E8]" />
              <span className="font-mono text-xs font-semibold text-[#E2E8F0]">
                Kiểm chứng SHA-256 trực tiếp
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#2C3B53] bg-[#1A2434] p-0.5">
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
                    ? 'bg-[#4B74B3] text-[#F8FAFC] shadow-xs'
                    : 'text-[#9BA9BE] hover:text-[#F1F5F9]',
                ].join(' ')}
              >
                {doc.department}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-sm font-semibold text-[#F3F6FA]">
                {selectedDoc.name}
              </p>
              <p className="mt-0.5 text-[13px] text-[#9BA9BE]">
                Thử sửa bất kỳ ký tự nào bên dưới để xem mã SHA-256 phát hiện tức thì
              </p>
            </div>

            <span
              className={[
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-tight transition-all',
                isIntact
                  ? 'border-[#2A6F5A] bg-[#14362C] text-[#6EE7B7]'
                  : 'border-[#8E3544] bg-[#3B1820] text-[#FDA4AF]',
              ].join(' ')}
            >
              {isIntact ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-[#5EEAD4]" />
                  Nguyên vẹn (Khớp 100%)
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-[#FDA4AF]" />
                  Phát hiện giả mạo!
                </>
              )}
            </span>
          </div>

          <textarea
            value={currentText}
            onChange={(e) => {
              setCurrentText(e.target.value);
              setRecoveryLog(null);
            }}
            rows={4}
            aria-label="Nội dung tài liệu kiểm thử SHA-256"
            className={[
              'w-full rounded-xl border bg-[#0F1520] p-3.5 font-mono text-[13px] leading-relaxed text-[#E8EEF5] placeholder:text-[#64748B] focus:bg-[#0C121C] focus:outline-none focus:ring-2 transition-all',
              isIntact
                ? 'border-[#2A3950] focus:border-[#5D8AD1] focus:ring-[#5D8AD1]/25'
                : 'border-[#B84A58] focus:border-[#E06C75] focus:ring-[#E06C75]/25',
            ].join(' ')}
          />

          {/* Cryptographic Hash Comparison */}
          <div className="space-y-2.5 rounded-xl border border-[#253247] bg-[#121925] p-3.5 font-mono text-xs">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#CBD5E1] shrink-0">
                <Fingerprint className="h-4 w-4 text-[#7BA8E8]" />
                Mã gốc SHA-256
              </span>
              <span className="truncate text-[#94A3B8]">
                {baselineHash || 'Đang tính toán...'}
              </span>
            </div>
            <div className="h-px bg-[#253247]" />
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#CBD5E1] shrink-0">
                <Fingerprint
                  className={
                    isIntact
                      ? 'h-4 w-4 text-[#5EEAD4]'
                      : 'h-4 w-4 text-[#FDA4AF]'
                  }
                />
                Mã hiện tại
              </span>
              <span
                className={[
                  'truncate font-bold',
                  isIntact ? 'text-[#6EE7B7]' : 'text-[#FDA4AF]',
                ].join(' ')}
              >
                {liveHash || 'Đang tính toán...'}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleTamper}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#7D323E] bg-[#33181F] px-4 py-2 text-[13px] font-semibold text-[#FCA5A5] hover:bg-[#461F29] hover:border-[#9E3F4E] transition-all cursor-pointer"
            >
              <Zap className="h-4 w-4 text-[#FB7185]" />
              Giả lập sửa đổi 1 giá trị
            </button>

            <button
              type="button"
              onClick={handleRestore}
              disabled={isIntact}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#4B74B3] px-4 py-2 text-[13px] font-semibold text-[#F8FAFC] hover:bg-[#5B85C6] disabled:bg-[#243146] disabled:text-[#7D8EA8] transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-4 w-4" />
              Khôi phục 1-Click
            </button>
          </div>

          {recoveryLog && (
            <div
              className={[
                'flex items-start gap-2.5 rounded-xl border px-4 py-3 text-[13px] leading-relaxed',
                recoveryLog.type === 'alert'
                  ? 'border-[#8E3544] bg-[#36171F] text-[#FECDD3]'
                  : 'border-[#2A6F5A] bg-[#133229] text-[#A7F3D0]',
              ].join(' ')}
            >
              {recoveryLog.type === 'alert' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FDA4AF]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#6EE7B7]" />
              )}
              <span>{recoveryLog.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
