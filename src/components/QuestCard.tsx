'use client';

import Link from 'next/link';
import { Badge } from './ui';
import { ChevronRightIcon } from './icons';
import { ReviewActorLine } from './ReviewActorLine';
import { QUEST_TYPE_LABEL, type Quest, type Submission } from '@/lib/types';
import { ddayLabel, formatPoints } from '@/lib/utils';
import { questPlace } from '@/lib/place';
import { themeColor, withAlpha } from '@/lib/questIcon';
import { QuestIcon } from './QuestIcon';
import { DistanceBadge } from './GeoProvider';
import { useFavorites } from './FavoritesProvider';

export function QuestCard({
  quest,
  submission,
  muted = false,
  motoKm = null,
}: {
  quest: Quest;
  submission?: Submission | null;
  muted?: boolean;
  /** v1.4.0 · 이륜차 도로거리(km) — 없으면 직선거리 표시 */
  motoKm?: number | null;
}) {
  const { isFavorite, toggle } = useFavorites();
  const favorite = isFavorite(quest.id);
  const status = submission?.status;
  const dday = ddayLabel(quest.ends_at);
  const place = questPlace(quest);
  const rejected = status === 'rejected';

  const statusBadge = () => {
    if (status === 'approved') return <Badge tone="green">✓ 승인 완료</Badge>;
    if (status === 'pending') return <Badge tone="blue">검수 중</Badge>;
    if (status === 'rejected') return <Badge tone="red">반려 · 재제출</Badge>;
    if (status === 'revoked') return <Badge tone="gray">승인 취소</Badge>;
    if (quest.status === 'upcoming') return <Badge tone="purple">오픈 예정</Badge>;
    if (quest.status === 'ended' || quest.status === 'completed') return <Badge tone="gray">종료</Badge>;
    return <Badge tone="ember">참여 가능</Badge>;
  };

  return (
    <Link
      href={`/quests/${quest.id}`}
      className={`group relative block overflow-hidden rounded-2xl border p-4 transition ${
        rejected
          ? 'border-rose-500/40 bg-rose-500/[0.06] hover:border-rose-400/60'
          : muted
            ? 'border-white/[0.05] bg-charcoal-900/50'
            : 'border-white/[0.07] bg-charcoal-900/80 hover:border-ember-500/35 hover:bg-charcoal-850'
      }`}
    >
      {status === 'approved' ? (
        <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-emerald-500/10 blur-2xl" />
      ) : rejected ? (
        <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-rose-500/20 blur-2xl" />
      ) : (
        <div className="pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full bg-ember-500/10 opacity-0 blur-2xl transition group-hover:opacity-100" />
      )}

      <div className="relative flex items-start gap-3">
        {quest.stamp?.icon ? (
          <span
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl ${
              status === 'approved'
                ? 'bg-emerald-500/10'
                : rejected
                  ? 'bg-rose-500/15'
                  : 'bg-ember-500/10'
            }`}
          >
            {quest.stamp.icon}
          </span>
        ) : (
          <QuestIcon quest={quest} size={28} chip={44} radius={16} status={rejected ? 'rejected' : status === 'approved' ? 'approved' : 'default'} />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold tracking-wider text-steel">{QUEST_TYPE_LABEL[quest.type]}</span>
            {dday && quest.status === 'active' ? (
              <span className="text-[10px] font-extrabold text-rose-300">{dday}</span>
            ) : null}
          </div>
          <p className="mt-0.5 truncate text-[14px] font-bold text-white">{quest.title}</p>
          <p className="mt-1 line-clamp-1 text-[11.5px] text-steel">
            {quest.description ?? '사진 인증으로 참여할 수 있습니다.'}
          </p>

          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {statusBadge()}
            <span className="rounded-full border border-ember-500/20 bg-ember-500/10 px-2 py-0.5 text-[10.5px] font-extrabold text-ember-300">
              +{formatPoints(quest.points)}
            </span>
            {quest.region ? (
              <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/70">
                {quest.region}
                {quest.sub_region ? ` · ${quest.sub_region}` : ''}
              </span>
            ) : null}
            {quest.theme ? (
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                style={{
                  color: themeColor(quest.theme),
                  border: `1px solid ${withAlpha(themeColor(quest.theme), 0.3)}`,
                  backgroundColor: withAlpha(themeColor(quest.theme), 0.1),
                }}
              >
                {quest.theme}
              </span>
            ) : null}
            {place ? (
              <span className="max-w-[13rem] truncate rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/70">
                🗺️ {place.name}
              </span>
            ) : null}
            <DistanceBadge quest={quest} motoKm={motoKm} />
            {quest.stamp ? (
              <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-steel">
                스탬프 · {quest.stamp.name}
              </span>
            ) : null}
            {quest.max_submissions > 1 ? (
              <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-steel">
                최대 {quest.max_submissions}회
              </span>
            ) : null}
          </div>

          {rejected ? (
            <div className="mt-2 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1">
              <p className="line-clamp-1 text-[10.5px] font-semibold text-rose-200">
                반려 사유 · {submission?.reject_reason ?? '운영진 판단으로 반려되었습니다.'} — 눌러서 바로 재제출
              </p>
              {submission ? <ReviewActorLine submission={submission} tone="rose" showPreviousApprover={false} /> : null}
            </div>
          ) : null}
        </div>

        <div className="flex shrink-0 flex-col items-center gap-2">
          <button
            type="button"
            onClick={(event) => {
              // 카드 전체가 Link 라서 즐겨찾기 버튼은 이동을 막습니다.
              event.preventDefault();
              event.stopPropagation();
              void toggle(quest).catch(() => undefined);
            }}
            aria-label={favorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
            aria-pressed={favorite}
            className={`rounded-lg px-1 py-0.5 text-[16px] leading-none transition ${
              favorite ? 'text-amber-300' : 'text-steel/70 hover:text-amber-200'
            }`}
            title={favorite ? '즐겨찾기 해제 — 근접 알림 대상에서 뺍니다' : '즐겨찾기 — 1km 안에 들어오면 알려 드려요'}
          >
            {favorite ? '★' : '☆'}
          </button>
          <ChevronRightIcon className="h-4 w-4 text-steel transition group-hover:translate-x-0.5 group-hover:text-white" />
        </div>
      </div>
    </Link>
  );
}
