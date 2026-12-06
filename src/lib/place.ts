import type { Quest } from './types';

/**
 * 퀘스트에서 목적지(장소) 이름을 뽑아냅니다.
 *
 * DB 스키마에 장소 컬럼이 없기 때문에, 운영진이 퀘스트 설명에 아래처럼 적어 두면
 * 그 문장을 목적지로 사용합니다. (관리자 콘솔의 설명 칸에 그대로 입력하면 됩니다)
 *
 *   📍 해운대구 용궁길 86
 *   장소: 부산 기장군 기장읍 시랑리
 *   주소: 부산광역시 중구 ...
 *
 * 적혀 있지 않으면 스탬프 이름 → 퀘스트 이름 순서로 추정하고,
 * 그것마저 애매하면 null 을 돌려 지도 버튼을 퀘스트 이름 검색으로 대신합니다.
 */
export type PlaceSource = 'location_name' | 'description' | 'stamp' | 'title';

export interface QuestPlace {
  name: string;
  source: PlaceSource;
}

export const PLACE_SOURCE_LABEL: Record<PlaceSource, string> = {
  location_name: '퀘스트에 등록된 장소',
  description: '퀘스트 안내에 적힌 장소',
  stamp: '스탬프 기준 장소',
  title: '퀘스트 이름 기준',
};

const PIN_PATTERN = /(?:📍|🗺️|🏁)\s*([^\n]{2,60})/;
const LABEL_PATTERN =
  /(?:^|\n)\s*(?:장소|위치|주소|집결지|목적지|도착지|만남의?\s*장소)\s*[:：]?\s*([^\n]{2,60})/;
const NOISE_IN_PLACE = /(입니다|에서\s*만나|확인하세요|참고|비공개)/;

/** 제목에서 떼어낼 군더더기 (뒤에서부터 반복 제거) */
const TITLE_NOISE = [
  '방문 인증',
  '방문인증',
  '방문',
  '인증샷',
  '인증',
  '탐방',
  '야간 라이딩',
  '라이딩',
  '완주',
  '순례',
  '스팟',
  '챌린지',
  '미션',
];

const GENERIC_WORDS = /(스탬프|완주|그랜드슬램|누적|보너스|업적|이벤트|퀘스트|라이더\s*성지)/;

function tidy(raw: string): string {
  return raw
    .replace(/^[\s\-–—•·:|]+/, '')
    .replace(/[\s,;:·|~]+$/, '')
    .replace(/\s*(입니다|입니다만)$/, '')
    .replace(/에서$/, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function fromDescription(description: string | null | undefined): string | null {
  if (!description) return null;

  const inline = description.match(PIN_PATTERN)?.[1];
  if (inline) {
    const name = tidy(inline);
    if (name.length >= 2 && !NOISE_IN_PLACE.test(name)) return name.slice(0, 60);
  }

  const labeled = description.match(LABEL_PATTERN)?.[1];
  if (labeled) {
    const name = tidy(labeled);
    if (name.length >= 2 && !NOISE_IN_PLACE.test(name)) return name.slice(0, 60);
  }

  return null;
}

function fromTitle(title: string): string | null {
  let out = tidy(title);
  let changed = true;
  while (changed && out.length > 2) {
    changed = false;
    for (const noise of TITLE_NOISE) {
      if (out.length > noise.length + 1 && out.endsWith(noise)) {
        out = tidy(out.slice(0, out.length - noise.length));
        changed = true;
      }
    }
  }
  if (out.length < 2 || GENERIC_WORDS.test(out)) return null;
  return out;
}

export function questPlace(
  quest: Pick<Quest, 'title' | 'description'> & {
    location_name?: string | null;
    stamp?: { name?: string | null } | null;
  }
): QuestPlace | null {
  const pinned = (quest.location_name ?? '').trim();
  if (pinned.length >= 2) return { name: pinned.slice(0, 80), source: 'location_name' };

  const fromDesc = fromDescription(quest.description);
  if (fromDesc) return { name: fromDesc, source: 'description' };

  const stampName = quest.stamp?.name ? tidy(quest.stamp.name) : '';
  if (stampName.length >= 2 && !GENERIC_WORDS.test(stampName)) {
    return { name: stampName, source: 'stamp' };
  }

  const fromName = fromTitle(quest.title);
  if (fromName) return { name: fromName, source: 'title' };

  return null;
}

/** 지도 검색에 쓸 문구 (장소가 없으면 퀘스트 이름) */
export function questSearchQuery(
  quest: Pick<Quest, 'title' | 'description'> & {
    location_name?: string | null;
    stamp?: { name?: string | null } | null;
  }
): string {
  return questPlace(quest)?.name ?? tidy(quest.title);
}

/** 카카오맵 검색 링크 (모바일에서 앱이 있으면 앱으로 열립니다) */
export function kakaoMapSearchUrl(query: string): string {
  return `https://map.kakao.com/link/search/${encodeURIComponent(query)}`;
}

/** 네이버지도 검색 링크 (모바일에서 앱이 있으면 앱으로 열립니다) */
export function naverMapSearchUrl(query: string): string {
  return `https://map.naver.com/p/search/${encodeURIComponent(query)}`;
}
