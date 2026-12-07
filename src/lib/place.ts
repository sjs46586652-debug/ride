import type { Quest } from './types';

/**
 * 퀘스트에서 목적지(장소) 이름을 뽑아냅니다.
 *
 * v1.3.9 부터는 DB `quests.place`(지도 검색용 장소명)를 우선 사용합니다.
 * 예전 앱·관리자 화면과의 호환을 위해 `location_name` 도 함께 봅니다.
 *
 *   1) location_name / place  — 운영진이 등록했거나 정리해 둔 장소명
 *   2) description            — '📍 장소명', '장소: …' 처럼 적어 둔 줄
 *   3) stamp.name             — 스탬프 이름
 *   4) title                  — '천왕봉 등반하기' → '천왕봉' 처럼 행동 서술을 떼어 냄
 *
 * 그것마저 애매하면 null 을 돌려 지도 버튼을 퀘스트 이름 검색으로 대신합니다.
 */
export type PlaceSource = 'location_name' | 'place' | 'description' | 'stamp' | 'title';

export interface QuestPlace {
  name: string;
  source: PlaceSource;
}

export const PLACE_SOURCE_LABEL: Record<PlaceSource, string> = {
  location_name: '퀘스트에 등록된 장소',
  place: '퀘스트에 등록된 장소',
  description: '퀘스트 안내에 적힌 장소',
  stamp: '스탬프 기준 장소',
  title: '퀘스트 이름 기준',
};

const PIN_PATTERN = /(?:📍|🗺️|🏁)\s*([^\n]{2,60})/;
const LABEL_PATTERN =
  /(?:^|\n)\s*(?:장소|위치|주소|집결지|목적지|도착지|만남의?\s*장소)\s*[:：]?\s*([^\n]{2,60})/;
const NOISE_IN_PLACE = /(입니다|에서\s*만나|확인하세요|참고|비공개)/;

/**
 * 제목에서 떼어낼 행동 서술 (v1.3.9)
 *   '천왕봉 등반하기' → '천왕봉'
 *   '슬도 등대와 사진찍기' → '슬도 등대'
 *   '대왕암공원 출렁다리 중간에서 사진찍기' → '대왕암공원 출렁다리'
 */
const TITLE_ACTION_PATTERNS: RegExp[] = [
  /\s*(?:와|과|이랑|랑)\s*(?:함께\s*)?사진\s*찍기\s*$/,
  /\s*(?:중간|정문|입구|앞|뒤|옆|위|안)\s*에서\s*사진\s*찍기\s*$/,
  /\s*에서\s*사진\s*찍기\s*$/,
  /\s*사진\s*찍기\s*$/,
  // '…에서 ○○ 먹기' → '…' (장소만 남김)
  /\s*에서\s+\S.*?(?:먹기|먹어\s*보기|마시기)\s*$/,
  /\s*(?:먹기|먹어\s*보기|마시기)\s*$/,
  /\s*(?:등반하기|등반|가보기|가기|방문하기|방문|다녀오기|관람하기|관람|구경하기|체험하기|타보기|타기|소원\s*빌고\s*오기|느끼기|일주하기|출발하기|도착하기|인증하기|완주하기)\s*$/,
  /\s*(?:중간|정문|입구|앞|뒤|옆|위)\s*에서\s*$/,
];

/** 예전 방식(문장 끝 명사형) 호환 */
const TITLE_NOISE = ['방문 인증', '방문인증', '방문', '인증샷', '인증', '탐방', '야간 라이딩', '라이딩', '완주', '순례', '스팟', '챌린지', '미션'];

const GENERIC_WORDS = /(스탬프|완주|그랜드슬램|누적|보너스|업적|이벤트|퀘스트|라이더\s*성지)/;

function tidy(raw: string): string {
  return raw
    .replace(/^[\s\-–—•·:|]+/, '')
    .replace(/[\s,;:·|~]+$/, '')
    .replace(/\s*(입니다|입니다만)$/, '')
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
  let guard = 0;
  while (changed && out.length > 2 && guard < 6) {
    guard += 1;
    changed = false;
    for (const pattern of TITLE_ACTION_PATTERNS) {
      if (pattern.test(out)) {
        const next = tidy(out.replace(pattern, ''));
        if (next.length >= 2 && next !== out) {
          out = next;
          changed = true;
          break;
        }
      }
    }
    if (!changed) {
      for (const noise of TITLE_NOISE) {
        if (out.length > noise.length + 1 && out.endsWith(noise)) {
          out = tidy(out.slice(0, out.length - noise.length));
          changed = true;
          break;
        }
      }
    }
  }
  if (out.length < 2 || GENERIC_WORDS.test(out)) return null;
  return out;
}

type QuestPlaceInput = Pick<Quest, 'title' | 'description'> & {
  location_name?: string | null;
  place?: string | null;
  stamp?: { name?: string | null } | null;
};

export function questPlace(quest: QuestPlaceInput): QuestPlace | null {
  const pinned = (quest.location_name ?? '').trim();
  if (pinned.length >= 2) return { name: pinned.slice(0, 80), source: 'location_name' };

  const dbPlace = (quest.place ?? '').trim();
  if (dbPlace.length >= 2) return { name: dbPlace.slice(0, 80), source: 'place' };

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
export function questSearchQuery(quest: QuestPlaceInput): string {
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
