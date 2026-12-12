'use client';

import React, {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  XCircle,
} from 'lucide-react';

export type ToastVariant = 'success' | 'error' | 'warning' | 'info';

export interface ToastOptions {
  title: string;
  description?: string;
  variant?: ToastVariant;
  durationMs?: number;
}

export interface ToastItem extends Required<Pick<ToastOptions, 'title' | 'variant'>> {
  id: string;
  description?: string;
  durationMs: number;
}

export interface ToastContextValue {
  toast: (options: ToastOptions) => string;
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
  dismiss: (id: string) => void;
  clearAll: () => void;
}

export const ToastContext = createContext<ToastContextValue | null>(null);

const VARIANT_STYLES: Record<
  ToastVariant,
  { container: string; iconWrap: string; title: string; icon: React.ReactNode }
> = {
  success: {
    container: 'border-[#C2DFD0] dark:border-[#2E4D40]',
    iconWrap: 'bg-[#E6F2EC] dark:bg-[#1E332A] text-[#21634A] dark:text-[#86CFAF]',
    title: 'text-[#1D5740] dark:text-[#96DABF]',
    icon: <CheckCircle2 className="h-4 w-4" aria-hidden="true" />,
  },
  error: {
    container: 'border-[#E5C2C7] dark:border-[#523238]',
    iconWrap: 'bg-[#F7E7E9] dark:bg-[#362125] text-[#9E3542] dark:text-[#E2939D]',
    title: 'text-[#8E2F3B] dark:text-[#EBA3AC]',
    icon: <XCircle className="h-4 w-4" aria-hidden="true" />,
  },
  warning: {
    container: 'border-[#E6D4B2] dark:border-[#4F402A]',
    iconWrap: 'bg-[#F7EFE0] dark:bg-[#332A1D] text-[#8F5312] dark:text-[#E2B474]',
    title: 'text-[#7D470E] dark:text-[#EBC288]',
    icon: <AlertTriangle className="h-4 w-4" aria-hidden="true" />,
  },
  info: {
    container: 'border-[#C6D6E8] dark:border-[#33445C]',
    iconWrap: 'bg-[#E6EEF6] dark:bg-[#222D3D] text-[#2E4A73] dark:text-[#96B8E5]',
    title: 'text-[#2A4266] dark:text-[#A8C6EE]',
    icon: <Info className="h-4 w-4" aria-hidden="true" />,
  },
};

const DEFAULT_DURATION_MS = 4500;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(
    new Map(),
  );

  const dismiss = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const clearAll = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const toast = useCallback(
    ({
      title,
      description,
      variant = 'info',
      durationMs = DEFAULT_DURATION_MS,
    }: ToastOptions): string => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      setToasts((prev) => [
        ...prev.slice(-4),
        { id, title, description, variant, durationMs },
      ]);

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismiss(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      success: (title, description) =>
        toast({ title, description, variant: 'success' }),
      error: (title, description) =>
        toast({ title, description, variant: 'error' }),
      warning: (title, description) =>
        toast({ title, description, variant: 'warning' }),
      info: (title, description) =>
        toast({ title, description, variant: 'info' }),
      dismiss,
      clearAll,
    }),
    [toast, dismiss, clearAll],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}

      {/* Toast Viewport — đặt ở góc trên-phải để KHÔNG bao giờ che nút Hủy/Lưu trong hộp thoại */}
      <div
        aria-live="polite"
        aria-label="Thông báo hệ thống"
        className="pointer-events-none fixed top-20 right-5 z-[70] flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      >
        {toasts.map((item) => {
          const style = VARIANT_STYLES[item.variant];
          return (
            <div
              key={item.id}
              role="status"
              className={[
                'pointer-events-auto flex items-start gap-3 rounded-xl border bg-[#FAF9F5]/98 dark:bg-[#23262C]/98 p-3.5 shadow-lg backdrop-blur-md transition-all',
                style.container,
              ].join(' ')}
            >
              <div
                className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${style.iconWrap}`}
              >
                {style.icon}
              </div>

              <div className="min-w-0 flex-1">
                <p className={`text-[13px] font-semibold ${style.title}`}>
                  {item.title}
                </p>
                {item.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-[#57534E] dark:text-[#B5B1A7]">
                    {item.description}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label="Đóng thông báo"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#78716C] hover:bg-[#EAE7E0] dark:hover:bg-[#2F343D] hover:text-[#24231F] dark:hover:text-[#EAE8E3] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}
