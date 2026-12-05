import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { TopBar } from '@/components/TopBar';
import { BottomNav } from '@/components/BottomNav';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import { AchievementCelebrationHost } from '@/components/AchievementCelebrationHost';

export const metadata: Metadata = {
  title: {
    default: 'RIDE QUEST · 오토바이 스탬프투어',
    template: '%s · RIDE QUEST',
  },
  description:
    '오토바이 동호회 전용 스탬프투어. 라이딩하며 스탬프를 모으고, 포인트와 랭킹을 쌓으세요.',
  applicationName: 'RIDE QUEST',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'RIDE QUEST',
  },
  icons: {
    icon: [
      { url: '/icons/icon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0B0D10',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko" className="dark">
      <body className="min-h-screen bg-charcoal-950 font-sans text-white antialiased">
        <AuthProvider>
          <TopBar />
          <main className="mx-auto w-full max-w-2xl px-4 pb-32 pt-4 sm:px-5">{children}</main>
          <BottomNav />
          <AchievementCelebrationHost />
          <ServiceWorkerRegister />
        </AuthProvider>
      </body>
    </html>
  );
}
