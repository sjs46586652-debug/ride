import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/components/AuthProvider';
import { GeoProvider } from '@/components/GeoProvider';
import { FavoritesProvider } from '@/components/FavoritesProvider';
import { NearAlertBanner } from '@/components/NearAlertBanner';
import { TopBar } from '@/components/TopBar';
import { BottomNav } from '@/components/BottomNav';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';
import { AchievementCelebrationHost } from '@/components/AchievementCelebrationHost';
import { NotificationWatcher } from '@/components/NotificationWatcher';

export const metadata: Metadata = {
  title: {
    default: 'Team Yuja · 라이딩 스탬프투어',
    template: '%s · Team Yuja',
  },
  description:
    '유유자적 낭만라이더 Team Yuja의 라이딩 스탬프투어. 스탬프를 모으고 포인트와 랭킹을 쌓으세요.',
  applicationName: 'Team Yuja',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Team Yuja',
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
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
          <GeoProvider>
            <FavoritesProvider>
              <TopBar />
              <main className="mx-auto w-full max-w-2xl px-4 pb-32 pt-4 sm:px-5">{children}</main>
              <BottomNav />
              <NearAlertBanner />
              <AchievementCelebrationHost />
              <ServiceWorkerRegister />
              <NotificationWatcher />
            </FavoritesProvider>
          </GeoProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
