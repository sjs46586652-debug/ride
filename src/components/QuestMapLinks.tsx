'use client';

import { useState } from 'react';
import { copyText } from '@/lib/utils';
import {
  kakaoMapSearchUrl,
  naverMapSearchUrl,
  PLACE_SOURCE_LABEL,
  questPlace,
  questSearchQuery,
} from '@/lib/place';
import type { Quest } from '@/lib/types';
import { DistanceBadge } from './GeoProvider';

/**
 * 퀘스트 목적지 + 카카오맵/네이버지도 길찾기 버튼.
 * 라이더가 투어 목적지를 지도 앱에 찍고 바로 출발할 수 있게 합니다.
 */
export function QuestMapLinks({ quest }: { quest: Quest }) {
  const place = questPlace(quest);
  const query = questSearchQuery(quest);
  const [copied, setCopied] = useState(false);

  const copyPlace = async () => {
    const ok = await copyText(place?.name ?? query);
    if (!ok) return;
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };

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
          <DistanceBadge quest={quest} prefix="📍 내 위치에서" className="mt-1.5 text-[10.5px]" />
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
      {!place ? (
        <p className="mt-1 text-[10px] leading-relaxed text-steel/60">
          운영진이 퀘스트 설명에 &lsquo;📍 장소명&rsquo;을 적으면 이 자리에 정확한 목적지가 표시됩니다.
        </p>
      ) : null}
    </section>
  );
}
