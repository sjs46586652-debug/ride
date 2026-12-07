'use client';

import { formatReviewTime } from '@/lib/utils';
import { cn } from '@/lib/utils';
import { previousApproverInfo, reviewActorInfo } from '@/lib/reviewActor';
import type { Submission } from '@/lib/types';

/**
 * v1.3.8 · 사유 아래칸에 붙는 "누가 · 언제 처리했는지" 한 줄.
 * 사유 상자 안(rose)과 일반 카드(muted) 두 가지 톤을 씁니다.
 */
export function ReviewActorLine({
  submission,
  tone = 'muted',
  className,
  showPreviousApprover = true,
}: {
  submission: Pick<
    Submission,
    'status' | 'reviewed_by' | 'reviewed_at' | 'revoked_by' | 'revoked_at' | 'reviewer' | 'revoker'
  >;
  tone?: 'muted' | 'rose';
  className?: string;
  showPreviousApprover?: boolean;
}) {
  const actor = reviewActorInfo(submission);
  if (!actor) return null;
  const before = showPreviousApprover ? previousApproverInfo(submission) : null;

  const base = tone === 'rose' ? 'text-rose-200/65' : 'text-steel';
  const strong = tone === 'rose' ? 'text-rose-50/90' : 'text-white/80';

  return (
    <div className={cn('leading-relaxed', className)}>
      <p className={cn('text-[10px]', base)}>
        <span aria-hidden>🖊️</span> {actor.action} ·{' '}
        <span className={cn('font-semibold', strong)}>{actor.nickname}</span>
        {actor.username ? <span> (@{actor.username})</span> : null}
        {actor.at ? <span> · {formatReviewTime(actor.at)}</span> : null}
      </p>
      {before ? (
        <p className={cn('text-[9.5px]', base, 'opacity-80')}>
          {before.action} · {before.nickname}
          {before.username ? ` (@${before.username})` : ''}
          {before.at ? ` · ${formatReviewTime(before.at)}` : ''}
        </p>
      ) : null}
    </div>
  );
}
