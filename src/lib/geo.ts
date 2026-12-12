import type { Quest } from './types';

/**
 * v1.3.9 · 내 위치 기반 거리 계산
 *
 * 퀘스트 장소 좌표(quests.lat / quests.lng)는 DB에 미리 넣어 두고,
 * 브라우저의 현재 위치는 navigator.geolocation 으로 한 번만 받아 계산합니다.
 * 위치 권한이 없거나 거부되면 거리만 조용히 표시하지 않습니다(다른 기능은 그대로).
 */

export interface Coords {
  lat: number;
  lng: number;
}

/** 두 좌표 사이 거리(km) — Haversine */
export function haversineKm(a: Coords, b: Coords): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** 거리 표시 — 1km 미만은 m, 이상은 소수점 1자리 km */
export function formatDistance(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)}m`;
  if (km >= 100) return `${Math.round(km)}km`;
  return `${km.toFixed(1)}km`;
}

/** 퀘스트에 좌표가 등록돼 있으면 좌표를 돌려줍니다 */
export function questCoords(
  quest: Pick<Quest, 'lat' | 'lng'> & { lat?: number | null; lng?: number | null }
): Coords | null {
  const lat = quest.lat;
  const lng = quest.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

/** 내 위치에서 퀘스트 장소까지 거리(km). 좌표가 없으면 null */
export function distanceToQuest(from: Coords | null, quest: Parameters<typeof questCoords>[0]): number | null {
  const to = questCoords(quest);
  if (!from || !to) return null;
  return haversineKm(from, to);
}

/**
 * v1.4.0 · 좌표 반올림 (소수점 3자리 ≈ 110m)
 *
 * 이륜차 경로 API 로 보내는 좌표는 정밀 위치를 그대로 넘기지 않고 110m 단위로
 * 줄여서 보냅니다. 거리 오차는 0.1km 이내라 표시에는 영향이 없습니다.
 */
export function roundCoord(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** 경로 소요 시간 표시 — 약 25분 / 약 1시간 5분 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '';
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `약 ${minutes}분`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `약 ${h}시간` : `약 ${h}시간 ${m}분`;
}

/** 위치 확인 시각 표시 — 방금 / 3분 전 / 1시간 전 */
export function timeAgoLabel(at: number | null): string {
  if (!at) return '';
  const diff = Date.now() - at;
  if (diff < 60_000) return '방금 위치';
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes}분 전 위치`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}시간 전 위치`;
  return '오래된 위치';
}
