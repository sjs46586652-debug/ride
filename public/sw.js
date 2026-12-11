/* Team Yuja Service Worker — 앱 셸 캐시 + 오프라인 폴백 */
const VERSION = 'team-yuja-v23';
const SHELL = [
  '/',
  '/quests',
  '/ranking',
  '/achievements',
  '/feed',
  '/hall-of-fame',
  '/stamps',
  '/mypage',
  '/auth',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(VERSION)
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(new Request(url, { cache: 'reload' })))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

function isSupabase(url) {
  return url.hostname.endsWith('.supabase.co') || url.pathname.startsWith('/storage/v1');
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (isSupabase(url)) return;

  // 페이지 이동: 네트워크 우선, 실패 시 캐시 → 오프라인 셸
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const shell = await caches.match('/');
          if (shell) return shell;
          return new Response(
            '<!doctype html><meta charset="utf-8"><body style="background:#0B0D10;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0"><div style="text-align:center"><p style="font-size:40px">📡</p><p>오프라인 상태입니다.<br>연결 후 다시 시도해 주세요.</p></div></body>',
            { headers: { 'Content-Type': 'text/html; charset=utf-8' }, status: 503 }
          );
        })
    );
    return;
  }

  // 정적 자산: 캐시 우선 (/quest-icons 는 테마 아이콘 PNG — 내용이 바뀌지 않음)
  if (url.pathname.startsWith('/_next/static') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/quest-icons/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
            return response;
          })
      )
    );
  }
});

// 관리자 검수 알림 등에서 사용할 수 있는 푸시 자리 (추후 확장)
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { body: event.data.text() };
  }
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Team Yuja', {
      body: payload.body || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/icon-32.png',
      data: { url: payload.url || '/' },
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.openWindow(target));
});
