import type { Metadata, Viewport } from 'next';

import './globals.css';

export const metadata: Metadata = {
  title: 'Bagoye Chat',
  description: 'Next.js와 FastAPI WebSocket으로 만든 실시간 채팅',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // Android Chrome: 키보드가 올라오면 레이아웃 뷰포트 자체를 줄인다.
  interactiveWidget: 'resizes-content',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body className="bg-gray-50 text-gray-900 antialiased">{children}</body>
    </html>
  );
}
