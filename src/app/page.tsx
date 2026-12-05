'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Badge, EmptyState, ProgressBar, ProgressRing, ScreenLoader, SectionHeader, StatCard } from '@/components/ui';
import { BellIcon, ChevronRightIcon, RouteIcon, TrophyIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  QUEST_TYPE_ICON,
  QUEST_TYPE_LABEL,
  type Notice,
  type Quest,
  type RankingRow,
  type Season,
  type Submission,
  type UserStamp,
} from '@/lib/types';
import { ddayLabel, daysUntil, formatDate, formatNumber, formatPoints, percent } from '@/lib/utils';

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
}

function Dashboard() {
  const { profile } = useAuth();
  const [data, setData] = useState<DashData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const uid = profile.id;

      const [seasonRes, questsRes, submissionsRes, stampsRes, noticesRes] = await Promise.all([
        supabase.from('seasons').select('*').eq('is_current', true).maybeSingle(),
        supabase.from('quests').select('*, stamp:stamps(*)').eq('is_public', true).order('sort_order', { ascending: true }),
        supabase.from('submissions').select('id, quest_id, status').eq('user_id', uid),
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
      ]);

      const season = (seasonRes.data as Season | null) ?? null;
      const rankRes = await supabase.rpc('get_ranking', { p_season_id: season?.id ?? null });

      setData({
        season,
        quests: (questsRes.data ?? []) as Quest[],
        submissions: (submissionsRes.data ?? []) as Submission[],
        stamps: (stampsRes.data ?? []) as UserStamp[],
        notices: (noticesRes.data ?? []) as Notice[],
        ranking: (rankRes.data ?? []) as RankingRow[],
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
      top3: (data?.ranking ?? []).slice(0, 3),
    };
  }, [data, profile?.id]);

  if (loading) return <ScreenLoader label="대시보드 불러오는 중…" />;

  const season = data?.season ?? null;
  const seasonDday = season ? daysUntil(season.end_date) : null;

  return (
    <div className="space-y-5 animate-fade-up">
      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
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
            <p className="truncate text-sm font-bold text-white">
              {profile?.nickname} <span className="text-[11px] font-medium text-steel">@{profile?.username}</span>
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
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ember-500/10 text-lg">
                    {QUEST_TYPE_ICON[quest.type]}
                  </span>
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
                  <span className="text-[12px]">{QUEST_TYPE_ICON[quest.type]}</span>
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
                  <p className="truncate text-[12.5px] font-bold text-white">
                    {row.nickname}
                    {row.user_id === profile?.id ? <span className="ml-1.5 text-[10px] text-ember-400">나</span> : null}
                  </p>
                  <p className="truncate text-[10.5px] text-steel">{row.bike_model ?? '라이더'}</p>
                </div>
                <span className="text-[12.5px] font-extrabold text-ember-300">{formatPoints(row.points)}</span>
              </div>
            ))
          )}
        </div>
      </section>

      {/* ── 공지사항 ──────────────────────────────────── */}
      <section className="pb-2">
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
