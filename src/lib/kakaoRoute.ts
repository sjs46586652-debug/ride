import { roundCoord } from './geo';

/**
 * v1.4.0 · 카카오모빌리티 길찾기(이륜차) 서버 호출
 *
 * 이 파일은 서버(API 라우트)에서만 씁니다. KAKAO_REST_API_KEY 를 브라우저·앱에
 * 노출하지 않기 위해 클라이언트는 항상 `/api/route/moto/*` 를 거칩니다.
 *
 *  · 이륜차 경로 = `avoid=motorway` (고속도로·자동차전용도로 제외)
 *    — 카카오내비의 "이륜차" 경로 옵션과 같습니다.
 *  · 좌표는 소수점 3자리(≈110m)로 반올림해서 보냅니다.
 *  · 카카오 운영정책상 경로 결과를 DB·서버에 캐시하지 않습니다.
 *    (화면이 열려 있는 동안의 메모리 상태만 사용)
 */

const KAKAO_BASE = 'https://apis-navi.kakaomobility.com/v1';

/** 한 번에 묶을 수 있는 다중 목적지 수 (카카오 제한 30) */
export const MAX_BATCH = 30;

export interface RouteOrigin {
  lat: number;
  lng: number;
}

export interface RouteDistance {
  distanceM: number;
  durationS: number;
}

export function kakaoRestKey(): string {
  return (process.env.KAKAO_REST_API_KEY ?? '').trim();
}

export function hasKakaoKey(): boolean {
  return kakaoRestKey().length > 10;
}

function authHeaders(key: string): Record<string, string> {
  return {
    authorization: `KakaoAK ${key}`,
    'content-type': 'application/json',
    accept: 'application/json',
  };
}

function toNum(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function fetchJson(
  url: string,
  init: RequestInit,
  timeoutMs: number
): Promise<{ status: number; body: unknown } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal, cache: 'no-store' });
    const text = await response.text();
    let body: unknown = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = null;
    }
    return { status: response.status, body };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 단건 이륜차 경로 — 상세 화면·근접 알림에서 1회 호출.
 * 실패(키 없음·쿼터·네트워크)하면 null 을 돌려주고 화면은 직선거리로 표시합니다.
 */
export async function requestMotoOne(
  origin: RouteOrigin,
  destination: RouteOrigin,
  timeoutMs = 6_000
): Promise<RouteDistance | null> {
  const key = kakaoRestKey();
  if (!key) return null;

  const params = new URLSearchParams({
    origin: `${roundCoord(origin.lng)},${roundCoord(origin.lat)}`,
    destination: `${roundCoord(destination.lng)},${roundCoord(destination.lat)}`,
    priority: 'RECOMMEND',
    avoid: 'motorway',
    summary: 'true',
    alternatives: 'false',
    road_details: 'false',
  });

  const result = await fetchJson(
    `${KAKAO_BASE}/directions?${params.toString()}`,
    { method: 'GET', headers: authHeaders(key) },
    timeoutMs
  );
  if (!result || result.status !== 200) return null;

  const routes = (result.body as { routes?: Array<{ summary?: { distance?: unknown; duration?: unknown } }> })
    ?.routes;
  const summary = routes?.[0]?.summary;
  const distanceM = toNum(summary?.distance);
  const durationS = toNum(summary?.duration) ?? 0;
  if (distanceM === null) return null;
  return { distanceM, durationS };
}

/**
 * 다중 목적지 이륜차 경로 — 목록에서 최대 30곳을 한 번에.
 * 돌려주는 Map 에 없는 퀘스트는 화면에서 직선거리로 표시합니다.
 */
export async function requestMotoBatch(
  origin: RouteOrigin,
  destinations: Array<{ questId: string; lat: number; lng: number }>,
  timeoutMs = 9_000
): Promise<Map<string, RouteDistance> | null> {
  const key = kakaoRestKey();
  if (!key) return null;
  const slice = destinations.slice(0, MAX_BATCH);
  if (slice.length === 0) return new Map();

  const body = {
    origin: { x: roundCoord(origin.lng), y: roundCoord(origin.lat) },
    destinations: slice.map((item) => ({
      x: roundCoord(item.lng),
      y: roundCoord(item.lat),
      key: item.questId,
    })),
    // radius 는 다중 목적지 API 의 필수값입니다 (최대 10000m).
    // 30곳을 한 번에 묶기 위해 최대값을 씁니다.
    radius: 10_000,
    priority: 'TIME',
    avoid: ['motorway'],
  };

  const result = await fetchJson(
    `${KAKAO_BASE}/destinations/directions`,
    { method: 'POST', headers: authHeaders(key), body: JSON.stringify(body) },
    timeoutMs
  );
  if (!result || result.status !== 200) return null;

  const routes = (result.body as {
    routes?: Array<
      | { key?: string; result_code?: number; summary?: { distance?: unknown; duration?: unknown } }
      | null
    >;
  })?.routes;
  const map = new Map<string, RouteDistance>();
  for (const route of routes ?? []) {
    if (!route || typeof route.key !== 'string') continue;
    // result_code 0 = 길찾기 성공. 실패한 목적지는 직선거리로 남깁니다.
    if (typeof route.result_code === 'number' && route.result_code !== 0) continue;
    const distanceM = toNum(route.summary?.distance);
    if (distanceM === null) continue;
    map.set(route.key, { distanceM, durationS: toNum(route.summary?.duration) ?? 0 });
  }
  return map;
}
