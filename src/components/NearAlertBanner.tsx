'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { useFavorites } from './FavoritesProvider';
import { useGeo } from './GeoProvider';
import { formatDistance, haversineKm } from '@/lib/geo';
import { fetchMotoOne } from '@/lib/motoRoute';
import { XIcon } from './icons';

/**
 * v1.4.0 · 즐겨찾기 미션 근접 알림 (웹)
 *
 * - 앱(탭)이 보이는 동안 현재 위치를 감시합니다. 브라우저는 화면이 꺼지면 감시를 멈춥니다.
 * - 즐겨찾기 미션이 **직선 1km** 안으로 들어오면 가장 가까운 1곳만 알립니다.
 *   (완료·종료·이미 승인한 미션 제외) — 통과하면 단건 도로거리를 한 번 조회해 거리 문구로 씁니다.
 * - 배너는 8초 뒤 사라지고, 누르면 상세로 이동합니다.
 * - 같은 미션은 **2km 밖으로 나가거나 30분**이 지나야 다시 알립니다.
 * - 위치 권한이 아직 'prompt' 면 자동으로 묻지 않고, 사용자가 퀘스트 화면 등에서
 *   위치를 허용한 뒤부터 감시합니다.
 */

const NEAR_M = 1_000;
const REARM_M = 2_000;
const REARM_MS = 30 * 60 * 1000;
const SHOW_MS = 8_000;

type LastAlertMap = Record<string, number>;

interface BannerState {
  questId: string;
  title: string;
  distanceM: number;
  road: boolean;
}

