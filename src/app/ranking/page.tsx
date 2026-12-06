'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Badge, EmptyState, ProgressBar, ScreenLoader, SectionHeader } from '@/components/ui';
import { TitleBadge } from '@/components/TitleBadge';
import { StreakBadge } from '@/components/StreakBadge';
import { ChevronRightIcon, CrownIcon, FeedIcon, MedalIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import type { RankingRow, Season } from '@/lib/types';
import { formatNumber, formatPoints, percent } from '@/lib/utils';

export default function RankingPage() {
  return (
    <RequireAuth>
      <Ranking />
    </RequireAuth>
  );
}

/** 지난달 대비 순위 변동 (▲ 상승 / ▼ 하락 / - 유지 / 신규 진입) */
function RankDelta({ row, withLabel = false }: { row: RankingRow; withLabel?: boolean }) {
  const label = withLabel ? <span className="text-[9.5px] font-semibold text-steel">지난달 대비 </span> : null;

  if (row.is_new_entry) {
    return (
      <span className="inline-flex items-center gap-1">
        {label}
        <span className="rounded-full border border-ember-500/30 bg-ember-500/10 px-1.5 py-0.5 text-[9.5px] font-extrabold text-ember-300">
          신규 진입
        </span>
      </span>
    );
  }
  if (row.rank_delta === null || row.rank_delta === undefined) {
    return (
      <span className="inline-flex items-center gap-1">
        {label}
        <span className="text-[10px] font-bold text-steel">-</span>
      </span>
    );
  }
  if (row.rank_delta > 0) {
    return (
      <span className="inline-flex items-center gap-1">
        {label}
        <span className="text-[10.5px] font-extrabold text-emerald-300">▲ {row.rank_delta}</span>
      </span>
    );
  }
  if (row.rank_delta < 0) {
    return (
      <span className="inline-flex items-center gap-1">
        {label}
        <span className="text-[10.5px] font-extrabold text-rose-300">▼ {Math.abs(row.rank_delta)}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      <span className="text-[10.5px] font-extrabold text-steel">-</span>
    </span>
  );
}

function Ranking() {
  const { profile } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [rows, setRows] = useState<RankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [bikeFilter, setBikeFilter] = useState<string>('all');
  const [rivalBusyId, setRivalBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    void (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase
          .from('seasons')
          .select('*')
          .order('start_date', { ascending: false });
        if (!alive) return;
        const list = (data ?? []) as Season[];
        setSeasons(list);
        const current = list.find((s) => s.is_current) ?? list[0] ?? null;
        setSeasonId(current?.id ?? null);
      } catch (err) {
        if (alive) setError(readableError(err));
      }
    })();
    return () => {
      alive = false;
    };
  }, [profile]);

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('get_ranking_v2', {
        p_season_id: seasonId,
      });

      if (!rpcError && Array.isArray(data)) {
        setRows(data as RankingRow[]);
        setError(null);
        return;
      }

      // v2 마이그레이션 전 환경 — 기존 랭킹으로 대체 표시
      const { data: legacy, error: legacyError } = await supabase.rpc('get_ranking', {
        p_season_id: seasonId,
      });
      if (legacyError) throw legacyError;
      const mapped = ((legacy ?? []) as Array<Record<string, unknown>>).map((row) => ({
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
      setRows(mapped);
      setError('순위 변동·이번 달 포인트는 v2 DB 마이그레이션 실행 후 표시됩니다.');
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile, seasonId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleRival = async (row: RankingRow) => {
    if (!profile || row.user_id === profile.id || rivalBusyId) return;
    setRivalBusyId(row.user_id);
    try {
      const { data, error: rpcError } = await getSupabase().rpc('toggle_rival', { p_rival_id: row.user_id });
      if (rpcError) throw rpcError;
      const result = data as { is_rival?: boolean } | null;
      const next = Boolean(result?.is_rival);
      setRows((prev) => prev.map((item) => (item.user_id === row.user_id ? { ...item, is_rival: next } : item)));
    } catch (err) {
      setError(readableError(err));
    } finally {
      setRivalBusyId(null);
    }
  };

  const rankCounts = useMemo(() => {
    const map = new Map<number, number>();
    for (const row of rows) map.set(row.rank_no, (map.get(row.rank_no) ?? 0) + 1);
    return map;
  }, [rows]);

  const bikeNameOf = (row: RankingRow) => (row.bike_model ?? '').trim() || '기종 미등록';

  const bikes = useMemo(() => {
    const counter = new Map<string, number>();
    for (const row of rows) {
      const key = bikeNameOf(row);
      counter.set(key, (counter.get(key) ?? 0) + 1);
    }
    return [...counter.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
      .slice(0, 8);
  }, [rows]);

  const myRow = rows.find((row) => row.user_id === profile?.id) ?? null;
  const myIndex = myRow ? rows.findIndex((row) => row.user_id === myRow.user_id) : -1;
  const myTieCount = myRow ? rankCounts.get(myRow.rank_no) ?? 1 : 0;

  const aboveRow =
    myRow && myIndex > 0
      ? [...rows.slice(0, myIndex)].reverse().find((row) => row.rank_no < myRow.rank_no) ?? null
      : null;
  const belowRow =
    myRow && myIndex >= 0
      ? rows.slice(myIndex + 1).find((row) => row.rank_no > myRow.rank_no) ?? null
      : null;

  const pointGap = myRow && aboveRow ? Number(aboveRow.points) - Number(myRow.points) : 0;
  const downGap = myRow && belowRow ? Number(myRow.points) - Number(belowRow.points) : 0;
  const stampGap = myRow && aboveRow ? Number(aboveRow.stamp_count) - Number(myRow.stamp_count) : 0;
  const chasePercent =
    myRow && aboveRow && Number(aboveRow.points) > 0
      ? percent(Number(myRow.points), Number(aboveRow.points))
      : 100;

  const chaseHeadline = (() => {
    if (!myRow) return null;
    if (myRow.rank_no === 1) {
      if (myTieCount > 1) return `공동 1위 (${myTieCount}명) 👑`;
      return '1위 유지 중! 👑';
    }
    if (!aboveRow) return null;
    if (pointGap === 0) return `공동 ${myRow.rank_no}위 · ${aboveRow.nickname}와 동점`;
    return `앞 순위 ${aboveRow.nickname}까지 ${formatNumber(pointGap)}P`;
  })();

  const chaseSub = (() => {
    if (!myRow) return null;
    if (myTieCount > 1) {
      return `동점 ${myTieCount}명 · 스탬프 수 → 가입일 순으로 순위가 갈립니다 (현재 스탬프 ${myRow.stamp_count}개)`;
    }
    if (myRow.rank_no === 1) {
      if (!belowRow) return '아직 추격자가 없습니다. 이 페이스 그대로!';
      return `2위 ${belowRow.nickname}와 ${formatNumber(downGap)}P 차 — 오늘 한 곳만 더 인증하면 더 벌어집니다`;
    }
    if (!aboveRow) return null;
    if (pointGap > 0) {
      return stampGap > 0
        ? `스탬프 ${stampGap}개 차 · 퀘스트 인증 한 건으로 좁힐 수 있어요`
        : '포인트는 동점, 스탬프 수에서 앞서면 추월합니다';
    }
    return `동점이지만 스탬프 ${stampGap}개 차로 뒤에 있습니다`;
  })();

  const normalizedQuery = query.trim().toLowerCase();
  const isFiltering = Boolean(normalizedQuery) || bikeFilter !== 'all';

  const filteredRows = useMemo(
    () =>
      rows.filter((row) => {
        const bikeName = (row.bike_model ?? '').trim() || '기종 미등록';
        if (bikeFilter !== 'all' && bikeName !== bikeFilter) return false;
        if (!normalizedQuery) return true;
        return `${row.nickname} ${bikeName}`.toLowerCase().includes(normalizedQuery);
      }),
    [rows, bikeFilter, normalizedQuery]
  );

  const top3 = isFiltering ? [] : filteredRows.slice(0, 3);
  const rest = isFiltering ? filteredRows : filteredRows.slice(3);
  const selectedSeason = seasons.find((s) => s.id === seasonId) ?? null;

  const resetFilters = () => {
    setQuery('');
    setBikeFilter('all');
  };

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">RANKING</p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">랭킹</h1>
          <p className="mt-1 text-[12px] text-steel">
            {selectedSeason ? selectedSeason.title : '전체 누적'} 기준
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Link href="/feed" aria-label="활동 피드" className="btn-ghost h-10 w-10 px-0">
            <FeedIcon className="h-4 w-4 text-sky-300" />
          </Link>
          <Link href="/hall-of-fame" aria-label="명예의 전당" className="btn-ghost h-10 w-10 px-0">
            <CrownIcon className="h-4 w-4 text-amber-300" />
          </Link>
          <Link href="/stamps" aria-label="스탬프 도감" className="btn-ghost h-10 w-10 px-0">
            <MedalIcon className="h-4 w-4 text-emerald-300" />
          </Link>
        </div>
      </header>

      {seasons.length > 0 ? (
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          <button
            type="button"
            onClick={() => setSeasonId(null)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              seasonId === null
                ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            전체 누적
          </button>
          {seasons.map((season) => (
            <button
              key={season.id}
              type="button"
              onClick={() => setSeasonId(season.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                seasonId === season.id
                  ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              {season.title}
              {season.is_current ? ' · NOW' : ''}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <div
          className={
            error.includes('마이그레이션')
              ? 'rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[11.5px] leading-relaxed text-amber-200'
              : 'rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200'
          }
        >
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-40 w-full" />
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon="🏁" title="아직 랭킹이 없습니다" description="첫 퀘스트를 승인받으면 랭킹에 이름이 올라갑니다." />
      ) : (
        <>
          {/* 내 순위 카드 */}
          {myRow ? (
            <section className="relative overflow-hidden rounded-2xl border border-ember-500/30 bg-gradient-to-r from-ember-500/[0.14] via-ember-500/[0.06] to-charcoal-900 p-4">
              <div className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-ember-500/20 blur-2xl" />
              <div className="relative flex items-start gap-3">
                <div className="flex flex-col items-center">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-ember-500/20 text-[15px] font-extrabold text-ember-200">
                    {myRow.rank_no}
                  </span>
                  {myTieCount > 1 ? (
                    <span className="mt-1 rounded-full bg-ember-500/15 px-1.5 text-[8.5px] font-bold text-ember-300">
                      공동
                    </span>
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="text-[12.5px] font-bold text-white">내 순위</p>
                    <RankDelta row={myRow} withLabel />
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-steel">
                    누적 {formatPoints(myRow.points)} · 이번 달 +{formatNumber(myRow.monthly_points)}P
                  </p>
                  <p className="mt-0.5 text-[10.5px] text-steel">
                    스탬프 {myRow.stamp_count}개 · 완료 퀘스트 {myRow.quest_count}개
                  </p>
                </div>
                <Link
                  href={`/members/${myRow.user_id}`}
                  className="shrink-0 rounded-lg border border-white/10 px-2 py-1 text-[10px] font-bold text-white/70"
                >
                  내 프로필
                </Link>
              </div>

              {chaseHeadline ? (
                <div className="relative mt-3 rounded-xl border border-white/[0.07] bg-charcoal-950/50 px-3 py-2.5">
                  <p className="text-[13px] font-extrabold text-ember-200">{chaseHeadline}</p>
                  {chaseSub ? <p className="mt-0.5 text-[10.5px] leading-relaxed text-steel">{chaseSub}</p> : null}
                  {aboveRow ? <ProgressBar value={chasePercent} className="mt-2" /> : null}
                </div>
              ) : null}

              <div className="relative mt-2 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg border border-white/[0.06] bg-charcoal-950/40 px-2.5 py-2">
                  <p className="font-semibold text-steel">위 회원과 차이</p>
                  <p className="mt-0.5 truncate font-extrabold text-white/90">
                    {aboveRow ? `${aboveRow.nickname} · ${formatNumber(pointGap)}P` : myTieCount > 1 ? '공동 순위' : '없음 (1위)'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/[0.06] bg-charcoal-950/40 px-2.5 py-2">
                  <p className="font-semibold text-steel">아래 회원과 차이</p>
                  <p className="mt-0.5 truncate font-extrabold text-white/90">
                    {belowRow ? `${belowRow.nickname} · ${formatNumber(downGap)}P` : '없음'}
                  </p>
                </div>
              </div>
            </section>
          ) : null}

          {/* 내 라이벌 (v1.2.0 · 7번) */}
          {rows.some((row) => row.is_rival) ? (
            <section className="card-pad">
              <div className="flex items-center justify-between">
                <p className="text-[12.5px] font-bold text-white">🏁 내 라이벌</p>
                <span className="text-[10px] text-steel">라이벌 점수가 바뀌면 알림으로 알려드려요</span>
              </div>
              <div className="mt-2 space-y-1.5">
                {rows
                  .filter((row) => row.is_rival)
                  .map((row) => {
                    const gap = Number(row.points) - Number(myRow?.points ?? 0);
                    return (
                      <Link
                        key={row.user_id}
                        href={`/members/${row.user_id}`}
                        className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-charcoal-950/40 px-2.5 py-2"
                      >
                        <Avatar nickname={row.nickname} src={row.avatar_url} size={26} zoomable={false} />
                        <span className="min-w-0 flex-1 truncate text-[12px] font-bold text-white">
                          {row.nickname}
                          <TitleBadge title={row.equipped_title} className="ml-1" />
                          {row.streak_weeks ? <StreakBadge weeks={row.streak_weeks} size="xs" className="ml-1" /> : null}
                        </span>
                        <span className={`shrink-0 text-[11px] font-extrabold ${gap > 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                          {gap > 0 ? `${formatNumber(gap)}P 뒤짐` : gap < 0 ? `${formatNumber(-gap)}P 앞섬` : '동점'}
                        </span>
                      </Link>
                    );
                  })}
              </div>
            </section>
          ) : null}

          {/* 검색 · 기종 필터 */}
          <div className="space-y-2">
            <div className="relative">
              <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] text-steel">🔍</span>
              <input
                className="input pl-9 pr-10 text-[13px]"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="라이더 닉네임 · 기종 검색"
                aria-label="라이더 검색"
                maxLength={30}
              />
              {query ? (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full px-2 py-1 text-[11px] text-steel hover:text-white"
                  aria-label="검색어 지우기"
                >
                  ✕
                </button>
              ) : null}
            </div>
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
              <button
                type="button"
                onClick={() => setBikeFilter('all')}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                  bikeFilter === 'all'
                    ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                전체 기종
              </button>
              {bikes.map(([name, count]) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => setBikeFilter(bikeFilter === name ? 'all' : name)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                    bikeFilter === name
                      ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                      : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                  }`}
                >
                  🏍️ {name} <span className="text-[9.5px] font-semibold opacity-70">{count}</span>
                </button>
              ))}
            </div>
          </div>

          {isFiltering ? (
            <p className="text-[11px] text-steel">
              검색 결과 {filteredRows.length}명
              {bikeFilter !== 'all' ? ` · 🏍️ ${bikeFilter}` : ''}
            </p>
          ) : null}

          {/* 포디움 */}
          {!isFiltering && top3.length > 0 ? (
            <section className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 px-3 pb-4 pt-6 shadow-card">
              <div className="pointer-events-none absolute left-1/2 top-0 h-40 w-64 -translate-x-1/2 rounded-full bg-ember-500/15 blur-3xl" />
              <div className="relative grid grid-cols-3 items-end gap-2">
                {[top3[1], top3[0], top3[2]].map((row, index) => {
                  if (!row) return <div key={`empty-${index}`} />;
                  const place = row.rank_no;
                  const isFirst = place === 1;
                  return (
                    <Link
                      key={row.user_id}
                      href={`/members/${row.user_id}`}
                      className={`flex flex-col items-center rounded-2xl border px-2 pb-3 pt-3 text-center transition active:scale-[0.99] ${
                        isFirst
                          ? 'border-ember-500/40 bg-gradient-to-b from-ember-500/20 to-transparent pb-5'
                          : 'border-white/[0.06] bg-white/[0.02]'
                      }`}
                    >
                      <span className="text-[18px]">{place === 1 ? '👑' : place === 2 ? '🥈' : '🥉'}</span>
                      <Avatar nickname={row.nickname} src={row.avatar_url} size={isFirst ? 54 : 42} ring={isFirst} zoomable={false} />
                      <p className="mt-1.5 flex w-full items-center justify-center gap-1 truncate text-[12px] font-extrabold text-white">
                        <span className="truncate">{row.nickname}</span>
                      </p>
                      <TitleBadge title={row.equipped_title} className="mt-0.5" />
                      <p className="w-full truncate text-[9.5px] text-steel">{row.bike_model ?? '라이더'}</p>
                      <p className={`mt-1 text-[13px] font-extrabold ${isFirst ? 'text-ember-300' : 'text-white/90'}`}>
                        {formatPoints(row.points)}
                      </p>
                      <p className="mt-0.5 text-[9.5px] text-steel">스탬프 {row.stamp_count}</p>
                    </Link>
                  );
                })}
              </div>
            </section>
          ) : null}

          {/* 순위 목록 */}
          <section>
            <SectionHeader
              title={isFiltering ? '검색 결과' : '전체 순위'}
              subtitle={`참여 라이더 ${filteredRows.length}명`}
            />
            <div className="card divide-y divide-white/[0.05]">
              {rest.map((row) => {
                const isMe = row.user_id === profile?.id;
                const tied = (rankCounts.get(row.rank_no) ?? 1) > 1;
                return (
                  <Link
                    key={row.user_id}
                    href={`/members/${row.user_id}`}
                    className={`flex items-center gap-3 px-4 py-3 transition ${
                      isMe ? 'bg-ember-500/[0.06]' : 'hover:bg-white/[0.02]'
                    }`}
                  >
                    <span className="flex w-8 shrink-0 flex-col items-center">
                      <span className="text-[11.5px] font-extrabold text-steel">{row.rank_no}</span>
                      {tied ? <span className="text-[8px] font-bold text-steel/70">공동</span> : null}
                    </span>
                    <Avatar nickname={row.nickname} src={row.avatar_url} size={34} zoomable={false} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-white">
                        <span className="truncate">{row.nickname}</span>
                        <TitleBadge title={row.equipped_title} />
                        <StreakBadge weeks={row.streak_weeks} size="xs" />
                        {isMe ? <Badge tone="ember">나</Badge> : null}
                        {row.is_rival ? <Badge tone="purple">라이벌</Badge> : null}
                        {!isMe && (row.gap_to_above ?? 99) <= 10 && Number(row.rank_no) > 1 ? (
                          <Badge tone="red">추격</Badge>
                        ) : null}
                      </p>
                      <p className="truncate text-[10.5px] text-steel">
                        {row.bike_model ?? '라이더'} · 스탬프 {row.stamp_count}개 · 이번 달 +{formatNumber(row.monthly_points)}P
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="text-right text-[12.5px] font-extrabold text-white/90">{formatPoints(row.points)}</span>
                      <RankDelta row={row} />
                      {!isMe ? (
                        <button
                          type="button"
                          onClick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            void toggleRival(row);
                          }}
                          disabled={rivalBusyId === row.user_id}
                          className={`mt-0.5 rounded-full border px-1.5 py-0.5 text-[9px] font-extrabold transition ${
                            row.is_rival
                              ? 'border-fuchsia-400/40 bg-fuchsia-400/15 text-fuchsia-200'
                              : 'border-white/10 bg-white/[0.03] text-steel hover:text-white'
                          }`}
                          aria-label={row.is_rival ? '라이벌 해제' : '라이벌 지정'}
                        >
                          {row.is_rival ? '라이벌 ✓' : '라이벌'}
                        </button>
                      ) : null}
                    </div>
                  </Link>
                );
              })}
              {rest.length === 0 ? (
                <p className="px-4 py-5 text-center text-[11.5px] text-steel">
                  {isFiltering ? '조건에 맞는 라이더가 없습니다.' : '4위 이하 기록이 없습니다.'}
                </p>
              ) : null}
            </div>
            {isFiltering ? (
              <button type="button" onClick={resetFilters} className="btn-ghost mt-2 w-full text-[12px]">
                검색 · 필터 초기화
              </button>
            ) : null}
          </section>

          <p className="pb-2 text-center text-[10.5px] leading-relaxed text-steel">
            {seasonId ? '선택한 시즌에 적립된 포인트 기준입니다.' : '전체 누적 포인트 기준입니다.'} · 공동 순위는 포인트 → 스탬프 수 기준
          </p>
        </>
      )}

      <section className="grid grid-cols-3 gap-2 pb-2">
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">내 포인트</p>
          <p className="mt-1 text-[15px] font-extrabold text-ember-300">{formatNumber(profile?.points)}P</p>
        </div>
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">이번 달 획득</p>
          <p className="mt-1 text-[15px] font-extrabold text-white">+{formatNumber(myRow?.monthly_points ?? 0)}P</p>
        </div>
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">완료 퀘스트</p>
          <p className="mt-1 text-[15px] font-extrabold text-white">{formatNumber(myRow?.quest_count ?? 0)}개</p>
        </div>
      </section>

      <Link
        href="/hall-of-fame"
        className="flex items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-gradient-to-r from-amber-400/[0.12] to-transparent px-4 py-3.5"
      >
        <div className="min-w-0">
          <p className="text-[13px] font-extrabold text-white">🏆 명예의 전당</p>
          <p className="mt-0.5 truncate text-[11px] text-amber-200/80">역대 월간 1~3위와 이벤트 우승자를 확인하세요</p>
        </div>
        <ChevronRightIcon className="h-4 w-4 shrink-0 text-amber-200/70" />
      </Link>
    </div>
  );
}
