'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { distanceToQuest, questCoords, roundCoord, type Coords } from './geo';
import { getSupabase } from './supabase';
import type { Quest } from './types';

/**
 * v1.4.0 · 이륜차 도로거리 (화면 단위 메모리 상태)
 *
 * 카카오 운영정책상 경로 결과를 DB·서버에 캐시할 수 없어, 화면이 열려 있는 동안의
 * React 상태에만 담습니다. 화면을 새로 열거나 위치를 새로고침하면 다시 호출합니다.
 *
 * · 목록: 30곳이 넘으면 직선거리 가까운 30곳 + 즐겨찾기만 도로거리로 계산 (쿼터 절약)
 * · 키가 없거나 실패하면 빈 결과 → 화면은 `📍 … 직선` 으로 표시
 */

export type MotoRouteStatus = 'idle' | 'loading' | 'ready' | 'fallback';

export interface MotoRoutePoint {
  distanceM: number;
  durationS: number;
}

/** 도로거리로 계산할 최대 퀘스트 수 (서버가 30개씩 나눠 호출) */
const MAX_TARGETS = 30;

async function authHeader(): Promise<Record<string, string>> {
  try {
    const { data } = await getSupabase().auth.getSession();
    const token = data.session?.access_token;
    return token ? { authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function postRoute<T>(path: string, body: unknown): Promise<T | null> {
  try {
    const headers = { 'content-type': 'application/json', ...(await authHeader()) };
    const response = await fetch(path, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/** 단건 도로거리 (상세·근접 알림) */
export async function fetchMotoOne(origin: Coords, questId: string): Promise<MotoRoutePoint | null> {
  const result = await postRoute<{ ok?: boolean; distanceM?: number; durationS?: number }>(
    '/api/route/moto/one',
    { origin: { lat: roundCoord(origin.lat), lng: roundCoord(origin.lng) }, questId }
  );
  if (!result || result.ok !== true || typeof result.distanceM !== 'number') return null;
  return { distanceM: result.distanceM, durationS: result.durationS ?? 0 };
}

/** 여러 곳 도로거리 (목록) — 실패하면 null */
export async function fetchMotoBatch(
  origin: Coords,
  questIds: string[]
): Promise<Record<string, MotoRoutePoint> | null> {
  if (questIds.length === 0) return {};
  const result = await postRoute<{
    ok?: boolean;
    routes?: Array<{ questId?: string; distanceM?: number; durationS?: number }>;
  }>('/api/route/moto/batch', {
    origin: { lat: roundCoord(origin.lat), lng: roundCoord(origin.lng) },
    questIds,
  });
  if (!result || result.ok !== true || !Array.isArray(result.routes)) return null;
  const map: Record<string, MotoRoutePoint> = {};
  for (const row of result.routes) {
    if (!row || typeof row.questId !== 'string' || typeof row.distanceM !== 'number') continue;
    map[row.questId] = { distanceM: row.distanceM, durationS: row.durationS ?? 0 };
  }
  return map;
}

type QuestLike = Pick<Quest, 'id' | 'lat' | 'lng'> & { lat?: number | null; lng?: number | null };

/**
 * 목록 화면용 도로거리 훅.
 * - targets: 필터 결과가 30곳 이하면 전부, 넘으면 직선 가까운 30곳 + 즐겨찾기
 * - 반환 map 의 key 는 questId
 */
export function useMotoRoutes({
  origin,
  quests,
  favoriteIds,
  enabled = true,
}: {
  origin: Coords | null;
  quests: QuestLike[];
  favoriteIds?: string[];
  enabled?: boolean;
}): { routes: Record<string, MotoRoutePoint>; status: MotoRouteStatus } {
  const [routes, setRoutes] = useState<Record<string, MotoRoutePoint>>({});
  const [status, setStatus] = useState<MotoRouteStatus>('idle');

  const favoriteKey = (favoriteIds ?? []).slice().sort().join(',');

  const targets = useMemo(() => {
    const withCoords = quests.filter((quest) => questCoords(quest));
    if (withCoords.length <= MAX_TARGETS) return withCoords.map((quest) => quest.id);

    const favorites = new Set((favoriteIds ?? []).filter(Boolean));
    const nearest = [...withCoords]
      .sort((a, b) => {
        const da = distanceToQuest(origin, a) ?? Number.MAX_SAFE_INTEGER;
        const db = distanceToQuest(origin, b) ?? Number.MAX_SAFE_INTEGER;
        return da - db;
      })
      .slice(0, MAX_TARGETS)
      .map((quest) => quest.id);

    const extra = withCoords
      .filter((quest) => favorites.has(quest.id) && !nearest.includes(quest.id))
      .map((quest) => quest.id);

    return [...nearest, ...extra];
    // origin 은 아래 targetKey 계산에만 쓰고, 좌표가 바뀌면 effect 가 다시 돕니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quests, favoriteKey, origin?.lat, origin?.lng]);

  const targetKey = targets.join(',');
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const originRef = useRef(origin);
  originRef.current = origin;

  const lat = origin?.lat ?? null;
  const lng = origin?.lng ?? null;

  useEffect(() => {
    if (!enabled || !origin || targetsRef.current.length === 0) {
      setRoutes({});
      setStatus('idle');
      return;
    }
    let alive = true;
    setStatus('loading');
    // 필터를 빠르게 바꿀 때 호출이 몰리지 않게 잠깐 기다립니다.
    const timer = window.setTimeout(() => {
      const from = originRef.current;
      if (!from) return;
      void fetchMotoBatch(from, targetsRef.current).then((map) => {
        if (!alive) return;
        if (!map) {
          setRoutes({});
          setStatus('fallback');
          return;
        }
        setRoutes(map);
        setStatus(Object.keys(map).length > 0 ? 'ready' : 'fallback');
      });
    }, 450);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, lat, lng, targetKey]);

  return { routes, status };
}
