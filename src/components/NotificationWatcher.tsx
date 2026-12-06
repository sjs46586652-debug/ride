'use client';

import { useEffect, useRef } from 'react';
import { useAuth } from './AuthProvider';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { showWebNotification, webPushPermission } from '@/lib/webPush';

/**
 * 새 알림을 60초마다 확인해 브라우저 시스템 알림으로 띄웁니다 (v1.3.0 · 11번).
 * - 알림 권한을 허용한 회원에게만 동작하고, 이미 읽은 알림은 건너뜁니다.
 * - 처음 켠 순간의 과거 알림은 띄우지 않고, "마지막으로 본 알림" 이후 것만 띄웁니다.
 */
export function NotificationWatcher() {
  const { session } = useAuth();
  const lastSeenRef = useRef<string | null>(null);
  const seenRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user) return;

    const storageKey = `rq_last_notified_${session.user.id}`;
    if (lastSeenRef.current === null) {
      try {
        lastSeenRef.current = window.localStorage.getItem(storageKey) ?? '';
      } catch {
        lastSeenRef.current = '';
      }
    }

    let alive = true;
    let timer: number | null = null;

    const poll = async () => {
      if (!alive) return;
      if (webPushPermission() !== 'granted') return;
      try {
        const { data } = await getSupabase()
          .from('notifications')
          .select('id, title, body, link, created_at')
          .eq('user_id', session.user.id)
          .is('read_at', null)
          .order('created_at', { ascending: false })
          .limit(5);

        const rows = ((data ?? []) as Array<{ id: string; title: string; body: string | null; link: string | null; created_at: string }>).reverse();
        for (const row of rows) {
          if (seenRef.current.has(row.id)) continue;
          seenRef.current.add(row.id);
          // 처음 조회 때의 기존 알림은 조용히 지나갑니다.
          if (lastSeenRef.current) {
            await showWebNotification(row.title, row.body, row.link);
          }
        }
        lastSeenRef.current = '1';
        try {
          window.localStorage.setItem(storageKey, '1');
        } catch {
          /* 저장 실패는 무시 */
        }
      } catch {
        /* 네트워크 오류는 조용히 무시 */
      }
    };

    void poll();
    timer = window.setInterval(() => void poll(), 60 * 1000);

    return () => {
      alive = false;
      if (timer) window.clearInterval(timer);
    };
  }, [session]);

  return null;
}
