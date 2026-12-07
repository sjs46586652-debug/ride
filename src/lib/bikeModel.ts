/**
 * 바이크 제조사 / 기종 분리 (v1.3.5)
 *
 * DB 는 그대로 `profiles.bike_model` 한 칸을 쓰고, 저장 형식만 "제조사 / 기종" 으로 통일합니다.
 *   - 예: make '스즈키', model '하야부사'  →  "스즈키 / 하야부사"
 *   - 제조사만 있으면 "스즈키", 기종만 있으면 "하야부사"
 * 예전에 "YAMAHA R3", "혼다 CB500X" 처럼 한 칸으로 저장된 값은 열 때 최대한 나눠서 채웁니다.
 * 나눌 수 없으면 기존 값을 기종 칸에 그대로 넣어 값이 사라지지 않게 합니다.
 */

/** 빠른 선택 칩에 보이는 제조사 (순서 = 화면 순서) */
export const BIKE_MAKES = [
  '혼다',
  '야마하',
  '스즈키',
  '가와사키',
  'BMW',
  '두카티',
  '트라이엄프',
  '할리데이비슨',
  'KTM',
  '베스파',
] as const;

export type BikeMake = (typeof BIKE_MAKES)[number];

export const BIKE_MAKE_DIRECT = '직접 입력';

/** 칩에 없는 제조사(직접 입력) 인지 */
export function isCustomMake(make: string): boolean {
  const value = make.trim();
  return value.length > 0 && !(BIKE_MAKES as readonly string[]).includes(value);
}

/** 영문·다른 표기를 칩 이름으로 맞춰 줍니다. (모르는 이름은 그대로) */
const MAKE_ALIASES: Record<string, string> = {
  혼다: '혼다',
  honda: '혼다',
  야마하: '야마하',
  yamaha: '야마하',
  스즈키: '스즈키',
  suzuki: '스즈키',
  가와사키: '가와사키',
  카와사키: '가와사키',
  kawasaki: '가와사키',
  bmw: 'BMW',
  두카티: '두카티',
  ducati: '두카티',
  트라이엄프: '트라이엄프',
  triumph: '트라이엄프',
  할리데이비슨: '할리데이비슨',
  할리: '할리데이비슨',
  harley: '할리데이비슨',
  'harley-davidson': '할리데이비슨',
  'harley davidson': '할리데이비슨',
  ktm: 'KTM',
  베스파: '베스파',
  vespa: '베스파',
};

function canonicalMake(value: string): string {
  const key = value.trim().toLowerCase();
  return MAKE_ALIASES[key] ?? value.trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** 별칭이 긴 것부터 검사해서 "harley davidson" 이 "harley" 보다 먼저 잡히게 */
const MAKE_PREFIXES = Object.entries(MAKE_ALIASES)
  .map(([alias, label]) => ({ alias, label }))
  .sort((a, b) => b.alias.length - a.alias.length);

export interface BikeModelParts {
  make: string;
  model: string;
}

/**
 * 저장된 한 칸 값을 제조사 / 기종으로 나눕니다.
 * " / " 가 있으면 그 기준, 없으면 브랜드 이름으로 시작하는지 보고 나머지를 기종으로 씁니다.
 */
export function splitBikeModel(raw: string | null | undefined): BikeModelParts {
  const value = (raw ?? '').trim();
  if (!value) return { make: '', model: '' };

  // 1) "제조사 / 기종" (슬래시 앞뒤 공백은 있어도 없어도 허용)
  const slash = value.match(/^(.*?)\s*\/\s*(.*)$/);
  if (slash) {
    const left = slash[1].trim();
    const right = slash[2].trim();
    if (left && right) return { make: canonicalMake(left), model: right };
    if (left) return { make: canonicalMake(left), model: '' };
    if (right) return { make: '', model: right };
  }

  // 2) "YAMAHA R3", "혼다 CB500X" 처럼 브랜드로 시작하는 한 칸 값
  for (const { alias, label } of MAKE_PREFIXES) {
    const match = value.match(new RegExp(`^${escapeRegExp(alias)}(?:\\s+|$)`, 'i'));
    if (match) {
      const rest = value.slice(match[0].length).trim();
      return { make: label, model: rest };
    }
  }

  // 3) 브랜드를 모르면 기존 값을 기종 칸에 그대로 (값 보존)
  return { make: '', model: value };
}

/** 두 칸을 DB 저장 형식 "제조사 / 기종" 으로 합칩니다. 둘 다 비면 null */
export function joinBikeModel(make: string, model: string): string | null {
  const safeMake = make.replace(/\s*\/\s*/g, ' ').trim();
  const safeModel = model.trim();
  if (safeMake && safeModel) return `${safeMake} / ${safeModel}`;
  return safeMake || safeModel || null;
}

/** 화면에 보여줄 때 쓰는 짧은 표기 (없으면 null) */
export function formatBikeModel(make: string, model: string): string | null {
  return joinBikeModel(make, model);
}
