'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Avatar, Badge, EmptyState, ScreenLoader, SectionHeader } from '@/components/ui';
import { TitleBadge } from '@/components/TitleBadge';
import { ChevronLeftIcon, CrownIcon, ShieldIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  HALL_CATEGORY_LABEL,
  type HallCategory,
  type HallOfFameEntry,
} from '@/lib/types';
import { formatNumber, isAdmin } from '@/lib/utils';

export default function HallOfFamePage() {
  return (
    <RequireAuth>
      <HallOfFame />
    </RequireAuth>
  );
}

const CATEGORY_TONE: Record<HallCategory, 'ember' | 'purple' | 'blue' | 'gray'> = {
  monthly: 'ember',
  event: 'purple',
  achievement: 'blue',
  special: 'gray',
};

type Tab = 'all' | HallCategory;

function HallOfFame() {
  const { profile } = useAuth();
  const [entries, setEntries] = useState<HallOfFameEntry[]>([]);
  const [titles, setTitles] = useState<Record<string, string | null>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase
        .from('hall_of_fame')
        .select('*')
        .eq('is_visible', true)
        .order('period_label', { ascending: false })
        .order('rank_no', { ascending: true });
      if (rpcError) throw rpcError;
      setEntries((data ?? []) as HallOfFameEntry[]);

      // v1.3.6 · 현재 장착 중인 칭호를 명예의 전당에도 보여줍니다 (기록은 스냅샷, 칭호는 지금 값)
      const ids = [...new Set(((data ?? []) as HallOfFameEntry[]).map((item) => item.user_id).filter((id): id is string => Boolean(id)))];
      if (ids.length > 0) {
        const { data: titleRows } = await supabase.from('profiles').select('id, equipped_title').in('id', ids);
        const map: Record<string, string | null> = {};
        for (const row of (titleRows ?? []) as Array<{ id: string; equipped_title: string | null }>) {
          map[row.id] = row.equipped_title;
        }
        setTitles(map);
      } else {
        setTitles({});
      }
      setError(null);
    } catch (err) {
      const message = readableError(err);
      if (message.includes('hall_of_fame') || message.includes('schema cache') || message.includes('does not exist')) {
        setEntries([]);
      } else {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const monthly = useMemo(() => entries.filter((item) => item.category === 'monthly'), [entries]);
  const latestPeriod = monthly[0]?.period_label ?? null;
  const latestPodium = useMemo(
    () => monthly.filter((item) => item.period_label === latestPeriod).sort((a, b) => a.rank_no - b.rank_no),
    [monthly, latestPeriod]
  );

  const awardRanking = useMemo(() => {
    const map = new Map<string, { key: string; name: string; avatar: string | null; wins: number; firsts: number; latest: string }>();
    for (const item of entries) {
      const key = item.user_id ?? `snapshot:${item.nickname_snapshot}`;
      const current = map.get(key) ?? {
        key,
        name: item.nickname_snapshot,
        avatar: item.avatar_snapshot,
        wins: 0,
        firsts: 0,
        latest: item.period_label,
      };
      current.wins += 1;
      if (item.rank_no === 1) current.firsts += 1;
      if (item.period_label > current.latest) current.latest = item.period_label;
      if (!current.avatar && item.avatar_snapshot) current.avatar = item.avatar_snapshot;
      map.set(key, current);
    }
    return [...map.values()].sort((a, b) => b.firsts - a.firsts || b.wins - a.wins);
  }, [entries]);

  const filtered = useMemo(() => {
    const list = tab === 'all' ? entries : entries.filter((item) => item.category === tab);
    const groups = new Map<string, { key: string; category: HallCategory; period: string; title: string; items: HallOfFameEntry[] }>();
    for (const item of list) {
      const key = `${item.category}:${item.period_label}`;
      const group = groups.get(key) ?? {
        key,
        category: item.category,
        period: item.period_label,
        title: item.title,
        items: [],
      };
      group.items.push(item);
      groups.set(key, group);
    }
    return [...groups.values()].map((group) => ({
      ...group,
      items: group.items.sort((a, b) => a.rank_no - b.rank_no),
    }));
  }, [entries, tab]);

  if (loading) return <ScreenLoader label="명예의 전당 불러오는 중…" />;

  const hasMonthly = latestPodium.length > 0;

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <Link
            href="/ranking"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-steel hover:text-white"
          >
            <ChevronLeftIcon className="h-3.5 w-3.5" /> 랭킹
          </Link>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">명예의 전당</h1>
          <p className="mt-1 text-[12px] text-steel">월간 랭킹·이벤트·특별 업적의 영광을 영구 보존합니다</p>
        </div>
        <div className="flex items-center gap-2">
          {isAdmin(profile?.role) ? (
            <Link href="/admin" className="btn-ghost px-2.5 py-2 text-[11px]" aria-label="관리자 콘솔">
              <ShieldIcon className="h-4 w-4" />
            </Link>
          ) : null}
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10">
            <CrownIcon className="h-5 w-5 text-amber-300" />
          </div>
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
      ) : null}

      {entries.length === 0 ? (
        <EmptyState
          icon="🏆"
          title="아직 명예의 전당이 비어 있습니다"
          description="매월 초 운영진이 지난달 랭킹을 집계하면 1~3위가 이곳에 영구 기록됩니다. 첫 주인공이 되어 보세요!"
          action={
            <Link href="/ranking" className="btn-primary px-4 py-2 text-[12px]">
              랭킹 보러 가기
            </Link>
          }
        />
      ) : (
        <>
          {hasMonthly ? (
            <section className="relative overflow-hidden rounded-3xl border border-amber-400/20 bg-charcoal-900 px-3 pb-4 pt-6 shadow-card">
              <div className="pointer-events-none absolute left-1/2 top-0 h-44 w-72 -translate-x-1/2 rounded-full bg-amber-400/15 blur-3xl" />
              <div className="relative text-center">
                <p className="text-[10.5px] font-extrabold tracking-[0.24em] text-amber-300/90">HALL OF FAME</p>
                <p className="mt-1 text-[12px] font-bold text-white/80">{latestPeriod} 월간 랭킹</p>
              </div>
              <div className="relative mt-4 grid grid-cols-3 items-end gap-2">
                {[latestPodium[1], latestPodium[0], latestPodium[2]].map((row, index) => {
                  if (!row) return <div key={`empty-${index}`} />;
                  const isFirst = row.rank_no === 1;
                  return (
                    <div
                      key={row.id}
                      className={`flex flex-col items-center rounded-2xl border px-2 pb-3 pt-3 text-center ${
                        isFirst
                          ? 'border-amber-400/40 bg-gradient-to-b from-amber-400/20 to-transparent pb-5'
                          : 'border-white/[0.06] bg-white/[0.02]'
                      }`}
                    >
                      <span className="text-[18px]">
                        {row.rank_no === 1 ? '👑' : row.rank_no === 2 ? '🥈' : '🥉'}
                      </span>
                      <Avatar nickname={row.nickname_snapshot} src={row.avatar_snapshot} size={isFirst ? 54 : 42} ring={isFirst} />
                      <p className="mt-1.5 w-full truncate text-[12px] font-extrabold text-white">
                        {row.nickname_snapshot}
                      </p>
                      <TitleBadge title={row.user_id ? titles[row.user_id] : null} className="mt-0.5" />
                      <p className="w-full truncate text-[9.5px] text-steel">{row.title}</p>
                      <p className={`mt-1 text-[13px] font-extrabold ${isFirst ? 'text-amber-300' : 'text-white/90'}`}>
                        {formatNumber(row.points)}P
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}

          {awardRanking.length > 0 ? (
            <section>
              <SectionHeader title="수상 랭킹" subtitle="명예의 전당에 오른 횟수" />
              <div className="card divide-y divide-white/[0.05]">
                {awardRanking.slice(0, 5).map((row, index) => (
                  <div key={row.key} className="flex items-center gap-3 px-4 py-3">
                    <span className="w-6 text-center text-[11.5px] font-extrabold text-amber-300">{index + 1}</span>
                    <Avatar nickname={row.name} src={row.avatar} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12.5px] font-bold text-white">{row.name}</p>
                      <TitleBadge title={row.key.startsWith('snapshot:') ? null : titles[row.key]} className="mt-0.5" />
                      <p className="text-[10px] text-steel">
                        최근 {row.latest} · 우승 {row.firsts}회
                      </p>
                    </div>
                    <Badge tone="ember">🏆 {row.wins}</Badge>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            {(
              [
                { value: 'all', label: '전체' },
                { value: 'monthly', label: '월간 랭킹' },
                { value: 'event', label: '특별 이벤트' },
                { value: 'achievement', label: '특별 업적' },
                { value: 'special', label: '특별 시상' },
              ] as const
            ).map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setTab(item.value)}
                className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                  tab === item.value
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                    : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <section>
            <SectionHeader title="수상 기록" subtitle={`${entries.length}건 · 삭제해도 이력은 보존됩니다`} />
            {filtered.length === 0 ? (
              <div className="card px-4 py-6 text-center text-[11.5px] text-steel">
                이 분류의 수상 기록이 아직 없습니다.
              </div>
            ) : (
              <div className="space-y-2">
                {filtered.map((group) => (
                  <div key={group.key} className="card overflow-hidden">
                    <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] px-4 py-3">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-extrabold text-white">{group.title}</p>
                        <p className="mt-0.5 text-[10px] text-steel">{group.period}</p>
                      </div>
                      <Badge tone={CATEGORY_TONE[group.category]}>{HALL_CATEGORY_LABEL[group.category]}</Badge>
                    </div>
                    <div className="divide-y divide-white/[0.04]">
                      {group.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-3 px-4 py-2.5">
                          <span className="w-6 shrink-0 text-center text-[14px]">
                            {item.badge ?? (item.rank_no === 1 ? '🏆' : item.rank_no === 2 ? '🥈' : item.rank_no === 3 ? '🥉' : '🎖️')}
                          </span>
                          <Avatar nickname={item.nickname_snapshot} src={item.avatar_snapshot} size={30} />
                          <div className="min-w-0 flex-1">
                            <p className="flex items-center gap-1.5 truncate text-[12px] font-bold text-white">
                              {item.nickname_snapshot}
                              {item.user_id ? <TitleBadge title={titles[item.user_id]} className="!text-[8.5px]" /> : null}
                              <span className="text-[9.5px] font-semibold text-steel">{item.rank_no}위</span>
                              {!item.user_id ? (
                                <span className="rounded-full border border-white/10 px-1.5 text-[8.5px] text-steel">
                                  탈퇴 회원
                                </span>
                              ) : null}
                            </p>
                            {item.memo ? <p className="truncate text-[10px] text-steel">{item.memo}</p> : null}
                          </div>
                          {item.points > 0 ? (
                            <span className="shrink-0 text-[11.5px] font-extrabold text-amber-300">
                              {formatNumber(item.points)}P
                            </span>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      <p className="pb-2 text-center text-[10.5px] leading-relaxed text-steel">
        회원이 탈퇴해도 수상 기록의 이름·사진 스냅샷은 그대로 남습니다 · 수정·삭제 이력은 관리자 콘솔에서 확인할 수 있습니다
      </p>
    </div>
  );
}
