'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Badge, EmptyState, ProgressBar, ScreenLoader, SectionHeader } from '@/components/ui';
import { TrophyIcon } from '@/components/icons';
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

function Ranking() {
  const { profile } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [rows, setRows] = useState<RankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [bikeFilter, setBikeFilter] = useState<string>('all');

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
      const { data, error: rpcError } = await supabase.rpc('get_ranking', {
        p_season_id: seasonId,
      });
      if (rpcError) throw rpcError;
      setRows((data ?? []) as RankingRow[]);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [profile, seasonId]);

  useEffect(() => {
    void load();
  }, [load]);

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
  const aboveRow = myIndex > 0 ? rows[myIndex - 1] : null;
  const belowRow = myIndex >= 0 && myIndex < rows.length - 1 ? rows[myIndex + 1] : null;

  const pointGap = myRow && aboveRow ? Number(aboveRow.points) - Number(myRow.points) : 0;
  const stampGap = myRow && aboveRow ? Number(aboveRow.stamp_count) - Number(myRow.stamp_count) : 0;
  const chasePercent =
    myRow && aboveRow
      ? percent(Number(myRow.points), Math.max(1, Number(aboveRow.points)))
      : 100;

  const chaseHeadline = (() => {
    if (!myRow) return null;
    if (myRow.rank_no === 1) return '1위 유지 중! 👑';
    if (!aboveRow) return null;
    return `앞 순위 ${aboveRow.nickname}까지 ${formatNumber(pointGap)}P`;
  })();

  const chaseSub = (() => {
    if (!myRow) return null;
    if (myRow.rank_no === 1) {
      if (!belowRow) return '아직 추격자가 없습니다. 이 페이스 그대로!';
      const lead = Math.max(0, Number(myRow.points) - Number(belowRow.points));
      return `2위 ${belowRow.nickname}와 ${formatNumber(lead)}P 차 — 오늘 한 곳만 더 인증하면 더 벌어집니다`;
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
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10">
          <TrophyIcon className="h-5 w-5 text-amber-300" />
        </div>
      </header>

      {/* 시즌 선택 */}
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
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">{error}</div>
      ) : null}

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-36 w-full" />
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState icon="🏁" title="아직 랭킹이 없습니다" description="첫 퀘스트를 승인받으면 랭킹에 이름이 올라갑니다." />
      ) : (
        <>
          {/* 내 순위 + 추월 동기부여 */}
          {myRow ? (
            <section className="relative overflow-hidden rounded-2xl border border-ember-500/30 bg-gradient-to-r from-ember-500/[0.14] via-ember-500/[0.06] to-charcoal-900 p-4">
              <div className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-ember-500/20 blur-2xl" />
              <div className="relative flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ember-500/20 text-[13px] font-extrabold text-ember-200">
                  {myRow.rank_no}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-bold text-white">내 순위</p>
                  <p className="mt-0.5 text-[10.5px] text-steel">
                    스탬프 {myRow.stamp_count}개 · 완료 퀘스트 {myRow.quest_count}개
                  </p>
                </div>
                <span className="shrink-0 text-[13px] font-extrabold text-ember-200">{formatPoints(myRow.points)}</span>
              </div>

              {chaseHeadline ? (
                <div className="relative mt-3 rounded-xl border border-white/[0.07] bg-charcoal-950/50 px-3 py-2.5">
                  <p className="text-[13px] font-extrabold text-ember-200">{chaseHeadline}</p>
                  {chaseSub ? <p className="mt-0.5 text-[10.5px] leading-relaxed text-steel">{chaseSub}</p> : null}
                  {aboveRow ? <ProgressBar value={chasePercent} className="mt-2" /> : null}
                </div>
              ) : null}

              {aboveRow || belowRow ? (
                <div className="relative mt-2 flex items-center justify-between gap-2 text-[10px] text-steel">
                  <span className="truncate">
                    🔺 앞 · {aboveRow ? `${aboveRow.nickname} ${formatPoints(aboveRow.points)}` : '없음 (1위)'}
                  </span>
                  <span className="truncate text-right">
                    🔻 뒤 · {belowRow ? `${belowRow.nickname} ${formatPoints(belowRow.points)}` : '없음'}
                  </span>
                </div>
              ) : null}
            </section>
          ) : null}

          {/* 라이더 검색 · 기종 필터 */}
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
                    <div
                      key={row.user_id}
                      className={`flex flex-col items-center rounded-2xl border px-2 pb-3 pt-3 text-center ${
                        isFirst
                          ? 'border-ember-500/40 bg-gradient-to-b from-ember-500/20 to-transparent pb-5'
                          : 'border-white/[0.06] bg-white/[0.02]'
                      }`}
                    >
                      <span className="text-[18px]">{place === 1 ? '👑' : place === 2 ? '🥈' : '🥉'}</span>
                      <Avatar
                        nickname={row.nickname}
                        src={row.avatar_url}
                        size={isFirst ? 54 : 42}
                        ring={isFirst}
                      />
                      <p className="mt-1.5 w-full truncate text-[12px] font-extrabold text-white">{row.nickname}</p>
                      <p className="w-full truncate text-[9.5px] text-steel">{row.bike_model ?? '라이더'}</p>
                      <p className={`mt-1 text-[13px] font-extrabold ${isFirst ? 'text-ember-300' : 'text-white/90'}`}>
                        {formatPoints(row.points)}
                      </p>
                      <p className="mt-0.5 text-[9.5px] text-steel">스탬프 {row.stamp_count}</p>
                    </div>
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
                return (
                  <div
                    key={row.user_id}
                    className={`flex items-center gap-3 px-4 py-3 ${isMe ? 'bg-ember-500/[0.06]' : ''}`}
                  >
                    <span className="w-7 text-center text-[11.5px] font-extrabold text-steel">{row.rank_no}</span>
                    <Avatar nickname={row.nickname} src={row.avatar_url} size={34} />
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-[12.5px] font-bold text-white">
                        {row.nickname}
                        {isMe ? <Badge tone="ember">나</Badge> : null}
                      </p>
                      <p className="truncate text-[10.5px] text-steel">
                        {row.bike_model ?? '라이더'} · 스탬프 {row.stamp_count}개
                      </p>
                    </div>
                    <span className="text-right text-[12.5px] font-extrabold text-white/90">{formatPoints(row.points)}</span>
                  </div>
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
            {seasonId ? '선택한 시즌에 적립된 포인트 기준입니다.' : '전체 누적 포인트 기준입니다.'} · 동점 시 스탬프 수 → 가입일 순
          </p>
        </>
      )}

      <section className="grid grid-cols-3 gap-2 pb-2">
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">내 포인트</p>
          <p className="mt-1 text-[15px] font-extrabold text-ember-300">{formatNumber(profile?.points)}P</p>
        </div>
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">획득 스탬프</p>
          <p className="mt-1 text-[15px] font-extrabold text-white">{formatNumber(myRow?.stamp_count ?? 0)}개</p>
        </div>
        <div className="card-pad text-center">
          <p className="text-[10px] text-steel">완료 퀘스트</p>
          <p className="mt-1 text-[15px] font-extrabold text-white">{formatNumber(myRow?.quest_count ?? 0)}개</p>
        </div>
      </section>
    </div>
  );
}
