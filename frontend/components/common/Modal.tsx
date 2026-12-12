'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  size?: ModalSize;
  closeOnBackdropClick?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  className?: string;
}

const SIZE_CLASSES: Record<ModalSize, string> = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
  '2xl': 'max-w-6xl',
};

export function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  closeOnBackdropClick = true,
  children,
  footer,
  className = '',
}: ModalProps) {
  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'modal-title' : undefined}
    >
      {/* Soft Backdrop */}
      <div
        className="fixed inset-0 bg-[#1C1E22]/55 backdrop-blur-xs transition-opacity"
        onClick={closeOnBackdropClick ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Warm Matte Modal Panel */}
      <div
        className={[
          'relative z-10 w-full overflow-hidden rounded-2xl border border-[#D8D4CA] dark:border-[#343943] bg-[#FAF9F5] dark:bg-[#23262C] shadow-2xl',
          SIZE_CLASSES[size],
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-[#E5E2D9] dark:border-[#323741] bg-[#F5F3ED] dark:bg-[#1E2127] px-6 py-4">
            <div className="min-w-0">
              {title && (
                <h2
                  id="modal-title"
                  className="truncate text-base font-bold text-[#24231F] dark:text-[#EAE8E3]"
                >
                  {title}
                </h2>
              )}
              {description && (
                <p className="mt-1 text-[13px] text-[#57534E] dark:text-[#A8A49B]">
                  {description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng hộp thoại"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6B665E] transition-colors hover:bg-[#E5E2D9] dark:hover:bg-[#2F343D] hover:text-[#24231F] dark:hover:text-[#EAE8E3] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {!title && !description && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="absolute right-4 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-[#6B665E] transition-colors hover:bg-[#E5E2D9] dark:hover:bg-[#2F343D] hover:text-[#24231F] dark:hover:text-[#EAE8E3] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        )}

        <div className="max-h-[76vh] overflow-y-auto px-6 py-5 text-sm text-[#24231F] dark:text-[#E6E4DF]">
          {children}
        </div>

        {footer && (
          <div className="flex items-center justify-end gap-2.5 border-t border-[#E5E2D9] dark:border-[#323741] bg-[#F5F3ED] dark:bg-[#1E2127] px-6 py-3.5">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
