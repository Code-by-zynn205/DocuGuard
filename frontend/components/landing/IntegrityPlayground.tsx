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
      <div
        className={[
          'relative overflow-hidden rounded-2xl border bg-[#FAF9F5] shadow-md transition-colors duration-300',
          isIntact ? 'border-[#D8D4CA]' : 'border-[#C97681]',
        ].join(' ')}
      >
        {/* Top accent bar */}
        <div
          aria-hidden="true"
          className={[
            'h-1 w-full transition-colors duration-300',
            isIntact ? 'bg-[#36537E]' : 'bg-[#A63A48]',
          ].join(' ')}
        />

        {/* Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#DFDCD3] bg-[#EFECE5] px-5 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-[#C97681]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#D1A25A]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#5A9E7E]" />
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-[#D4D0C5] bg-[#FAF9F5] px-2.5 py-1">
              <Terminal className="h-3.5 w-3.5 text-[#36537E]" />
              <span className="font-mono text-xs font-semibold text-[#3F3C36]">
                Kiểm chứng SHA-256 trực tiếp
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#D4D0C5] bg-[#FAF9F5] p-0.5">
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
                    ? 'bg-[#36537E] text-[#FAF9F5]'
                    : 'text-[#57534E] hover:text-[#24231F]',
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
              <p className="font-mono text-sm font-semibold text-[#24231F]">
                {selectedDoc.name}
              </p>
              <p className="mt-0.5 text-[13px] text-[#57534E]">
                Thử sửa bất kỳ ký tự nào bên dưới để xem mã SHA-256 phát hiện tức thì
              </p>
            </div>

            <span
              className={[
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tracking-tight transition-all',
                isIntact
                  ? 'border-[#C2DFD0] bg-[#E6F2EC] text-[#21634A]'
                  : 'border-[#E5C2C7] bg-[#F7E7E9] text-[#9E3542]',
              ].join(' ')}
            >
              {isIntact ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-[#21634A]" />
                  Nguyên vẹn (Khớp 100%)
                </>
              ) : (
                <>
                  <AlertTriangle className="h-4 w-4 text-[#9E3542]" />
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
              'w-full rounded-xl border bg-[#F2F0EB] p-3.5 font-mono text-[13px] leading-relaxed text-[#24231F] focus:bg-[#FAF9F5] focus:outline-none transition-all',
              isIntact
                ? 'border-[#D4D0C5] focus:border-[#36537E]'
                : 'border-[#C97681] focus:border-[#A63A48]',
            ].join(' ')}
          />

          {/* Cryptographic Hash Comparison */}
          <div className="space-y-2.5 rounded-xl border border-[#DFDCD3] bg-[#F2F0EB] p-3.5 font-mono text-xs">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#3F3C36] shrink-0">
                <Fingerprint className="h-4 w-4 text-[#36537E]" />
                Mã gốc SHA-256
              </span>
              <span className="truncate text-[#57534E]">
                {baselineHash || 'Đang tính toán...'}
              </span>
            </div>
            <div className="h-px bg-[#DCD8CE]" />
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#3F3C36] shrink-0">
                <Fingerprint
                  className={
                    isIntact
                      ? 'h-4 w-4 text-[#21634A]'
                      : 'h-4 w-4 text-[#9E3542]'
                  }
                />
                Mã hiện tại
              </span>
              <span
                className={[
                  'truncate font-bold',
                  isIntact ? 'text-[#21634A]' : 'text-[#9E3542]',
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5C2C7] bg-[#F7E7E9] px-4 py-2 text-[13px] font-semibold text-[#9E3542] hover:bg-[#F1D8DC] transition-all cursor-pointer"
            >
              <Zap className="h-4 w-4 text-[#9E3542]" />
              Giả lập sửa đổi 1 giá trị
            </button>

            <button
              type="button"
              onClick={handleRestore}
              disabled={isIntact}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#36537E] px-4 py-2 text-[13px] font-semibold text-[#FAF9F5] hover:bg-[#2A4266] disabled:opacity-40 transition-all cursor-pointer disabled:cursor-not-allowed"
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
                  ? 'border-[#E5C2C7] bg-[#F7E7E9] text-[#8E2F3B]'
                  : 'border-[#C2DFD0] bg-[#E6F2EC] text-[#1D5740]',
              ].join(' ')}
            >
              {recoveryLog.type === 'alert' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#9E3542]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#21634A]" />
              )}
              <span>{recoveryLog.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
