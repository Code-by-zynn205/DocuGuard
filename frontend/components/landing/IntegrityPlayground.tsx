'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Fingerprint,
  Lock,
  RotateCcw,
  ShieldCheck,
  Terminal,
  Upload,
} from 'lucide-react';

type VerifierMode = 'text' | 'file';

interface SealedBaseline {
  mode: VerifierMode;
  hash: string;
  label: string;
  textSnapshot?: string;
}

async function sha256Buffer(buffer: ArrayBuffer): Promise<string> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return '';
  }
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function sha256Text(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  return sha256Buffer(encoded.buffer);
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function IntegrityPlayground() {
  const [mode, setMode] = useState<VerifierMode>('file');
  const [inputText, setInputText] = useState<string>('');
  const [selectedFileMeta, setSelectedFileMeta] = useState<{
    name: string;
    size: number;
  } | null>(null);
  const [liveHash, setLiveHash] = useState<string>('');
  const [hashingFile, setHashingFile] = useState<boolean>(false);
  const [sealed, setSealed] = useState<SealedBaseline | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (mode !== 'text' || !inputText) return;
    let active = true;
    void sha256Text(inputText).then((hash) => {
      if (active) setLiveHash(hash);
    });
    return () => {
      active = false;
    };
  }, [inputText, mode]);

  const effectiveLiveHash = mode === 'text' && !inputText ? '' : liveHash;

  const handleSelectFile = async (file: File | undefined) => {
    if (!file) return;
    setHashingFile(true);
    setSelectedFileMeta({ name: file.name, size: file.size });
    try {
      const buffer = await file.arrayBuffer();
      const digest = await sha256Buffer(buffer);
      setLiveHash(digest);
    } finally {
      setHashingFile(false);
    }
  };

  const handleSealBaseline = () => {
    if (!effectiveLiveHash) return;
    setSealed({
      mode,
      hash: effectiveLiveHash,
      label:
        mode === 'file'
          ? (selectedFileMeta?.name ?? 'Tệp đã chọn')
          : 'Văn bản hiện tại',
      textSnapshot: mode === 'text' ? inputText : undefined,
    });
  };

  const handleRestoreOrReset = () => {
    if (sealed?.mode === 'text' && sealed.textSnapshot !== undefined) {
      setInputText(sealed.textSnapshot);
      return;
    }
    setSealed(null);
    setSelectedFileMeta(null);
    setInputText('');
    setLiveHash('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const hasBaseline = Boolean(sealed && sealed.mode === mode);
  const isIntact = Boolean(
    hasBaseline && effectiveLiveHash && sealed?.hash === effectiveLiveHash,
  );
  const isTampered = Boolean(
    hasBaseline && effectiveLiveHash && sealed?.hash !== effectiveLiveHash,
  );

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className={[
          'pointer-events-none absolute -inset-3 rounded-3xl blur-2xl transition-colors duration-500',
          isTampered
            ? 'bg-gradient-to-tr from-[#F43F5E]/15 via-[#FB7185]/10 to-[#F59E0B]/10'
            : 'bg-gradient-to-tr from-[#3B82F6]/12 via-[#38BDF8]/10 to-[#10B981]/10',
        ].join(' ')}
      />

      <div
        className={[
          'relative overflow-hidden rounded-2xl border bg-white text-[#0F172A] shadow-[0_22px_50px_-16px_rgba(37,99,235,0.16),0_2px_8px_-2px_rgba(15,23,42,0.06)] transition-colors duration-300',
          isTampered ? 'border-[#FECDD3]' : 'border-[#D4E3F6]',
        ].join(' ')}
      >
        <div
          aria-hidden="true"
          className={[
            'h-[3px] w-full bg-gradient-to-r transition-colors duration-300',
            isTampered
              ? 'from-[#E11D48] via-[#FB7185] to-[#F59E0B]'
              : 'from-[#2563EB] via-[#38BDF8] to-[#10B981]',
          ].join(' ')}
        />

        {/* Window Header */}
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
                Công cụ kiểm chứng SHA-256 thực tế
              </span>
            </div>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-[#D4E3F6] bg-[#E5EFFB] p-0.5">
            {(
              [
                { id: 'file', label: 'Tệp máy tính' },
                { id: 'text', label: 'Văn bản' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id === mode) return;
                  setMode(tab.id);
                  setSealed(null);
                  setLiveHash('');
                  setSelectedFileMeta(null);
                  setInputText('');
                }}
                className={[
                  'rounded-md px-3 py-1 text-xs font-semibold transition-all cursor-pointer',
                  tab.id === mode
                    ? 'bg-white text-[#1D4ED8] shadow-xs'
                    : 'text-[#4B6485] hover:text-[#1E3A5F]',
                ].join(' ')}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13.5px] font-semibold text-[#0F172A]">
                {mode === 'file'
                  ? 'Kiểm tra dấu vân tay SHA-256 của tệp thật'
                  : 'Tính & đối chiếu SHA-256 cho văn bản của bạn'}
              </p>

              {hasBaseline ? (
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
                      Khớp mã niêm phong
                    </>
                  ) : (
                    <>
                      <AlertTriangle className="h-3.5 w-3.5 text-[#E11D48]" />
                      Sai lệch SHA-256!
                    </>
                  )}
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#D4E3F6] bg-[#EFF6FF] px-2.5 py-0.5 text-xs font-semibold text-[#1D4ED8]">
                  Xử lý cục bộ trên trình duyệt
                </span>
              )}
            </div>
            <p className="text-[12.5px] text-[#64748B]">
              {mode === 'file'
                ? 'Chọn một tệp từ máy để tính mã SHA-256 thật bằng Web Crypto API — dữ liệu không rời khỏi máy của bạn.'
                : 'Nhập nội dung bất kỳ, bấm Niêm phong SHA-256 rồi thử chỉnh sửa để kiểm chứng sự thay đổi mã băm.'}
            </p>
          </div>

          {mode === 'file' ? (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleSelectFile(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className="flex min-h-[124px] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#B7D0F0] bg-[#F7FAFE] px-4 py-5 text-center transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF]/60"
            >
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                aria-label="Chọn tệp để tính mã SHA-256"
                onChange={(e) => void handleSelectFile(e.target.files?.[0])}
              />
              {selectedFileMeta ? (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#DBEAFE] text-[#1D4ED8]">
                    <FileText className="h-5 w-5" />
                  </div>
                  <p className="max-w-xs truncate font-mono text-[13px] font-semibold text-[#0F172A]">
                    {selectedFileMeta.name}
                  </p>
                  <p className="text-xs text-[#64748B]">
                    {formatFileSize(selectedFileMeta.size)} · Nhấn để chọn tệp khác đối chiếu
                  </p>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E0EDFD] text-[#2563EB]">
                    <Upload className="h-5 w-5" />
                  </div>
                  <p className="text-[13px] font-semibold text-[#1E3A5F]">
                    Kéo thả hoặc nhấn để chọn tệp từ máy tính
                  </p>
                  <p className="text-xs text-[#64748B]">
                    Hỗ trợ mọi định dạng (PDF, DOCX, XLSX, TXT, ảnh...)
                  </p>
                </div>
              )}
            </div>
          ) : (
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              rows={5}
              placeholder="Nhập hoặc dán nội dung văn bản của bạn tại đây để tính dấu vân tay SHA-256 thực tế..."
              aria-label="Nội dung văn bản kiểm chứng SHA-256"
              className={[
                'w-full resize-none rounded-xl border p-3.5 font-mono text-[12.5px] leading-[1.65] text-[#0F172A] placeholder:text-[#94A3B8] focus:bg-white focus:outline-none focus:ring-3 transition-all',
                isTampered
                  ? 'border-[#FDA4AF] bg-[#FFF8F9] focus:border-[#E11D48] focus:ring-[#E11D48]/12'
                  : 'border-[#D4E3F6] bg-[#F7FAFE] focus:border-[#2563EB] focus:ring-[#2563EB]/12',
              ].join(' ')}
            />
          )}

          {/* Cryptographic Hash Output */}
          <div className="space-y-2 rounded-xl border border-[#DCE8F7] bg-[#F7FAFE] px-3.5 py-3 font-mono text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155] shrink-0">
                <Fingerprint className="h-3.5 w-3.5 text-[#2563EB]" />
                Mã niêm phong
              </span>
              <span className="truncate text-[#64748B]">
                {hasBaseline && sealed ? sealed.hash : 'Chưa niêm phong'}
              </span>
            </div>
            <div className="h-px bg-[#E2ECF8]" />
            <div className="flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#334155] shrink-0">
                <Fingerprint
                  className={
                    isTampered
                      ? 'h-3.5 w-3.5 text-[#E11D48]'
                      : isIntact
                        ? 'h-3.5 w-3.5 text-[#059669]'
                        : 'h-3.5 w-3.5 text-[#2563EB]'
                  }
                />
                SHA-256 hiện tại
              </span>
              <span
                className={[
                  'truncate font-semibold',
                  isTampered
                    ? 'text-[#BE123C]'
                    : isIntact
                      ? 'text-[#047857]'
                      : 'text-[#1E3A5F]',
                ].join(' ')}
              >
                {hashingFile
                  ? 'Đang tính SHA-256...'
                  : effectiveLiveHash || 'Chưa có dữ liệu đầu vào'}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={handleSealBaseline}
              disabled={!effectiveLiveHash || hashingFile}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#2563EB] px-4 py-2 text-[13px] font-semibold text-white shadow-xs hover:bg-[#1D4ED8] disabled:bg-[#E8F0FA] disabled:text-[#8BA3C2] disabled:shadow-none transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <Lock className="h-4 w-4" />
              {hasBaseline ? 'Cập nhật mã niêm phong' : 'Niêm phong SHA-256'}
            </button>

            <button
              type="button"
              onClick={handleRestoreOrReset}
              disabled={!effectiveLiveHash && !hasBaseline}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-4 py-2 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:opacity-45 transition-all cursor-pointer disabled:cursor-not-allowed"
            >
              <RotateCcw className="h-4 w-4" />
              {sealed?.mode === 'text' && isTampered
                ? 'Khôi phục văn bản niêm phong'
                : 'Làm mới'}
            </button>
          </div>

          {hasBaseline && (
            <div
              className={[
                'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed',
                isTampered
                  ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]'
                  : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]',
              ].join(' ')}
            >
              {isTampered ? (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#E11D48]" />
              ) : (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669]" />
              )}
              <span>
                {isTampered
                  ? 'Mã băm SHA-256 hiện tại khác với bản đã niêm phong — nội dung đã bị thay đổi.'
                  : `Đã đối chiếu khớp 100% với mã SHA-256 niêm phong của "${sealed?.label}".`}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