function readLast(userId: string): LastAlertMap {
  try {
    const raw = window.localStorage.getItem(`rq_near_alert_v1:${userId}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LastAlertMap;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: LastAlertMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

function writeLast(userId: string, map: LastAlertMap) {
  try {
    window.localStorage.setItem(`rq_near_alert_v1:${userId}`, JSON.stringify(map));
  } catch {
    /* 무시 */
  }
}

export function NearAlertBanner() {
  const { session } = useAuth();
  const { favoriteQuests, doneIds } = useFavorites();
  const { coords, request } = useGeo();
  const router = useRouter();
  const pathname = usePathname() ?? '/';

  const userId = session?.user?.id ?? null;
  const [banner, setBanner] = useState<BannerState | null>(null);
  const [mounted, setMounted] = useState(false);

  const lastRef = useRef<LastAlertMap>({});
  const inFlightRef = useRef(false);
  const bannerRef = useRef<BannerState | null>(null);
  bannerRef.current = banner;

  useEffect(() => {
    setMounted(true);
  }, []);

  /** 알림 대상: 진행 중 + 좌표 있음 + 아직 승인 안 된 즐겨찾기 */
  const candidates = useMemo(
    () =>
      favoriteQuests.filter(
        (quest) =>
          quest.status === 'active' &&
          typeof quest.lat === 'number' &&
          typeof quest.lng === 'number' &&
          !doneIds.has(quest.id)
      ),
    [favoriteQuests, doneIds]
  );

  const candidateKey = candidates.map((quest) => quest.id).join(',');
  const hasCoords = Boolean(coords);

  useEffect(() => {
    if (!userId) return;
    lastRef.current = readLast(userId);
  }, [userId]);

  /** 위치 권한이 이미 허용된 경우에만 조용히 위치를 받아 옵니다 (팝업 반복 방지) */
  useEffect(() => {
    if (!userId || candidates.length === 0) return;
    let alive = true;
    const permissions = navigator.permissions;
    if (!permissions?.query) return;
    void permissions
      .query({ name: 'geolocation' as PermissionName })
      .then((status) => {
        if (!alive) return;
        if (status.state === 'granted') request();
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, candidates.length, request]);

  const evaluate = useCallback(
    (lat: number, lng: number) => {
      if (!userId) return;
      const now = Date.now();
      const last = lastRef.current;
      let changed = false;

      let nearest: { id: string; title: string; distanceM: number } | null = null;

      for (const quest of candidates) {
        if (typeof quest.lat !== 'number' || typeof quest.lng !== 'number') continue;
        const distanceM = haversineKm({ lat, lng }, { lat: quest.lat, lng: quest.lng }) * 1000;

        // 2km 밖으로 나가면 다시 알릴 수 있게 풉니다.
        if (distanceM > REARM_M && last[quest.id]) {
          delete last[quest.id];
          changed = true;
          continue;
        }
        if (distanceM > NEAR_M) continue;

        const lastAt = last[quest.id];
        if (lastAt && now - lastAt < REARM_MS) continue;

        if (!nearest || distanceM < nearest.distanceM) {
          nearest = { id: quest.id, title: quest.title, distanceM };
        }
      }

      if (changed) writeLast(userId, last);

      if (!nearest) return;
      if (inFlightRef.current) return;
      const showing = bannerRef.current;
      if (showing && showing.questId === nearest.id) return;

      inFlightRef.current = true;
      const target = nearest;
      void fetchMotoOne({ lat, lng }, target.id)
        .then((route) => {
          if (!userId) return;
          const distanceM = route?.distanceM ?? target.distanceM;
          const stamped = { ...lastRef.current, [target.id]: Date.now() };
          lastRef.current = stamped;
          writeLast(userId, stamped);
          setBanner({
            questId: target.id,
            title: target.title,
            distanceM,
            road: Boolean(route),
          });
        })
        .finally(() => {
          inFlightRef.current = false;
        });
    },
    [candidates, userId]
  );

  const evaluateRef = useRef(evaluate);
  evaluateRef.current = evaluate;

  /** 현재 위치 감시 — 탭이 보이는 동안만 */
  useEffect(() => {
    if (!userId || candidates.length === 0 || typeof navigator === 'undefined') return;
    if (!navigator.geolocation) return;

    let watchId: number | null = null;

    const start = () => {
      if (watchId !== null) return;
      if (document.visibilityState !== 'visible') return;
      if (typeof navigator.permissions?.query === 'function') {
        // 권한이 없는데 watchPosition 을 걸면 브라우저가 팝업을 띄우므로, 허용 상태만 감시합니다.
        void navigator.permissions
          .query({ name: 'geolocation' as PermissionName })
          .then((status) => {
            if (status.state !== 'granted' || watchId !== null) return;
            watchId = navigator.geolocation.watchPosition(
              (position) => evaluateRef.current(position.coords.latitude, position.coords.longitude),
              () => undefined,
              { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 }
            );
          })
          .catch(() => {
            watchId = navigator.geolocation.watchPosition(
              (position) => evaluateRef.current(position.coords.latitude, position.coords.longitude),
              () => undefined,
              { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 }
            );
          });
        return;
      }
      watchId = navigator.geolocation.watchPosition(
        (position) => evaluateRef.current(position.coords.latitude, position.coords.longitude),
        () => undefined,
        { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 }
      );
    };

    const stop = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') start();
      else stop();
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stop();
    };
  }, [userId, candidateKey, candidates.length, hasCoords]);

  /** 권한이 이미 있으면 위치가 들어오는 즉시 한 번 판정 (홈 화면에서도 동작) */
  useEffect(() => {
    if (!coords) return;
    evaluateRef.current(coords.lat, coords.lng);
  }, [coords]);

  /** 8초 뒤 자동으로 사라집니다 */
  useEffect(() => {
    if (!banner) return;
    const timer = window.setTimeout(() => setBanner(null), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [banner]);

  if (!mounted || !banner) return null;
  if (pathname === `/quests/${banner.questId}`) return null;

  const distanceText = formatDistance(banner.distanceM / 1000);

  return createPortal(
    <div
      className="fixed inset-x-0 z-[70] px-3"
      style={{ top: 'calc(env(safe-area-inset-top, 0px) + 3.75rem)' }}
    >
      <div className="mx-auto max-w-2xl">
        <div className="animate-fade-up relative overflow-hidden rounded-2xl border border-ember-500/40 bg-charcoal-850/95 shadow-card backdrop-blur-xl">
          <div className="pointer-events-none absolute -right-6 -top-8 h-24 w-24 rounded-full bg-ember-500/25 blur-2xl" />
          <button
            type="button"
            onClick={() => {
              setBanner(null);
              router.push(`/quests/${banner.questId}`);
            }}
            className="relative flex w-full items-center gap-3 px-4 py-3 text-left"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember-500/15 text-lg">
              ⭐
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-extrabold text-white">
                {banner.title}이(가) 근처 {distanceText}에 있어요!
              </span>
              <span className="mt-0.5 block text-[10.5px] font-semibold text-ember-200/90">
                {banner.road ? '🏍️ 이륜차 도로거리' : '📍 직선거리'} · 즐겨찾기 미션 · 탭하면 상세로
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => setBanner(null)}
            aria-label="근접 알림 닫기"
            className="absolute right-1.5 top-1.5 rounded-full p-1.5 text-steel transition hover:bg-white/10 hover:text-white"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
