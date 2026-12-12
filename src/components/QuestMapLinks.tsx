'use client';

import { useEffect, useState } from 'react';
import { copyText } from '@/lib/utils';
import {
  kakaoMapSearchUrl,
  naverMapSearchUrl,
  PLACE_SOURCE_LABEL,
  questPlace,
  questSearchQuery,
} from '@/lib/place';
import { distanceToQuest, formatDistance, formatDuration, questCoords, timeAgoLabel } from '@/lib/geo';
import { fetchMotoOne } from '@/lib/motoRoute';
import type { Quest } from '@/lib/types';
import { useGeo } from './GeoProvider';

/**
 * 퀘스트 목적지 + 카카오맵/네이버지도 길찾기 버튼.
 * 라이더가 투어 목적지를 지도 앱에 찍고 바로 출발할 수 있게 합니다.
 *
 * v1.4.0
 * - 내 위치에서 **이륜차 도로거리**(🏍️, 고속도로·자동차전용도로 제외)를 한 번 조회해
 *   거리와 예상 시간을 함께 보여 줍니다. 받지 못하면 직선거리(📍 … 직선)로 표시합니다.
 * - 거리 줄 옆 🔄 로 위치를 새로 받을 수 있습니다.
 * - 거리 계산을 위해 현재 위치(약 100m 단위)가 카카오모빌리티 경로 API 로 전송된다는 안내를 답니다.
 */
export function QuestMapLinks({ quest }: { quest: Quest }) {
  const place = questPlace(quest);
  const query = questSearchQuery(quest);
  const [copied, setCopied] = useState(false);

  const { coords, status: geoStatus, updatedAt, refreshing, request, refresh } = useGeo();
  const [moto, setMoto] = useState<{ distanceM: number; durationS: number } | null>(null);
  const [motoState, setMotoState] = useState<'idle' | 'loading' | 'ok' | 'fallback'>('idle');

  const target = questCoords(quest);
  const lat = coords?.lat ?? null;
  const lng = coords?.lng ?? null;

  useEffect(() => {
    if (lat === null || lng === null || !target) return;
    let alive = true;
    setMotoState('loading');
    void fetchMotoOne({ lat, lng }, quest.id).then((route) => {
      if (!alive) return;
      if (route) {
        setMoto(route);
        setMotoState('ok');
      } else {
        setMoto(null);
        setMotoState('fallback');
      }
    });
    return () => {
      alive = false;
    };
    // 좌표(위치 새로고침)나 퀘스트가 바뀔 때만 다시 조회합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lng, quest.id]);

  const copyPlace = async () => {
    const ok = await copyText(place?.name ?? query);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

  const straightKm = distanceToQuest(coords, quest);
  const showDistance = Boolean(target);

  return (
    <section className="card-pad">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold tracking-[0.2em] text-ember-500/90">DESTINATION</p>
          <p className="mt-1 flex items-center gap-1.5 text-[14.5px] font-extrabold leading-snug text-white">
            <span className="shrink-0 text-ember-400">📍</span>
            <span className="line-clamp-2">{place?.name ?? '장소 미등록'}</span>
          </p>
          <p className="mt-0.5 text-[10.5px] text-steel">
            {place
              ? PLACE_SOURCE_LABEL[place.source]
              : '퀘스트 이름으로 지도에서 검색합니다'}
          </p>

          {showDistance ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {moto ? (
                <span
                  className="inline-flex items-center rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10.5px] font-extrabold text-emerald-200"
                  title="이륜차 도로거리 (고속도로·자동차전용도로 제외)"
                >
                  🏍️ 내 위치에서 {formatDistance(moto.distanceM / 1000)}
                  {moto.durationS > 0 ? ` · ${formatDuration(moto.durationS)}` : ''}
                </span>
              ) : straightKm !== null ? (
                <span
                  className="inline-flex items-center rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[10.5px] font-extrabold text-ember-200"
                  title={
                    motoState === 'loading'
                      ? '이륜차 도로거리를 계산하는 중입니다'
                      : '이륜차 도로거리를 받지 못해 직선거리로 표시합니다'
                  }
                >
                  📍 내 위치에서 {formatDistance(straightKm)} 직선
                  {motoState === 'loading' ? ' · 계산 중' : ''}
                </span>
              ) : null}

              {coords ? (
                <button
                  type="button"
                  onClick={() => void refresh()}
                  disabled={refreshing}
                  className="inline-flex items-center gap-0.5 rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] font-bold text-white/70 transition hover:bg-white/[0.07] disabled:opacity-60"
                  title="캐시를 무시하고 현재 위치를 다시 받습니다"
                >
                  <span className={refreshing ? 'inline-block animate-spin' : ''}>🔄</span>
                  {refreshing ? '확인 중' : timeAgoLabel(updatedAt) || '새로고침'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={request}
                  className="inline-flex items-center gap-0.5 rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[10px] font-bold text-ember-200"
                >
                  {geoStatus === 'denied' || geoStatus === 'unavailable'
                    ? '📍 위치 권한을 켜면 거리를 볼 수 있어요'
                    : '📍 내 위치 확인 중…'}
                </button>
              )}
            </div>
          ) : null}

          {moto ? (
            <p className="mt-1 text-[9.5px] text-steel/70">경로: 카카오모빌리티 · 고속도로·자동차전용도로 제외</p>
          ) : motoState === 'fallback' ? (
            <p className="mt-1 text-[9.5px] text-steel/70">이륜차 경로를 받지 못해 직선거리로 표시합니다.</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={copyPlace}
          className="shrink-0 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] font-bold text-white/80 transition hover:bg-white/[0.07]"
        >
          {copied ? '복사됨 ✓' : '장소 복사'}
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={kakaoMapSearchUrl(query)}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-300/40 bg-[#FEE500] px-3 py-2.5 text-[12.5px] font-extrabold text-[#2B1D0E] transition active:scale-[0.98]"
        >
          <span className="text-[13px]">🧭</span> 카카오맵 길찾기
        </a>
        <a
          href={naverMapSearchUrl(query)}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-[#03C75A] px-3 py-2.5 text-[12.5px] font-extrabold text-white transition active:scale-[0.98]"
        >
          <span className="text-[13px]">🧭</span> 네이버지도
        </a>
      </div>

      <p className="mt-2 text-[10.5px] leading-relaxed text-steel/80">
        지도 앱이 설치돼 있으면 앱으로, 없으면 웹 지도로 열립니다. 도착 후 현장에서 바로 사진을 인증하세요.
      </p>
      <p className="mt-1 text-[9.5px] leading-relaxed text-steel/60">
        거리 계산을 위해 현재 위치(약 100m 단위)가 카카오모빌리티 경로 API 로 전송됩니다. 경로 결과는 저장하지 않습니다.
      </p>
      {!place ? (
        <p className="mt-1 text-[10px] leading-relaxed text-steel/60">
          운영진이 퀘스트 설명에 &lsquo;📍 장소명&rsquo;을 적으면 이 자리에 정확한 목적지가 표시됩니다.
        </p>
      ) : null}
    </section>
  );
}
