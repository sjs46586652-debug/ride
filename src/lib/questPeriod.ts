/**
 * v1.3.10 · 미션 기간(시작일·종료일) 계산 도우미
 *
 * - 퀘스트의 starts_at / ends_at 은 timestamptz(UTC 저장)이고,
 *   관리자는 "날짜"만 고르므로 한국 시간(Asia/Seoul) 하루 경계로 바꿔 저장합니다.
 *   · 시작일 → 그날 00:00:00 (+09:00)
 *   · 종료일 → 그날 23:59:59 (+09:00)
 * - 기기 시간대와 상관없이 같은 결과가 나오도록 UTC 오프셋(+9h)을 직접 계산합니다.
 * - 저장 전 미리보기 상태는 DB RPC(update_quest_period)와 같은 규칙을 씁니다.
 */

import type { QuestStatus } from './types';

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** ISO 시각 → 한국 시간 기준 YYYY-MM-DD (date input 값) */
export function kstDateInput(value: string | Date | null | undefined): string {
  if (!value) return '';
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const kst = new Date(date.getTime() + KST_OFFSET_MS);
  return `${kst.getUTCFullYear()}-${pad2(kst.getUTCMonth() + 1)}-${pad2(kst.getUTCDate())}`;
}

/** 오늘(한국 시간) YYYY-MM-DD */
export function kstTodayInput(now: Date = new Date()): string {
  return kstDateInput(now);
}

/** YYYY-MM-DD 형식이고 실제 달력에 있는 날짜인지 */
export function isValidDateInput(value: string): boolean {
  if (!DATE_RE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

/** YYYY-MM-DD → 그날 00:00:00 (한국 시간) ISO 문자열 */
export function kstDayStartIso(value: string): string {
  return new Date(`${value}T00:00:00+09:00`).toISOString();
}

/** YYYY-MM-DD → 그날 23:59:59 (한국 시간) ISO 문자열 */
export function kstDayEndIso(value: string): string {
  return new Date(`${value}T23:59:59+09:00`).toISOString();
}

/** 날짜에 일수 더하기 (YYYY-MM-DD 유지) */
export function addDaysToDateInput(value: string, days: number): string {
  const base = isValidDateInput(value) ? value : kstTodayInput();
  const [year, month, day] = base.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day));
  next.setUTCDate(next.getUTCDate() + days);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
}

/** 날짜에 개월 더하기 — 그 달에 없는 날짜면 말일로 맞춤 (2026-01-31 +1개월 → 2026-02-28) */
export function addMonthsToDateInput(value: string, months: number): string {
  const base = isValidDateInput(value) ? value : kstTodayInput();
  const [year, month, day] = base.split('-').map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  return `${target.getUTCFullYear()}-${pad2(target.getUTCMonth() + 1)}-${pad2(Math.min(day, lastDay))}`;
}

export type PeriodStatus = Extract<QuestStatus, 'upcoming' | 'active' | 'ended'>;

/**
 * 기간으로 본 미션 상태 미리보기 — DB update_quest_period 와 같은 규칙
 *  · 시작일이 미래 → upcoming (오픈 예정)
 *  · 종료일이 지남 → ended (종료)
 *  · 그 외 → active (진행 중)
 */
export function previewQuestStatus(
  startsAtIso: string | null,
  endsAtIso: string | null,
  now: Date = new Date()
): PeriodStatus {
  const starts = startsAtIso ? new Date(startsAtIso).getTime() : null;
  const ends = endsAtIso ? new Date(endsAtIso).getTime() : null;
  const current = now.getTime();
  if (starts !== null && !Number.isNaN(starts) && starts > current) return 'upcoming';
  if (ends !== null && !Number.isNaN(ends) && ends < current) return 'ended';
  return 'active';
}

/** "2026.12.05 ~ 2027.12.31" 처럼 보여 줄 짧은 기간 문구 */
export function periodRangeLabel(startsAtIso: string | null, endsAtIso: string | null): string {
  const starts = kstDateInput(startsAtIso);
  const ends = kstDateInput(endsAtIso);
  if (!starts && !ends) return '기간 제한 없음';
  if (!starts) return `즉시 ~ ${ends.replace(/-/g, '.')}`;
  if (!ends) return `${starts.replace(/-/g, '.')} ~ 마감 없음`;
  return `${starts.replace(/-/g, '.')} ~ ${ends.replace(/-/g, '.')}`;
}
