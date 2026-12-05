'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  AchievementCelebrationModal,
  type CelebrationAchievement,
} from './AchievementCelebrationModal';

const SEEN_KEY = 'rq_seen_achievements_v2';

/**
 * 앱 어디에 있든, 새로 받은 업적을 축하 팝업으로 보여줍니다.
 * (서버가 지급한 기록만 대상 — 클라이언트가 임의로 띄우지 않습니다)
 */
export function AchievementCelebrationHost() {
  const { profile, session } = useAuth();
  const [queue, setQueue] = useState<CelebrationAchievement[]>([]);

  useEffect(() => {
    if (!isSupabaseConfigured || !profile || !session?.user) return;
    let alive = true;

    void (async () => {
      try {
        const supabase = getSupabase();
        const since = new Date(Date.now() - 1000 * 60 * 60 * 24 * 7).toISOString();
        const { data } = await supabase
          .from('user_achievements')
          .select(
            'id, awarded_at, achievement:achievements(id, code, title, description, icon, tier, points_reward, image_url, is_active)'
          )
          .eq('user_id', profile.id)
          .gte('awarded_at', since)
          .order('awarded_at', { ascending: true });

        if (!alive) return;

        let seen: string[] = [];
        try {
          seen = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
        } catch {
          seen = [];
        }
        const seenSet = new Set(Array.isArray(seen) ? seen : []);

        const next: CelebrationAchievement[] = [];
        for (const row of (data ?? []) as unknown as Array<{
          id: string;
          achievement: CelebrationAchievement | null;
        }>) {
          if (!row.achievement) continue;
          if (seenSet.has(row.id)) continue;
          next.push({ ...row.achievement, key: row.id });
        }
        if (next.length > 0) setQueue(next);
      } catch {
        /* 팝업은 부가 기능 — 실패해도 화면을 막지 않습니다 */
      }
    })();

    return () => {
      alive = false;
    };
  }, [profile, session]);

  const close = useCallback(() => {
    setQueue((prev) => {
      const [current, ...rest] = prev;
      if (current) {
        try {
          const seen = JSON.parse(window.localStorage.getItem(SEEN_KEY) ?? '[]') as string[];
          const merged = Array.from(new Set([...(Array.isArray(seen) ? seen : []), current.key]));
          window.localStorage.setItem(SEEN_KEY, JSON.stringify(merged.slice(-200)));
        } catch {
          /* 저장 실패 시 다음 실행에서 한 번 더 보일 수 있습니다 */
        }
      }
      return rest;
    });
  }, []);

  if (queue.length === 0) return null;
  return <AchievementCelebrationModal achievement={queue[0]} onClose={close} />;
}
