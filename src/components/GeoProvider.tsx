'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { distanceToQuest, formatDistance, questCoords, type Coords } from '@/lib/geo';
import type { Quest } from '@/lib/types';

/**
 * v1.3.9 · 현재 위치 공급자
 *
 * 위치는 앱을 열었다고 바로 요청하지 않고, 거리를 실제로 보여 주는 화면이
 * 처음 나타날 때 한 번만 요청합니다. 결과(좌표)는 sessionStorage 에 잠깐 담아
 * 화면을 옮겨 다녀도 권한 팝업이 반복되지 않게 했습니다.
 */

export type GeoStatus = 'idle' | 'pending' | 'ready' | 'denied' | 'unavailable';

interface GeoContextValue {
  coords: Coords | null;
  status: GeoStatus;
  /** 거리 표시가 필요한 컴포넌트가 호출 — 이미 요청했으면 무시 */
  request: () => void;
}

const GEO_CACHE_KEY = 'rq_geo_v1';
const GEO_MAX_AGE_MS = 10 * 60 * 1000;

const GeoContext = createContext<GeoContextValue>({
  coords: null,
  status: 'idle',
  request: () => {},
});

function readCache(): Coords | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { lat: number; lng: number; at: number };
    if (typeof parsed.lat !== 'number' || typeof parsed.lng !== 'number') return null;
    if (Date.now() - parsed.at > GEO_MAX_AGE_MS) return null;
    return { lat: parsed.lat, lng: parsed.lng };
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

function askGeolocation(): Promise<Coords | null> {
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
    const timer = window.setTimeout(() => done(null), 12_000);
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
        { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60 * 1000 }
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
  const started = useRef(false);

  useEffect(() => {
    const cached = readCache();
    if (cached) {
      setCoords(cached);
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
      setCoords(cached);
      setStatus('ready');
      return;
    }
    void askGeolocation().then((next) => {
      if (next) {
        writeCache(next);
        setCoords(next);
        setStatus('ready');
      } else {
        // 권한을 나중에 허용할 수 있으니 다시 시도할 수 있게 열어 둡니다.
        started.current = false;
        setStatus('denied');
      }
    });
  }, []);

  const value = useMemo(() => ({ coords, status, request }), [coords, status, request]);

  return <GeoContext.Provider value={value}>{children}</GeoContext.Provider>;
}

export function useGeo() {
  return useContext(GeoContext);
}

/**
 * 퀘스트 카드·상세에서 쓰는 거리 배지.
 * 현재 위치나 장소 좌표가 없으면 아무것도 그리지 않습니다.
 */
export function DistanceBadge({
  quest,
  prefix = '📍',
  className = '',
}: {
  quest: Pick<Quest, 'lat' | 'lng'> & { lat?: number | null; lng?: number | null };
  prefix?: string;
  className?: string;
}) {
  const { coords, request } = useGeo();

  useEffect(() => {
    if (questCoords(quest) && !coords) request();
  }, [coords, quest, request]);

  const km = distanceToQuest(coords, quest);
  if (km === null) return null;

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[10px] font-extrabold text-ember-200 ${className}`}
      title="내 위치에서 이 장소까지 직선거리"
    >
      {prefix} {formatDistance(km)}
    </span>
  );
}
