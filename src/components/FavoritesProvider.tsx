'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from './AuthProvider';
import type { Quest } from '@/lib/types';

/**
 * v1.4.0 · 미션 즐겨찾기 (quest_favorites)
 *
 * - DB(본인 전용 RLS) + localStorage 캐시: 웹·앱·아이폰 PWA 가 같은 목록을 봅니다.
 * - 로그인 직후에는 캐시로 바로 그리고, 서버 값이 오면 맞춥니다.
 * - 근접 알림(NearAlertBanner)이 `favoriteQuests`(좌표 포함)를 읽어 감시합니다.
 * - 이미 승인 완료한 미션(`doneIds`)은 근접 알림 대상에서 뺍니다.
 */

export interface FavoriteQuestRef {
  id: string;
  title: string;
  status: Quest['status'];
  lat: number | null;
  lng: number | null;
  ends_at: string | null;
}

type ToggleTarget = Pick<Quest, 'id' | 'title' | 'status' | 'lat' | 'lng' | 'ends_at'>;

interface FavoritesContextValue {
  ids: string[];
  set: Set<string>;
  favoriteQuests: FavoriteQuestRef[];
  doneIds: Set<string>;
  count: number;
  loading: boolean;
  isFavorite: (questId: string) => boolean;
  toggle: (quest: ToggleTarget) => Promise<void>;
  reload: () => Promise<void>;
}

const emptyValue: FavoritesContextValue = {
  ids: [],
  set: new Set<string>(),
  favoriteQuests: [],
  doneIds: new Set<string>(),
  count: 0,
  loading: false,
  isFavorite: () => false,
  toggle: async () => {},
  reload: async () => {},
};

const FavoritesContext = createContext<FavoritesContextValue>(emptyValue);

function cacheKey(userId: string) {
  return `rq_favorites_v1:${userId}`;
}

function readCache(userId: string): FavoriteQuestRef[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(cacheKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as FavoriteQuestRef[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((row) => row && typeof row.id === 'string');
  } catch {
    return [];
  }
}

function writeCache(userId: string, rows: FavoriteQuestRef[]) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(cacheKey(userId), JSON.stringify(rows.slice(0, 200)));
  } catch {
    /* 저장 실패는 무시 */
  }
}

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const { session, profile } = useAuth();
  const userId = session?.user?.id ?? null;

  const [favoriteQuests, setFavoriteQuests] = useState<FavoriteQuestRef[]>([]);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const pendingRef = useRef<Set<string>>(new Set());
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!isSupabaseConfigured || !userId) {
      setFavoriteQuests([]);
      setDoneIds(new Set());
      return;
    }
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data: favRows, error } = await supabase
        .from('quest_favorites')
        .select('quest_id, created_at')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const ids = ((favRows ?? []) as Array<{ quest_id: string }>)
        .map((row) => row.quest_id)
        .filter((id): id is string => typeof id === 'string');

      let rows: FavoriteQuestRef[] = [];
      if (ids.length > 0) {
        const { data: questRows } = await supabase
          .from('quests')
          .select('id, title, status, lat, lng, ends_at')
          .in('id', ids);
        const byId = new Map<string, FavoriteQuestRef>();
        for (const row of (questRows ?? []) as FavoriteQuestRef[]) {
          byId.set(row.id, {
            id: row.id,
            title: row.title,
            status: row.status,
            lat: typeof row.lat === 'number' ? row.lat : null,
            lng: typeof row.lng === 'number' ? row.lng : null,
            ends_at: row.ends_at ?? null,
          });
        }
        rows = ids.map((id) => byId.get(id)).filter((row): row is FavoriteQuestRef => Boolean(row));
      }

      const { data: approved } = await supabase
        .from('submissions')
        .select('quest_id')
        .eq('user_id', userId)
        .eq('status', 'approved');

      if (!aliveRef.current) return;
      setFavoriteQuests(rows);
      setDoneIds(
        new Set(
          ((approved ?? []) as Array<{ quest_id: string }>)
            .map((row) => row.quest_id)
            .filter((id): id is string => typeof id === 'string')
        )
      );
      writeCache(userId, rows);
    } catch {
      /* 네트워크 오류 — 캐시를 그대로 둡니다 */
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, [userId]);

  // 로그인하면 캐시로 먼저 그리고 서버와 맞춥니다.
  useEffect(() => {
    if (!userId) {
      setFavoriteQuests([]);
      setDoneIds(new Set());
      return;
    }
    setFavoriteQuests(readCache(userId));
    setDoneIds(new Set());
    if (profile?.status === 'approved') void reload();
    else setFavoriteQuests([]);
  }, [userId, profile?.status, reload]);

  const toggle = useCallback(
    async (quest: ToggleTarget) => {
      if (!userId || !isSupabaseConfigured) return;
      if (pendingRef.current.has(quest.id)) return;
      pendingRef.current.add(quest.id);

      const before = favoriteQuests;
      const exists = before.some((row) => row.id === quest.id);
      const next = exists
        ? before.filter((row) => row.id !== quest.id)
        : [
            {
              id: quest.id,
              title: quest.title,
              status: quest.status,
              lat: typeof quest.lat === 'number' ? quest.lat : null,
              lng: typeof quest.lng === 'number' ? quest.lng : null,
              ends_at: quest.ends_at ?? null,
            },
            ...before,
          ];

      // 낙관적 반영 — 실패하면 되돌립니다.
      setFavoriteQuests(next);
      writeCache(userId, next);

      try {
        const supabase = getSupabase();
        if (exists) {
          const { error } = await supabase
            .from('quest_favorites')
            .delete()
            .eq('user_id', userId)
            .eq('quest_id', quest.id);
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('quest_favorites')
            .insert({ user_id: userId, quest_id: quest.id });
          // 이미 즐겨찾기된 경우(중복)는 성공으로 봅니다.
          if (error && !String(error.message ?? '').includes('duplicate')) throw error;
        }
      } catch (err) {
        if (aliveRef.current) {
          setFavoriteQuests(before);
          writeCache(userId, before);
        }
        throw err;
      } finally {
        pendingRef.current.delete(quest.id);
      }
    },
    [favoriteQuests, userId]
  );

  const value = useMemo<FavoritesContextValue>(() => {
    const ids = favoriteQuests.map((row) => row.id);
    return {
      ids,
      set: new Set(ids),
      favoriteQuests,
      doneIds,
      count: favoriteQuests.length,
      loading,
      isFavorite: (questId: string) => favoriteQuests.some((row) => row.id === questId),
      toggle,
      reload,
    };
  }, [favoriteQuests, doneIds, loading, toggle, reload]);

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites() {
  return useContext(FavoritesContext);
}
