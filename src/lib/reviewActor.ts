import type { Submission } from './types';
import { formatReviewTime } from './utils';

/**
 * v1.3.8 · 검수 처리자 표시
 *
 * 승인/반려는 submissions.reviewed_by·reviewed_at, 승인 취소는 revoked_by·revoked_at 을 씁니다.
 * 화면에는 사유 아래칸에 `처리 · 닉네임 (@아이디) · MM.DD HH:mm` 형태로 보여 줍니다.
 */
export interface ReviewActorInfo {
  /** 화면 라벨 ('승인' | '반려' | '승인 취소') */
  action: string;
  nickname: string;
  username: string | null;
  at: string | null;
}

type ActorSubmission = Pick<
  Submission,
  'status' | 'reviewed_by' | 'reviewed_at' | 'revoked_by' | 'revoked_at' | 'reviewer' | 'revoker'
>;

/** 이 제출 건의 "지금 보이는 상태를 처리한 사람" 정보 */
export function reviewActorInfo(submission: ActorSubmission): ReviewActorInfo | null {
  if (submission.status === 'pending') return null;

  if (submission.status === 'revoked') {
    const actor = submission.revoker ?? null;
    const at = submission.revoked_at ?? submission.reviewed_at ?? null;
    if (!actor && !at) return null;
    return {
      action: '승인 취소',
      nickname: actor?.nickname?.trim() || '운영진',
      username: actor?.username ?? null,
      at,
    };
  }

  const actor = submission.reviewer ?? null;
  if (!actor && !submission.reviewed_at) return null;
  return {
    action: submission.status === 'rejected' ? '반려' : '승인',
    nickname: actor?.nickname?.trim() || '운영진',
    username: actor?.username ?? null,
    at: submission.reviewed_at ?? null,
  };
}

/** 승인 취소 건에서, 원래 승인한 사람이 취소한 사람과 다를 때만 함께 보여 줍니다. */
export function previousApproverInfo(submission: ActorSubmission): ReviewActorInfo | null {
  if (submission.status !== 'revoked') return null;
  if (!submission.reviewed_by || submission.reviewed_by === submission.revoked_by) return null;
  const actor = submission.reviewer ?? null;
  if (!actor && !submission.reviewed_at) return null;
  return {
    action: '승인',
    nickname: actor?.nickname?.trim() || '운영진',
    username: actor?.username ?? null,
    at: submission.reviewed_at ?? null,
  };
}

/** CSV·문장용 한 줄 텍스트 */
export function reviewActorText(submission: ActorSubmission): string {
  const actor = reviewActorInfo(submission);
  if (!actor) return '';
  return formatActorText(actor);
}

export function formatActorText(actor: ReviewActorInfo): string {
  const who = actor.username ? `${actor.nickname} (@${actor.username})` : actor.nickname;
  return actor.at ? `${actor.action} · ${who} · ${formatReviewTime(actor.at)}` : `${actor.action} · ${who}`;
}
