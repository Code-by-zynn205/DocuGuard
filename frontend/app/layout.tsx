import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import { AppShell } from '@/components/layout/AppShell';
import './globals.css';

const inter = Inter({
  variable: '--font-inter',
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  variable: '--font-jetbrains-mono',
  subsets: ['latin', 'vietnamese'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'DocuGuard — Quản trị & Bảo vệ Toàn vẹn Tài liệu Thông minh',
  description:
    'Nền tảng quản trị, tự động phân loại thư mục thông minh, giám sát toàn vẹn SHA-256 và khôi phục an toàn tài liệu doanh nghiệp.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="vi"
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[#F2F0EB] dark:bg-[#1C1E22] font-sans text-[15px] leading-relaxed text-[#24231F] dark:text-[#E6E4DF]">
        <Suspense fallback={<div className="min-h-screen bg-[#F2F0EB]" />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
