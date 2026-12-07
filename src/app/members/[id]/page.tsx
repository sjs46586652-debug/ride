'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Badge, EmptyState, ScreenLoader, SectionHeader } from '@/components/ui';
import { ChevronLeftIcon, LockIcon, ShieldIcon } from '@/components/icons';
import { MissionPhotoAccordion } from '@/components/MissionPhotoAccordion';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  ROLE_LABEL,
  TIER_LABEL,
  TIER_RING,
  TIER_TONE,
  type MemberProfileResult,
  type CompletedMission,
  type UserRole,
} from '@/lib/types';
import { formatDate, formatNumber, formatPoints, isAdmin } from '@/lib/utils';
import { TitleBadge } from '@/components/TitleBadge';
import { StreakBadge } from '@/components/StreakBadge';

export default function MemberProfilePage() {
  return (
    <RequireAuth>
      <MemberProfile />
    </RequireAuth>
  );
}

function MemberProfile() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { profile: me } = useAuth();
  const [data, setData] = useState<MemberProfileResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openMissionId, setOpenMissionId] = useState<string | null>(null);

  const memberId = params?.id;
  const isMe = memberId === me?.id;

  const load = useCallback(async () => {
    if (!memberId) return;
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data: result, error: rpcError } = await supabase.rpc('get_member_profile', {
        p_user_id: memberId,
      });
      if (rpcError) throw rpcError;
      setData(result as MemberProfileResult);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [memberId]);

  useEffect(() => {
    void load();
  }, [load]);

  // 댓글 알림 링크(/members/{id}?mission={submission_id})로 들어오면 그 미션을 펼칩니다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const target = new URLSearchParams(window.location.search).get('mission');
    if (target) setOpenMissionId(target);
  }, []);

  useEffect(() => {
    if (loading || !openMissionId || typeof window === 'undefined') return;
    const element = document.getElementById(`mission-${openMissionId}`);
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [loading, openMissionId]);

  if (loading) return <ScreenLoader label="프로필 불러오는 중…" />;

  if (error || !data) {
    return (
      <div className="space-y-4">
        <Link href="/ranking" className="inline-flex items-center gap-1 text-[11px] font-semibold text-steel hover:text-white">
          <ChevronLeftIcon className="h-3.5 w-3.5" /> 랭킹
        </Link>
        <EmptyState
          icon="🪪"
          title="프로필을 볼 수 없습니다"
          description={error ?? '회원 정보를 찾을 수 없습니다.'}
          action={
            <button type="button" onClick={() => router.back()} className="btn-ghost px-4 py-2 text-[12px]">
              돌아가기
            </button>
          }
        />
      </div>
    );
  }

  const person = data.profile;
  const stats = data.stats;
  const achievements = data.achievements ?? [];
  const visible = data.is_public;

  return (
    <div className="animate-fade-up space-y-5">
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => router.back()}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-steel hover:text-white"
        >
          <ChevronLeftIcon className="h-3.5 w-3.5" /> 돌아가기
        </button>
        {isMe ? (
          <Link href="/mypage" className="btn-ghost px-2.5 py-2 text-[11px]">
            프로필 수정
          </Link>
        ) : null}
      </div>

      <section className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 p-5 shadow-card">
        <div className="pointer-events-none absolute -right-14 -top-20 h-44 w-44 rounded-full bg-ember-500/15 blur-3xl" />
        <div className="relative flex items-center gap-4">
          <Avatar
            nickname={person.nickname}
            src={person.avatar_url}
            size={72}
            ring={isMe}
            zoomable={Boolean(person.avatar_url)}
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-lg font-extrabold text-white">{person.nickname}</p>
              <TitleBadge title={person.equipped_title} tone="gold" />
              {visible ? <StreakBadge weeks={stats?.week_streak} months={stats?.month_streak} size="xs" /> : null}
              {person.role ? (
                <Badge tone={person.role === 'member' ? 'gray' : 'ember'}>{ROLE_LABEL[person.role]}</Badge>
              ) : null}
              {isMe ? <Badge tone="green">나</Badge> : null}
              {!visible ? <Badge tone="gray">비공개</Badge> : null}
            </div>
            <p className="mt-1 truncate text-[11.5px] text-steel">
              🏍️ {person.bike_model || '기종 미등록'}
            </p>
            {person.created_at ? (
              <p className="mt-0.5 text-[10.5px] text-steel/70">가입 {formatDate(person.created_at)}</p>
            ) : null}
          </div>
        </div>

        {visible ? (
          <div className="relative mt-4 grid grid-cols-4 gap-2">
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
              <p className="text-[10px] text-steel">랭킹</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-white">
                {stats?.rank_no ? `${stats.rank_no}위` : '-'}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
              <p className="text-[10px] text-steel">누적 포인트</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-ember-300">
                {formatPoints(person.points ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
              <p className="text-[10px] text-steel">스탬프</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-white">{formatNumber(stats?.stamp_count ?? 0)}</p>
            </div>
            <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-2 py-2.5 text-center">
              <p className="text-[10px] text-steel">완료 퀘스트</p>
              <p className="mt-0.5 text-[14px] font-extrabold text-white">{formatNumber(stats?.quest_count ?? 0)}</p>
            </div>
          </div>
        ) : null}
      </section>

      {!visible ? (
        <div className="flex flex-col items-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.05] text-steel">
            <LockIcon className="h-5 w-5" />
          </span>
          <p className="mt-3 text-[13px] font-bold text-white/90">비공개 프로필입니다</p>
          <p className="mt-1 max-w-xs text-[11.5px] leading-relaxed text-steel">
            이 회원은 프로필 공개 범위를 비공개로 설정했습니다. 닉네임과 프로필 사진만 볼 수 있습니다.
          </p>
        </div>
      ) : (
        <>
          <MissionHistorySection
            personName={isMe ? '내' : person.nickname}
            missions={data.completed_missions}
            viewerIsSelf={Boolean(isMe)}
            meId={me?.id ?? ''}
            meRole={me?.role ?? 'member'}
            openMissionId={openMissionId}
          />

          <section>
            <SectionHeader
              title="보유 업적"
              subtitle={`${achievements.length}개 · 등급별 배지`}
              action={
                isMe ? (
                  <Link href="/achievements" className="text-[11px] font-semibold text-steel hover:text-white">
                    전체 보기 →
                  </Link>
                ) : null
              }
            />
            {achievements.length === 0 ? (
              <div className="card px-4 py-6 text-center text-[11.5px] text-steel">
                아직 달성한 업적이 없습니다.
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {achievements.map((item) => (
                  <div
                    key={item.code}
                    className={`flex flex-col items-center rounded-2xl border bg-gradient-to-b from-white/[0.03] to-transparent px-2 py-3 text-center ${TIER_RING[item.tier]}`}
                  >
                    <span className="flex h-11 w-11 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-charcoal-950/40 text-xl">
                      {item.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={item.image_url} alt={item.title} className="h-full w-full object-cover" />
                      ) : (
                        item.icon
                      )}
                    </span>
                    <p className="mt-1.5 line-clamp-2 w-full text-[10.5px] font-bold text-white/90">{item.title}</p>
                    <span className="mt-1">
                      <Badge tone={TIER_TONE[item.tier]}>{TIER_LABEL[item.tier]}</Badge>
                    </span>
                    <p className="mt-1 text-[8.5px] text-steel">{formatDate(item.awarded_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="grid grid-cols-2 gap-2 pb-2">
            <Link href="/ranking" className="card-pad text-center transition hover:border-ember-500/30">
              <p className="text-[11px] font-bold text-white">🏁 랭킹에서 비교</p>
              <p className="mt-0.5 text-[10px] text-steel">위·아래 회원과 점수 차 확인</p>
            </Link>
            <Link href="/feed" className="card-pad text-center transition hover:border-ember-500/30">
              <p className="text-[11px] font-bold text-white">📸 활동 피드</p>
              <p className="mt-0.5 text-[10px] text-steel">최근 라이딩 보기</p>
            </Link>
          </section>
        </>
      )}

      {isAdmin(me?.role) && !isMe ? (
        <Link href="/admin" className="btn-ghost w-full text-[11.5px]">
          <ShieldIcon className="h-4 w-4" /> 관리자 콘솔에서 이 회원 관리
        </Link>
      ) : null}

      <p className="pb-2 text-center text-[10px] leading-relaxed text-steel/70">
        프로필 공개 범위는 마이페이지에서 언제든 바꿀 수 있습니다
      </p>
    </div>
  );
}

/** 완료한 미션 · 획득 점수 — 날짜/시간 · 미션 이름 · +몇 P */
function MissionHistorySection({
  personName,
  missions,
  viewerIsSelf,
  meId,
  meRole,
  openMissionId,
}: {
  personName: string;
  missions?: CompletedMission[];
  viewerIsSelf: boolean;
  meId: string;
  meRole: UserRole;
  openMissionId: string | null;
}) {
  const list = missions ?? [];
  const total = list.reduce((sum, mission) => sum + Number(mission.points_earned ?? 0), 0);

  return (
    <section>
      <SectionHeader
        title="완료한 미션 · 획득 점수"
        subtitle={
          missions === undefined
            ? '미션 내역을 준비 중입니다'
            : `${list.length}건 · 합계 ${formatPoints(total)} · 미션을 누르면 인증 사진이 열립니다`
        }
        action={
          viewerIsSelf ? (
            <Link href="/quests" className="text-[11px] font-semibold text-steel hover:text-white">
              퀘스트 →
            </Link>
          ) : null
        }
      />

      {missions === undefined ? (
        <div className="card px-4 py-5 text-center text-[11.5px] leading-relaxed text-steel">
          미션 내역은 운영진이 DB 업데이트를 적용하면 표시됩니다.
        </div>
      ) : list.length === 0 ? (
        <div className="card px-4 py-5 text-center text-[11.5px] text-steel">
          {viewerIsSelf ? '아직 완료한 미션이 없습니다. 퀘스트에 참여하면 여기에 쌓입니다.' : `${personName} 님이 아직 완료한 미션이 없습니다.`}
        </div>
      ) : (
        <div className="card divide-y divide-white/[0.05] overflow-hidden p-0">
          {list.map((mission) => (
            <MissionPhotoAccordion
              key={mission.submission_id}
              mission={mission}
              viewerIsSelf={viewerIsSelf}
              meId={meId}
              meRole={meRole}
              defaultOpen={openMissionId === mission.submission_id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
