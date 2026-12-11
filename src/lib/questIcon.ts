/**
 * 퀘스트 카드 아이콘 (v1.3.12)
 *
 * - `quests.icon_key` 가 있으면 그 아이콘, 없으면 테마 기본 아이콘을 씁니다.
 * - 아이콘 파일은 public/quest-icons/<key>.png (256px 투명 PNG, 23종) — 앱(assets/quest-icons)과 같은 파일입니다.
 * - 색은 테마 5색. 아이콘 자체도 테마색으로 그려져 있어 칩 배경만 같은 색 14%로 깔아 줍니다.
 */

export const QUEST_ICON_KEYS = [
  'peak',
  'coast',
  'bridge',
  'tower',
  'nightsky',
  'historic',
  'cave',
  'rail',
  'temple',
  'spa',
  'ride',
  'museum',
  'nature',
  'bowl',
  'bakery',
  'fruit',
  'basket',
  'market',
  'seafood',
  'coffee',
  'ridercafe',
  'moto',
  'photo',
] as const;

export type QuestIconKey = (typeof QUEST_ICON_KEYS)[number];

/** 관리자 아이콘 선택에 보여 줄 이름 */
export const QUEST_ICON_LABEL: Record<QuestIconKey, string> = {
  peak: '산·봉·폭포',
  coast: '해안·등대·섬',
  bridge: '다리·철교·댐',
  tower: '타워·전망대',
  nightsky: '밤하늘·천문대',
  historic: '성·생가·전통마을',
  cave: '동굴·빙혈',
  rail: '철길·해변열차',
  temple: '사찰·기도',
  spa: '온천·찜질',
  ride: '놀이공원·케이블카',
  museum: '박물관·기념관',
  nature: '수목원·정원·목장',
  bowl: '한 그릇 음식',
  bakery: '빵·디저트',
  fruit: '과일',
  basket: '특산물·약재',
  market: '시장·장터',
  seafood: '해산물',
  coffee: '카페',
  ridercafe: '라이더 카페',
  moto: '바이크·라이딩',
  photo: '사진 인증 미션',
};

/** 테마별 기본 아이콘 */
export const THEME_ICON: Record<string, QuestIconKey> = {
  '명소·전망': 'peak',
  '맛집·먹거리': 'bowl',
  카페: 'coffee',
  '체험·사찰': 'temple',
  라이딩: 'moto',
};

/** 테마 색 (아이콘 색과 동일) */
export const THEME_COLOR: Record<string, string> = {
  '명소·전망': '#60A5FA',
  '맛집·먹거리': '#FB7185',
  카페: '#FBBF24',
  '체험·사찰': '#34D399',
  라이딩: '#F97316',
};

/** 테마를 모를 때(지정 안 됨·새 테마) 쓰는 기본색 = 브랜드 오렌지 */
export const DEFAULT_ICON_COLOR = '#F97316';
const DEFAULT_ICON_KEY: QuestIconKey = 'peak';

export function isQuestIconKey(value?: string | null): value is QuestIconKey {
  return Boolean(value && (QUEST_ICON_KEYS as readonly string[]).includes(value));
}

/** 카드에 그릴 아이콘 키 — icon_key → 테마 기본 → peak */
export function questIconKey(quest: { theme?: string | null; icon_key?: string | null } | null | undefined): QuestIconKey {
  if (!quest) return DEFAULT_ICON_KEY;
  if (isQuestIconKey(quest.icon_key)) return quest.icon_key;
  const byTheme = quest.theme ? THEME_ICON[quest.theme] : undefined;
  return byTheme ?? DEFAULT_ICON_KEY;
}

/** public 경로 */
export function questIconSrc(key: QuestIconKey | string): string {
  return `/quest-icons/${key}.png`;
}

export function questIconSrcOf(quest: { theme?: string | null; icon_key?: string | null } | null | undefined): string {
  return questIconSrc(questIconKey(quest));
}

/**
 * icon_key 가 그 테마의 기본 아이콘과 같은지 — 관리자 화면에서 "테마 기본" 표시용.
 * (NULL 이면 항상 테마 기본)
 */
export function isThemeDefaultIcon(quest: { theme?: string | null; icon_key?: string | null }): boolean {
  if (!quest.icon_key) return true;
  return quest.theme ? THEME_ICON[quest.theme] === quest.icon_key : false;
}

/** 테마 색 — 모르는 테마면 기본 오렌지 */
export function themeColor(theme?: string | null): string {
  return (theme && THEME_COLOR[theme]) || DEFAULT_ICON_COLOR;
}

/** hex(#RRGGBB) → rgba 문자열 (칩 배경 14%, 테두리 30% 등) */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
