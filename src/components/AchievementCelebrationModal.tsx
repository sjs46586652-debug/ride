'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import { cn } from '@/lib/utils';
import { TIER_LABEL, TIER_RING, type AchievementTier } from '@/lib/types';

export interface CelebrationAchievement {
  key: string;
  id: string;
  code: string;
  title: string;
  description: string | null;
  icon: string;
  tier: AchievementTier;
  points_reward: number;
  image_url: string | null;
}

/**
 * 업적 달성 축하 팝업 — 조건을 채우면 서버(grant_achievements)가 지급하고,
 * 앱은 아직 보지 않은 업적을 이 팝업으로 한 번씩 보여줍니다.
 */
export function AchievementCelebrationModal({
  achievement,
  onClose,
}: {
  achievement: CelebrationAchievement;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center px-5">
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label={`업적 달성: ${achievement.title}`}
        className="relative w-full max-w-sm animate-fade-up overflow-hidden rounded-3xl border border-ember-500/30 bg-charcoal-900 px-6 pb-6 pt-8 text-center shadow-2xl"
      >
        <div className="pointer-events-none absolute -left-16 -top-20 h-56 w-56 rounded-full bg-ember-500/25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -right-16 h-56 w-56 rounded-full bg-violet-500/20 blur-3xl" />

        <div className="relative">
          <p className="text-[11px] font-extrabold tracking-[0.28em] text-ember-400">ACHIEVEMENT UNLOCKED</p>
          <p className="mt-1 text-[13px] font-bold text-white/80">업적 달성!</p>

          <div className="relative mx-auto mt-5 flex h-28 w-28 items-center justify-center">
            <span className="absolute inset-0 animate-ping rounded-full bg-ember-500/10" />
            <span className="absolute inset-2 rounded-full border border-ember-500/25" />
            <span
              className={cn(
                'relative flex h-24 w-24 items-center justify-center rounded-full border bg-gradient-to-br text-5xl',
                TIER_RING[achievement.tier]
              )}
            >
              {achievement.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={achievement.image_url}
                  alt={achievement.title}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                achievement.icon
              )}
            </span>
          </div>

          <h2 className="mt-4 text-xl font-extrabold tracking-tight text-white">{achievement.title}</h2>
          <p className="mt-1 text-[11px] font-bold text-ember-300">
            {TIER_LABEL[achievement.tier]} 등급
          </p>
          {achievement.description ? (
            <p className="mt-2 text-[12.5px] leading-relaxed text-steel">{achievement.description}</p>
          ) : null}

          {achievement.points_reward > 0 ? (
            <p className="mt-3 inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-[11.5px] font-extrabold text-emerald-300">
              +{achievement.points_reward.toLocaleString('ko-KR')}P 지급
            </p>
          ) : null}

          <div className="mt-6 space-y-2">
            <button type="button" onClick={onClose} className="btn-primary w-full">
              확인
            </button>
            <Link
              href="/achievements"
              onClick={onClose}
              className="block text-[11.5px] font-semibold text-steel transition hover:text-white"
            >
              내 업적 컬렉션 보기 →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
