'use client';

/**
 * 웹 알림 (v1.3.0 · 11번)
 *
 * 휴대폰의 Expo 앱은 expo-notifications 로 **폰 상단 푸시**를 받고,
 * 웹(PWA)은 브라우저 알림 권한을 허용하면 **앱을 켜 둔 동안** 새 알림을
 * 시스템 알림으로 띄웁니다. (VAPID 키 없이 동작하는 안전한 범위)
 *
 * - service worker 의 showNotification 을 우선 사용하고, 없으면 new Notification 으로 대체
 * - 권한이 없거나 거부되면 아무 것도 하지 않습니다(앱 동작에는 영향 없음)
 */

export type WebPushPermission = 'unsupported' | 'default' | 'granted' | 'denied';

export function webPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return typeof window.Notification !== 'undefined' && 'serviceWorker' in navigator;
}

export function webPushPermission(): WebPushPermission {
  if (!webPushSupported()) return 'unsupported';
  const value = window.Notification.permission;
  return value === 'granted' || value === 'denied' ? value : 'default';
}

export async function requestWebPushPermission(): Promise<WebPushPermission> {
  if (!webPushSupported()) return 'unsupported';
  try {
    const result = await window.Notification.requestPermission();
    return result === 'granted' || result === 'denied' ? result : 'default';
  } catch {
    return webPushPermission();
  }
}

/** 브라우저 시스템 알림 표시 (권한이 granted 일 때만 동작) */
export async function showWebNotification(title: string, body?: string | null, link?: string | null): Promise<boolean> {
  if (webPushPermission() !== 'granted') return false;
  if (typeof document !== 'undefined' && document.visibilityState === 'visible' && window.location.pathname === (link ?? '')) {
    // 지금 보고 있는 화면의 알림이면 굳이 띄우지 않습니다.
    return false;
  }

  const options: NotificationOptions = {
    body: body ?? '',
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-32.png',
    tag: `ridequest-${Date.now()}`,
    data: { url: link ?? '/' },
  };

  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    if (registration?.showNotification) {
      await registration.showNotification(title, options);
      return true;
    }
  } catch {
    /* 아래 폴백 */
  }

  try {
    const notification = new window.Notification(title, options);
    notification.onclick = () => {
      window.focus();
      if (link) window.location.href = link;
      notification.close();
    };
    return true;
  } catch {
    return false;
  }
}
