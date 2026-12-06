'use client';

import type { StreakInfo } from '@/lib/types';
import { cn } from '@/lib/utils';

/**
 * 연속 인증 스트릭 배지 (v1.3.0 · 14번)
 *   🔥 3주 연속  /  🔥 2달 연속
 * 0 이면 아무 것도 그리지 않습니다.
 */
export function StreakBadge({
  weeks = 0,
  months = 0,
  showMonths = false,
  className,
  size = 'sm',
}: {
  weeks?: number | null;
  months?: number | null;
  showMonths?: boolean;
  className?: string;
  size?: 'xs' | 'sm';
}) {
  const week = Number(weeks ?? 0);
  const month = Number(months ?? 0);
  if (week <= 0 && (!showMonths || month <= 0)) return null;

  const parts: string[] = [];
  if (week > 0) parts.push(`${week}주 연속`);
  if (showMonths && month > 0) parts.push(`${month}달 연속`);

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-full border border-ember-500/40 bg-ember-500/15 font-extrabold text-ember-300',
        size === 'xs' ? 'px-1.5 py-0 text-[9px] leading-4' : 'px-2 py-0.5 text-[10px] leading-4',
        className
      )}
      title={
        week > 0
          ? `🔥 ${week}주 연속 라이딩 인증${month > 0 ? ` · ${month}달 연속` : ''}`
          : `🔥 ${month}달 연속 라이딩 인증`
      }
    >
      🔥 {parts.join(' · ')}
    </span>
  );
}

export function streakText(streak?: StreakInfo | null): string | null {
  if (!streak) return null;
  if (streak.week_streak <= 0) return null;
  return `🔥 ${streak.week_streak}주 연속`;
}
