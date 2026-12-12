'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { RidingTip } from '@/components/RidingTip';
import { Avatar, Badge, EmptyState, ProgressBar, ProgressRing, ScreenLoader, SectionHeader, StatCard } from '@/components/ui';
import { BellIcon, ChevronRightIcon, CrownIcon, FeedIcon, MedalIcon, RouteIcon, TrophyIcon } from '@/components/icons';
import { PatchNotesButton } from '@/components/PatchNotes';
import { GuideButton } from '@/components/AppGuide';
import { FeatureSearch } from '@/components/FeatureSearch';
import { ReviewActorLine } from '@/components/ReviewActorLine';
import { StreakBadge } from '@/components/StreakBadge';
import { TitleBadge } from '@/components/TitleBadge';
import { QuestIcon } from '@/components/QuestIcon';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  QUEST_TYPE_LABEL,
  type ActivityPost,
  type Notice,
  type Quest,
  type RankingRow,
  type RecentClear,
  type Season,
  type StreakInfo,
  type Submission,
  type UserStamp,
} from '@/lib/types';
import { ddayLabel, daysUntil, formatDate, formatNumber, formatPoints, percent, timeAgo } from '@/lib/utils';

export default function HomePage() {
  return (
    <RequireAuth>
      <Dashboard />
    </RequireAuth>
  );
}

interface DashData {
  season: Season | null;
  quests: Quest[];
  submissions: Submission[];
  stamps: UserStamp[];
  notices: Notice[];
  ranking: RankingRow[];
  posts: ActivityPost[];
  achievementCount: number;
  /** v1.4.1 · 최근 클리어 5건 (get_recent_clears RPC — 공개 필드만) */
  recentClears: RecentClear[];
}

