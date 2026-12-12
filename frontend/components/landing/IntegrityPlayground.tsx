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
        'n8n Webhook /incident-resolution đã kích hoạt → Tạo Incident CRITICAL & gửi Gmail phê duyệt Safe Recovery.',
    });
  };

  const handleRestore = () => {
    setCurrentText(selectedDoc.content);
    setRecoveryLog({
      type: 'success',
      message:
        'Safe Recovery 1-Click hoàn tất → Bản sao lưu SHA-256 đã được khôi phục và xác minh toàn vẹn 100%.',
    });
  };

  return (
    <div className="relative">
      {/* Ambient dynamic glow behind terminal */}
      <div
        aria-hidden="true"
        className={[
          'pointer-events-none absolute -inset-1 rounded-3xl blur-2xl transition-all duration-500',
          isIntact
            ? 'bg-gradient-to-tr from-cyan-500/25 via-indigo-500/20 to-emerald-500/25'
            : 'bg-gradient-to-tr from-rose-600/35 via-orange-500/25 to-rose-500/30',
        ].join(' ')}
      />

      <div
        className={[
          'relative overflow-hidden rounded-2xl border bg-[#0b101d]/95 backdrop-blur-xl shadow-2xl shadow-black/70 transition-colors duration-300',
          isIntact ? 'border-white/12' : 'border-rose-500/45',
        ].join(' ')}
      >
        {/* Top inner highlight */}
        <div
          aria-hidden="true"
          className={[
            'h-[2px] w-full bg-gradient-to-r transition-colors duration-300',
            isIntact
              ? 'from-cyan-400 via-indigo-500 to-emerald-400'
              : 'from-rose-500 via-orange-500 to-rose-500',
          ].join(' ')}
        />

        {/* Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-white/[0.03] px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
            </div>
            <div className="flex items-center gap-1.5 rounded-md border border-white/8 bg-black/30 px-2 py-0.5">
              <Terminal className="h-3 w-3 text-cyan-400" />
              <span className="font-mono text-[11px] font-medium text-slate-300">
                sha256-integrity-sandbox
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/8 bg-black/30 p-0.5">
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
                  'rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer',
                  doc.id === selectedId
                    ? 'bg-gradient-to-r from-cyan-500 to-indigo-600 text-white shadow-sm'
                    : 'text-slate-400 hover:text-white',
                ].join(' ')}
              >
                {doc.department}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs font-semibold text-white">
                {selectedDoc.name}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Sửa bất kỳ ký tự nào bên dưới để kiểm chứng hàm băm SHA-256 tức thì
              </p>
            </div>

            <span
              className={[
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-tight transition-all',
                isIntact
                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300 shadow-sm shadow-emerald-500/15'
                  : 'border-rose-400/40 bg-rose-500/20 text-rose-200 shadow-sm shadow-rose-500/25 animate-pulse',
              ].join(' ')}
            >
              {isIntact ? (
                <>
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                  Nguyên vẹn (SHA-256 khớp)
                </>
              ) : (
                <>
                  <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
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
              'w-full rounded-xl border bg-[#060913] p-3.5 font-mono text-xs leading-relaxed text-slate-200 focus:outline-none focus:ring-2 transition-all',
              isIntact
                ? 'border-white/10 focus:border-cyan-400/60 focus:ring-cyan-500/20'
                : 'border-rose-500/45 focus:border-rose-400 focus:ring-rose-500/25',
            ].join(' ')}
          />

          {/* Cryptographic Hash Comparison */}
          <div className="space-y-2.5 rounded-xl border border-white/8 bg-black/40 p-3.5 font-mono text-[11px]">
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-400 shrink-0">
                <Fingerprint className="h-3.5 w-3.5 text-cyan-400" />
                Baseline Vault SHA-256
              </span>
              <span className="truncate text-slate-300">
                {baselineHash || 'Đang tính toán...'}
              </span>
            </div>
            <div className="h-px bg-white/8" />
            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
              <span className="inline-flex items-center gap-1.5 text-slate-400 shrink-0">
                <Fingerprint
                  className={
                    isIntact
                      ? 'h-3.5 w-3.5 text-emerald-400'
                      : 'h-3.5 w-3.5 text-rose-400'
                  }
                />
                Current File SHA-256
              </span>
              <span
                className={[
                  'truncate font-semibold',
                  isIntact ? 'text-emerald-400' : 'text-rose-400',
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-500/15 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 hover:border-rose-400/50 transition-all cursor-pointer"
            >
              <Zap className="h-3.5 w-3.5 text-rose-400" />
              Giả lập sửa đổi 1 giá trị
            </button>

            <button
              type="button"
              onClick={handleRestore}
              disabled={isIntact}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-cyan-500 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-md shadow-cyan-500/20 hover:from-cyan-400 hover:to-indigo-500 disabled:opacity-35 disabled:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Safe Recovery 1-Click
            </button>
          </div>

          {recoveryLog && (
            <div
              className={[
                'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed',
                recoveryLog.type === 'alert'
                  ? 'border-rose-500/30 bg-rose-500/10 text-rose-200'
                  : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200',
              ].join(' ')}
            >
              {recoveryLog.type === 'alert' ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              )}
              <span>{recoveryLog.message}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
