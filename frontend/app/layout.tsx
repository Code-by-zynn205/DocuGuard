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

const THEME_INIT_SCRIPT = `(function(){try{if(window.localStorage.getItem('docuguard_theme_v2')==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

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
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full bg-canvas font-sans text-[15px] leading-relaxed text-ink">
        <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
          <AppShell>{children}</AppShell>
        </Suspense>
      </body>
    </html>
  );
}
