'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { distanceToQuest, formatDistance, questCoords, type Coords } from '@/lib/geo';
import type { Quest } from '@/lib/types';

/**
 * v1.3.9 · 현재 위치 공급자
 * v1.4.0 · `refresh()` + `updatedAt` — 위치 새로고침 버튼
 *
 * 위치는 앱을 열었다고 바로 요청하지 않고, 거리를 실제로 보여 주는 화면이
 * 처음 나타날 때 한 번만 요청합니다. 결과(좌표)는 sessionStorage 에 잠깐 담아
 * 화면을 옮겨 다녀도 권한 팝업이 반복되지 않게 했습니다.
 *
 * 새로고침 버튼은 이 캐시를 무시하고 `maximumAge: 0` + 고정밀 1회로 다시 받습니다.
 */

export type GeoStatus = 'idle' | 'pending' | 'ready' | 'denied' | 'unavailable';

interface GeoContextValue {
  coords: Coords | null;
  status: GeoStatus;
  /** 마지막으로 위치를 받은 시각 (ms) — "3분 전 위치" 표시용 */
  updatedAt: number | null;
  /** 새로고침 요청이 진행 중인지 */
  refreshing: boolean;
  /** 거리 표시가 필요한 컴포넌트가 호출 — 이미 요청했으면 무시 */
  request: () => void;
  /** 캐시를 무시하고 현재 위치를 다시 받습니다. 성공하면 true */
  refresh: () => Promise<boolean>;
}

const GEO_CACHE_KEY = 'rq_geo_v1';
const GEO_MAX_AGE_MS = 10 * 60 * 1000;

const GeoContext = createContext<GeoContextValue>({
  coords: null,
  status: 'idle',
  updatedAt: null,
  refreshing: false,
  request: () => {},
  refresh: async () => false,
});

function readCache(): { coords: Coords; at: number } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat: number; lng: number; at: number };
    if (typeof parsed.lat !== 'number' || typeof parsed.lng !== 'number') return null;
    if (Date.now() - parsed.at > GEO_MAX_AGE_MS) return null;
    return { coords: { lat: parsed.lat, lng: parsed.lng }, at: parsed.at };
  } catch {
    return null;
  }
}

function writeCache(coords: Coords) {
  try {
    window.sessionStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ ...coords, at: Date.now() }));
  } catch {
    /* 저장 실패는 무시 */
  }
}

let pendingRequest: Promise<Coords | null> | null = null;

function askGeolocation(force = false): Promise<Coords | null> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null);
  if (pendingRequest) return pendingRequest;

  pendingRequest = new Promise<Coords | null>((resolve) => {
    let settled = false;
    const done = (value: Coords | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    // 일부 브라우저·인앱 웹뷰는 콜백을 영영 주지 않으므로 시간 제한을 둡니다.
    const timer = window.setTimeout(() => done(null), force ? 20_000 : 12_000);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          window.clearTimeout(timer);
          done({ lat: position.coords.latitude, lng: position.coords.longitude });
        },
        () => {
          window.clearTimeout(timer);
          done(null);
        },
        force
          ? { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 }
          : { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60 * 1000 }
      );
    } catch {
      window.clearTimeout(timer);
      done(null);
    }
  }).finally(() => {
    pendingRequest = null;
  });

  return pendingRequest;
}

export function GeoProvider({ children }: { children: React.ReactNode }) {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [status, setStatus] = useState<GeoStatus>('idle');
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setCoords(cached.coords);
      setUpdatedAt(cached.at);
      setStatus('ready');
    }
  }, []);

  const request = useCallback(() => {
    if (started.current) return;
    started.current = true;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus('unavailable');
      return;
    }
    setStatus((prev) => (prev === 'ready' ? prev : 'pending'));
    const cached = readCache();
    if (cached) {
      setCoords(cached.coords);
      setUpdatedAt(cached.at);
      setStatus('ready');
      return;
    }
    void askGeolocation().then((next) => {
      if (next) {
        writeCache(next);
        setCoords(next);
        setUpdatedAt(Date.now());
        setStatus('ready');
      } else {
        // 권한을 나중에 허용할 수 있으니 다시 시도할 수 있게 열어 둡니다.
        started.current = false;
        setStatus('denied');
      }
    });
  }, []);

  const refresh = useCallback(async (): Promise<boolean> => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setStatus((prev) => (prev === 'ready' ? prev : 'unavailable'));
      return false;
    }
    try {
      window.sessionStorage.removeItem(GEO_CACHE_KEY);
    } catch {
      /* 무시 */
    }
    setRefreshing(true);
    const next = await askGeolocation(true);
    setRefreshing(false);
    if (next) {
      started.current = true;
      writeCache(next);
      setCoords(next);
      setUpdatedAt(Date.now());
      setStatus('ready');
      return true;
    }
    setStatus((prev) => (prev === 'ready' ? prev : 'denied'));
    return false;
  }, []);

  const value = useMemo(
    () => ({ coords, status, updatedAt, refreshing, request, refresh }),
    [coords, status, updatedAt, refreshing, request, refresh]
  );

  return <GeoContext.Provider value={value}>{children}</GeoContext.Provider>;
}

export function useGeo() {
  return useContext(GeoContext);
}

/**
 * 퀘스트 카드·상세에서 쓰는 거리 배지.
 * 현재 위치나 장소 좌표가 없으면 아무것도 그리지 않습니다.
 *
 * v1.4.0 — `motoKm` 이 있으면 이륜차 도로거리(🏍️), 없으면 직선거리(📍 … 직선).
 */
export function DistanceBadge({
  quest,
  prefix = '📍',
  className = '',
  motoKm = null,
}: {
  quest: Pick<Quest, 'lat' | 'lng'> & { lat?: number | null; lng?: number | null };
  prefix?: string;
  className?: string;
  motoKm?: number | null;
}) {
  const { coords, request } = useGeo();

  useEffect(() => {
    if (questCoords(quest) && !coords) request();
  }, [coords, quest, request]);

  const straightKm = distanceToQuest(coords, quest);
  const hasMoto = typeof motoKm === 'number' && Number.isFinite(motoKm) && motoKm > 0;
  if (!hasMoto && straightKm === null) return null;

  const label = hasMoto
    ? `🏍️ ${formatDistance(motoKm as number)}`
    : `${prefix} ${formatDistance(straightKm as number)} 직선`;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
        hasMoto
          ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
          : 'border-ember-500/25 bg-ember-500/10 text-ember-200'
      } ${className}`}
      title={
        hasMoto
          ? '이륜차 도로거리 (고속도로·자동차전용도로 제외)'
          : '내 위치에서 이 장소까지 직선거리 — 이륜차 도로거리는 계산 전이거나 받지 못했습니다'
      }
    >
      {label}
    </span>
  );
}