function Dashboard() {
  const { profile } = useAuth();
  const [data, setData] = useState<DashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [streak, setStreak] = useState<StreakInfo | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const uid = profile.id;

      const [seasonRes, questsRes, submissionsRes, stampsRes, noticesRes, postsRes, achievementRes] = await Promise.all([
        supabase.from('seasons').select('*').eq('is_current', true).maybeSingle(),
        supabase.from('quests').select('*, stamp:stamps(*)').eq('is_public', true).order('sort_order', { ascending: true }),
        supabase
          .from('submissions')
          .select(
            'id, quest_id, status, reject_reason, created_at, reviewed_by, reviewed_at, revoked_by, revoked_at, quest:quests(id, title), reviewer:profiles!submissions_reviewed_by_fkey(id, nickname, username), revoker:profiles!submissions_revoked_by_fkey(id, nickname, username)'
          )
          .eq('user_id', uid)
          .order('created_at', { ascending: false }),
        supabase
          .from('user_stamps')
          .select('*, stamp:stamps(*)')
          .eq('user_id', uid)
          .order('acquired_at', { ascending: false })
          .limit(8),
        supabase
          .from('notices')
          .select('*')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(3),
        supabase
          .from('activity_posts')
          .select('*, profile:profiles!activity_posts_user_id_fkey(id, nickname, avatar_url, bike_model, equipped_title)')
          .order('created_at', { ascending: false })
          .limit(3),
        supabase.from('user_achievements').select('id', { count: 'exact', head: true }).eq('user_id', uid),
      ]);

      const season = (seasonRes.data as Season | null) ?? null;

      // v1.4.1 · 최근 클리어 5건 — 승인 회원 누구나 읽는 공개 요약(닉네임·미션·점수·시각)
      //   함수가 아직 없는 환경(DB 패치 전)에서는 조용히 빈 목록으로 둡니다.
      let recentClears: RecentClear[] = [];
      const clearsRes = await supabase.rpc('get_recent_clears', { p_limit: 5 });
      if (!clearsRes.error && Array.isArray(clearsRes.data)) {
        recentClears = clearsRes.data as RecentClear[];
      }

      const rankRes = await supabase.rpc('get_ranking_v2', { p_season_id: season?.id ?? null });

      let rankingRows = (rankRes.data ?? []) as RankingRow[];
      if (rankRes.error) {
        // v2 DB 미적용 환경 대체
        const legacy = await supabase.rpc('get_ranking', { p_season_id: season?.id ?? null });
        rankingRows = ((legacy.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
          rank_no: Number(row.rank_no ?? 0),
          dense_rank_no: Number(row.rank_no ?? 0),
          user_id: String(row.user_id ?? ''),
          nickname: String(row.nickname ?? ''),
          avatar_url: (row.avatar_url as string | null) ?? null,
          bike_model: (row.bike_model as string | null) ?? null,
          points: Number(row.points ?? 0),
          monthly_points: 0,
          stamp_count: Number(row.stamp_count ?? 0),
          quest_count: Number(row.quest_count ?? 0),
          prev_rank: null,
          rank_delta: null,
          is_new_entry: false,
          profile_public: true,
        })) as RankingRow[];
      }

      // 연속 인증 스트릭 (v1.3.0 · 14번)
      try {
        const { data: streakData, error: streakError } = await supabase.rpc('get_my_streak');
        if (!streakError && streakData) setStreak(streakData as StreakInfo);
      } catch {
        /* v1.3.0 DB 패치 전이면 조용히 생략 */
      }

      setData({
        season,
        quests: (questsRes.data ?? []) as Quest[],
        submissions: (submissionsRes.data ?? []) as unknown as Submission[],
        stamps: (stampsRes.data ?? []) as UserStamp[],
        notices: (noticesRes.data ?? []) as Notice[],
        ranking: rankingRows,
        posts: (postsRes.data ?? []) as unknown as ActivityPost[],
        achievementCount: achievementRes.count ?? 0,
        recentClears,
      });
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const derived = useMemo(() => {
    const quests = data?.quests ?? [];
    const submissions = data?.submissions ?? [];
    const activeQuests = quests.filter((q) => q.status === 'active');
    const approvedQuestIds = new Set(
      submissions.filter((s) => s.status === 'approved').map((s) => s.quest_id)
    );
    const weekly = quests.filter((q) => q.ends_at).sort((a, b) => (a.ends_at! < b.ends_at! ? -1 : 1));
    const closing = weekly.filter((q) => {
      const days = daysUntil(q.ends_at);
      return q.status === 'active' && days !== null && days <= 30 && !approvedQuestIds.has(q.id);
    });
    const myRank = data?.ranking.find((r) => r.user_id === profile?.id) ?? null;

    // 반려/검수중 상태 — 이미 승인되거나 다시 검수 중인 퀘스트의 옛 반려는 알리지 않습니다.
    const inProgressQuestIds = new Set(
      submissions.filter((s) => s.status === 'approved' || s.status === 'pending').map((s) => s.quest_id)
    );
    const pending = submissions.filter((s) => s.status === 'pending');
    const rejected = submissions.filter(
      (s) => s.status === 'rejected' && !inProgressQuestIds.has(s.quest_id)
    );

    const nextPhotoQuest =
      activeQuests.find(
        (q) =>
          !approvedQuestIds.has(q.id) &&
          q.type !== 'completion' &&
          q.type !== 'cumulative'
      ) ?? null;

    return {
      activeQuests,
      nextPhotoQuest,
      closing: closing.slice(0, 3),
      progress: percent(activeQuests.filter((q) => approvedQuestIds.has(q.id)).length, activeQuests.length),
      done: activeQuests.filter((q) => approvedQuestIds.has(q.id)).length,
      approvedQuestIds,
      myRank,
      pending,
      rejected,
      top3: (data?.ranking ?? []).slice(0, 3),
    };
  }, [data, profile?.id]);

  if (loading) return <ScreenLoader label="대시보드 불러오는 중…" />;

  const season = data?.season ?? null;
  const seasonDday = season ? daysUntil(season.end_date) : null;

  return (
    <div className="space-y-5 animate-fade-up">
      {/* ── 기능 검색 (v1.3.3) · 건의함·알림 설정·관리자 탭까지 바로 이동 ── */}
      <FeatureSearch variant="home" />

      {/* ── 패치노트 (홈 최상단 · 누르면 버전별 내역 모달) ── */}
      <PatchNotesButton />
      <GuideButton autoOpen />

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
      ) : null}

      {/* ── 반려 알림 배너 (원터치 재제출) ───────────────── */}
      {derived.rejected.length > 0 ? (
        <section className="relative overflow-hidden rounded-2xl border border-rose-500/40 bg-gradient-to-r from-rose-500/25 via-rose-500/10 to-charcoal-900 p-4 shadow-card">
          <div className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-rose-500/25 blur-2xl" />
          <div className="relative flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-lg">⚠️</span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-extrabold text-white">
                반려된 인증 {derived.rejected.length}건 — 사진만 바꿔 다시 올리면 됩니다
              </p>
              <p className="mt-0.5 truncate text-[11.5px] font-semibold text-rose-100/90">
                {derived.rejected[0].quest?.title ?? '제출한 인증'}
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-rose-200/80">
                사유 · {derived.rejected[0].reject_reason ?? '운영진 판단으로 반려되었습니다.'}
              </p>
              <ReviewActorLine submission={derived.rejected[0]} tone="rose" showPreviousApprover={false} className="mt-0.5" />
            </div>
          </div>
          <Link
            href={`/quests/${derived.rejected[0].quest_id}`}
            className="relative mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-rose-500 py-2.5 text-[12.5px] font-extrabold text-white transition active:scale-[0.99]"
          >
            바로 다시 제출하기 →
          </Link>
          {derived.rejected.length > 1 ? (
            <Link
              href="/mypage#submissions"
              className="relative mt-2 block text-center text-[10.5px] font-semibold text-rose-200/80 hover:text-rose-100"
            >
              나머지 {derived.rejected.length - 1}건 확인하기
            </Link>
          ) : null}
        </section>
      ) : null}

      {/* ── 검수 대기 현황 ─────────────────────────────── */}
      {derived.pending.length > 0 ? (
        <Link
          href="/mypage#submissions"
          className="flex items-center gap-3 rounded-2xl border border-sky-500/30 bg-sky-500/[0.08] px-4 py-3 transition active:scale-[0.99]"
        >
          <span className="relative flex h-2.5 w-2.5 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-sky-400 opacity-60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-sky-400" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-extrabold text-white">검수 대기 {derived.pending.length}건</p>
            <p className="mt-0.5 truncate text-[10.5px] text-sky-200/80">
              {derived.pending[0].quest?.title ?? '제출한 인증'} · 운영진 확인 후 포인트가 지급됩니다
            </p>
          </div>
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-sky-300/70" />
        </Link>
      ) : null}

      {/* ── 히어로 ─────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 p-5 shadow-card">
        <div className="pointer-events-none absolute -right-16 -top-24 h-52 w-52 rounded-full bg-ember-500/20 blur-3xl" />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-ember-500/50 to-transparent" />

        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">CURRENT SEASON</p>
            <h1 className="mt-1.5 truncate text-lg font-extrabold tracking-tight text-white">
              {season?.title ?? '진행 중인 시즌이 없습니다'}
            </h1>
            {season ? (
              <p className="mt-1 text-[11.5px] text-steel">
                {formatDate(season.start_date)} ~ {formatDate(season.end_date)}
                {seasonDday !== null ? (
                  <span className="ml-2 rounded-full border border-ember-500/25 bg-ember-500/10 px-2 py-0.5 text-[10px] font-bold text-ember-300">
                    {seasonDday >= 0 ? `${seasonDday}일 남음` : '시즌 종료'}
                  </span>
                ) : null}
              </p>
            ) : null}
          </div>
          <ProgressRing value={derived.progress} size={96} stroke={8} sublabel="달성률" />
        </div>

        <div className="relative mt-4 flex items-center gap-3 rounded-2xl border border-white/[0.06] bg-charcoal-950/50 p-3">
          <Avatar nickname={profile?.nickname} src={profile?.avatar_url} size={42} ring />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 truncate text-sm font-bold text-white">
              <span className="truncate">{profile?.nickname}</span>
              <TitleBadge title={profile?.equipped_title} tone="gold" />
              <StreakBadge weeks={streak?.week_streak} months={streak?.month_streak} size="xs" />
              <span className="shrink-0 text-[11px] font-medium text-steel">@{profile?.username}</span>
            </p>
            <p className="mt-0.5 truncate text-[11.5px] text-steel">
              🏍️ {profile?.bike_model || '기종 미등록'} · 퀘스트 {derived.done}/{derived.activeQuests.length} 완료
            </p>
          </div>
          <Link href="/quests" className="btn-primary shrink-0 px-3 py-2 text-[12px]">
            라이딩 시작
          </Link>
        </div>

        <div className="relative mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <p className="text-[10px] font-semibold text-steel">내 포인트</p>
            <p className="mt-0.5 text-[17px] font-extrabold text-ember-300">{formatPoints(profile?.points)}</p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <p className="text-[10px] font-semibold text-steel">내 랭킹</p>
            <p className="mt-0.5 text-[17px] font-extrabold text-white">
              {derived.myRank ? `${derived.myRank.rank_no}위` : '-'}
            </p>
          </div>
          <div className="rounded-xl border border-white/[0.06] bg-white/[0.03] px-3 py-2.5">
            <p className="text-[10px] font-semibold text-steel">보유 스탬프</p>
            <p className="mt-0.5 text-[17px] font-extrabold text-white">
              {derived.myRank ? `${derived.myRank.stamp_count}개` : `${data?.stamps.length ?? 0}개`}
            </p>
          </div>
        </div>
      </section>

      {/* ── 바로 사진 인증하기 ─────────────────────────── */}
      {/* ── v2 바로가기 (피드 · 명예의 전당 · 스탬프 도감) ── */}
      <section className="grid grid-cols-3 gap-2">
        <Link
          href="/feed"
          className="card-pad flex flex-col items-start gap-1.5 transition active:scale-[0.99] hover:border-ember-500/30"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/12 text-sky-300">
            <FeedIcon className="h-4 w-4" />
          </span>
          <p className="text-[11.5px] font-extrabold text-white">활동 피드</p>
          <p className="text-[9.5px] leading-tight text-steel">라이더들의 최근 라이딩</p>
        </Link>
        <Link
          href="/hall-of-fame"
          className="card-pad flex flex-col items-start gap-1.5 transition active:scale-[0.99] hover:border-amber-400/30"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-400/12 text-amber-300">
            <CrownIcon className="h-4 w-4" />
          </span>
          <p className="text-[11.5px] font-extrabold text-white">명예의 전당</p>
          <p className="text-[9.5px] leading-tight text-steel">역대 월간 우승자</p>
        </Link>
        <Link
          href="/stamps"
          className="card-pad flex flex-col items-start gap-1.5 transition active:scale-[0.99] hover:border-ember-500/30"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/12 text-emerald-300">
            <MedalIcon className="h-4 w-4" />
          </span>
          <p className="text-[11.5px] font-extrabold text-white">스탬프 도감</p>
          <p className="text-[9.5px] leading-tight text-steel">
            {formatNumber(derived.myRank?.stamp_count ?? data?.stamps.length ?? 0)}개 수집
          </p>
        </Link>
      </section>

      {/* ── 최근 클리어 (v1.4.1) — 스탬프 도감률 자리를 대신합니다 ── */}
      <section>
        <SectionHeader
          title="🏁 최근 클리어"
          subtitle="방금 미션을 깬 라이더 5명"
          action={
            <Link href="/feed" className="flex items-center text-[11px] font-semibold text-steel hover:text-white">
              전체 <ChevronRightIcon className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {data && data.recentClears.length > 0 ? (
          <div className="card divide-y divide-white/[0.05]">
            {data.recentClears.slice(0, 5).map((row) => (
              <Link
                key={row.submission_id}
                href={row.quest_id ? `/quests/${row.quest_id}` : '/quests'}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.02]"
              >
                <Avatar nickname={row.nickname} src={row.avatar_url} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] leading-relaxed text-white/85">
                    <span className="font-extrabold text-white">{row.nickname}</span>님이{' '}
                    <span className="font-extrabold text-ember-300">{row.quest_title ?? '미션'}</span> 미션을
                    클리어하였습니다!
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 truncate text-[10.5px] text-steel">
                    <span>{timeAgo(row.cleared_at)}</span>
                    {row.points_earned > 0 ? (
                      <span className="font-bold text-ember-300">+{formatPoints(row.points_earned)}</span>
                    ) : null}
                    <TitleBadge title={row.equipped_title} />
                  </p>
                </div>
                <span className="shrink-0 text-[15px]">🏁</span>
              </Link>
            ))}
          </div>
        ) : (
          <div className="card px-4 py-6 text-center text-[11.5px] text-steel">
            아직 클리어 소식이 없습니다. 첫 미션을 깨면 여기에 올라옵니다.
          </div>
        )}
      </section>

      <Link
        href={derived.nextPhotoQuest ? `/quests/${derived.nextPhotoQuest.id}` : '/quests'}
        className="flex items-center justify-between gap-3 rounded-2xl border border-ember-500/40 bg-gradient-to-r from-ember-500/20 via-ember-500/10 to-charcoal-900 px-4 py-3.5 shadow-card transition active:scale-[0.99]"
      >
        <div className="min-w-0">
          <p className="text-[13.5px] font-extrabold text-white">📸 바로 사진 인증하기</p>
          <p className="mt-0.5 truncate text-[11.5px] text-ember-200/90">
            {derived.nextPhotoQuest
              ? `추천: ${derived.nextPhotoQuest.title} (+${derived.nextPhotoQuest.points}P)`
              : '진행 중인 퀘스트 목록에서 인증할 코스를 골라보세요'}
          </p>
        </div>
        <span className="shrink-0 rounded-xl bg-ember-500 px-3.5 py-2 text-[12px] font-extrabold text-charcoal-950">
          인증하기
        </span>
      </Link>

      {/* ── 마감 임박 ──────────────────────────────────── */}
      {derived.closing.length > 0 ? (
        <section>
          <SectionHeader
            title="⏰ 마감 임박 퀘스트"
            subtitle="30일 안에 끝나는 퀘스트부터 정복하세요"
            action={
              <Link href="/quests" className="flex items-center text-[11px] font-semibold text-steel hover:text-white">
                전체 <ChevronRightIcon className="h-3.5 w-3.5" />
              </Link>
            }
          />
          <div className="grid gap-2">
            {derived.closing.map((quest) => {
              const dday = ddayLabel(quest.ends_at);
              return (
                <Link
                  key={quest.id}
                  href={`/quests/${quest.id}`}
                  className="card card-hover flex items-center gap-3 p-3.5"
                >
                  <QuestIcon quest={quest} size={24} chip={40} radius={12} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13.5px] font-bold text-white">{quest.title}</p>
                    <p className="mt-0.5 text-[11px] text-steel">
                      {QUEST_TYPE_LABEL[quest.type]} · {formatPoints(quest.points)}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10.5px] font-extrabold text-rose-300">
                    {dday}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* ── 퀘스트 달성률 ─────────────────────────────── */}
      <section className="card-pad">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[13px] font-bold text-white">시즌 퀘스트 달성률</p>
            <p className="mt-0.5 text-[11px] text-steel">
              {derived.done}개 완료 / 전체 {derived.activeQuests.length}개
            </p>
          </div>
          <span className="text-2xl font-extrabold text-ember-400">{derived.progress}%</span>
        </div>
        <ProgressBar value={derived.progress} className="mt-3" />

        <div className="mt-4 grid grid-cols-2 gap-2">
          {derived.activeQuests.slice(0, 4).map((quest) => {
            const approved = derived.approvedQuestIds.has(quest.id);
            return (
              <Link
                key={quest.id}
                href={`/quests/${quest.id}`}
                className="rounded-xl border border-white/[0.06] bg-charcoal-950/40 px-3 py-2.5 transition hover:border-ember-500/30"
              >
                <div className="flex items-center gap-1.5">
                  <QuestIcon quest={quest} size={15} chip={0} />
                  <span className={`truncate text-[11.5px] font-semibold ${approved ? 'text-steel line-through' : 'text-white/90'}`}>
                    {quest.title}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between">
                  <span className="text-[10px] text-steel">{formatPoints(quest.points)}</span>
                  {approved ? (
                    <Badge tone="green">완료</Badge>
                  ) : (
                    <span className="text-[10px] text-ember-400">도전</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
        {derived.activeQuests.length === 0 ? (
          <div className="mt-3">
            <EmptyState icon="🗺️" title="진행 중인 퀘스트가 없습니다" description="운영진이 새 시즌을 열면 여기에 표시됩니다." />
          </div>
        ) : null}
      </section>

      {/* ── 최근 스탬프 ───────────────────────────────── */}
      <section>
        <SectionHeader
          title="내 스탬프"
          subtitle="최근 획득한 스탬프"
          action={
            <Link href="/stamps" className="flex items-center text-[11px] font-semibold text-steel hover:text-white">
              도감 <ChevronRightIcon className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {data && data.stamps.length > 0 ? (
          <div className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {data.stamps.map((item) => (
              <div
                key={item.id}
                className="flex w-[86px] shrink-0 flex-col items-center rounded-2xl border border-ember-500/20 bg-gradient-to-b from-ember-500/10 to-transparent px-2 py-3"
              >
                <span className="text-2xl">{item.stamp?.icon ?? '🏍️'}</span>
                <span className="mt-1.5 line-clamp-1 text-[10.5px] font-bold text-white/90">{item.stamp?.name}</span>
                <span className="mt-0.5 text-[9px] text-steel">{formatDate(item.acquired_at)}</span>
              </div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="🎫"
            title="아직 스탬프가 없습니다"
            description="첫 퀘스트를 인증하면 스탬프가 도감에 쌓입니다."
            action={
              <Link href="/quests" className="btn-primary px-4 py-2 text-[12px]">
                퀘스트 보러 가기
              </Link>
            }
          />
        )}
      </section>

      {/* ── 랭킹 미리보기 ─────────────────────────────── */}
      <section>
        <SectionHeader
          title="이번 시즌 랭킹"
          subtitle="상위 3명의 라이더"
          action={
            <Link href="/ranking" className="flex items-center text-[11px] font-semibold text-steel hover:text-white">
              전체 <ChevronRightIcon className="h-3.5 w-3.5" />
            </Link>
          }
        />
        <div className="card divide-y divide-white/[0.05]">
          {derived.top3.length === 0 ? (
            <p className="px-4 py-6 text-center text-[12px] text-steel">아직 집계된 랭킹이 없습니다.</p>
          ) : (
            derived.top3.map((row) => (
              <div key={row.user_id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-extrabold ${
                    row.rank_no === 1
                      ? 'bg-amber-400/20 text-amber-300'
                      : row.rank_no === 2
                        ? 'bg-slate-300/20 text-slate-200'
                        : 'bg-amber-700/25 text-amber-500'
                  }`}
                >
                  {row.rank_no}
                </span>
                <Avatar nickname={row.nickname} src={row.avatar_url} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-white">
                    <span className="truncate">{row.nickname}</span>
                    <TitleBadge title={row.equipped_title} />
                    {row.user_id === profile?.id ? <span className="shrink-0 text-[10px] text-ember-400">나</span> : null}
                  </p>
                  <p className="truncate text-[10.5px] text-steel">{row.bike_model ?? '라이더'}</p>
                </div>
                <span className="text-[12.5px] font-extrabold text-ember-300">{formatPoints(row.points)}</span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ── 오늘의 라이딩 팁 ──────────────────────────── */}
      <RidingTip />

      {/* ── 활동 피드 미리보기 ──────────────────────── */}
      <section>
        <SectionHeader
          title="활동 피드"
          subtitle="최근 라이더 소식"
          action={
            <Link href="/feed" className="flex items-center text-[11px] font-semibold text-steel hover:text-white">
              전체 <ChevronRightIcon className="h-3.5 w-3.5" />
            </Link>
          }
        />
        {data && data.posts.length > 0 ? (
          <div className="card divide-y divide-white/[0.05]">
            {data.posts.map((post) => (
              <Link
                key={post.id}
                href={`/feed#post-${post.id}`}
                className="flex items-center gap-3 px-4 py-3 transition hover:bg-white/[0.02]"
              >
                <Avatar nickname={post.profile?.nickname ?? '라이더'} src={post.profile?.avatar_url} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-white">
                    <span className="shrink-0 text-white/70">{post.profile?.nickname ?? '라이더'}</span>
                    <TitleBadge title={post.profile?.equipped_title} />
                    <span className="truncate text-white/60">· {post.title}</span>
                  </p>
                  <p className="truncate text-[10px] text-steel">
                    {timeAgo(post.created_at)} · 좋아요 {post.like_count} · 댓글 {post.comment_count}
                  </p>
                </div>
                {post.badge ? <span className="shrink-0 text-[15px]">{post.badge}</span> : null}
              </Link>
            ))}
          </div>
        ) : (
          <div className="card px-4 py-6 text-center text-[11.5px] text-steel">
            아직 피드가 없습니다. 첫 라이딩 소식을 남겨 보세요.
          </div>
        )}
      </section>

      {/* ── 공지사항 ──────────────────────────────────── */}
      <section id="notices" className="scroll-mt-20 pb-2">
        <SectionHeader title="공지사항" subtitle="운영진 소식" />
        {data && data.notices.length > 0 ? (
          <div className="space-y-2">
            {data.notices.map((notice) => (
              <details key={notice.id} className="card group overflow-hidden">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3">
                  {notice.is_pinned ? <BellIcon className="h-4 w-4 shrink-0 text-ember-400" /> : null}
                  <span className="line-clamp-1 flex-1 text-[12.5px] font-semibold text-white/90">{notice.title}</span>
                  <span className="shrink-0 text-[10px] text-steel">{formatDate(notice.created_at)}</span>
                  <ChevronRightIcon className="h-4 w-4 shrink-0 text-steel transition group-open:rotate-90" />
                </summary>
                <p className="whitespace-pre-line border-t border-white/[0.05] px-4 py-3 text-[12px] leading-relaxed text-steel">
                  {notice.content}
                </p>
              </details>
            ))}
          </div>
        ) : (
          <div className="card px-4 py-6 text-center text-[12px] text-steel">등록된 공지가 없습니다.</div>
        )}
      </section>

      {/* ── 요약 스탯 ─────────────────────────────────── */}
      <section className="grid grid-cols-3 gap-2">
        <StatCard label="완료 퀘스트" value={formatNumber(derived.done)} unit="개" icon={<RouteIcon className="h-4 w-4" />} />
        <StatCard label="획득 스탬프" value={formatNumber(derived.myRank?.stamp_count ?? data?.stamps.length ?? 0)} unit="개" icon={<TrophyIcon className="h-4 w-4" />} />
        <StatCard label="누적 포인트" value={formatNumber(profile?.points)} unit="P" icon={<TrophyIcon className="h-4 w-4" />} />
      </section>
    </div>
  );
}
