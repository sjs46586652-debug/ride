'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import {
  Badge,
  EmptyState,
  ProgressBar,
  ProgressRing,
  ScreenLoader,
  SectionHeader,
} from '@/components/ui';
import { LockIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  CATEGORY_LABEL,
  TIER_LABEL,
  TIER_RING,
  TIER_TONE,
  achievementConditionText,
  type Achievement,
  type AchievementCategory,
  type AchievementProgress,
} from '@/lib/types';
import { formatDate, formatNumber, percent } from '@/lib/utils';

type Filter = 'all' | 'achieved' | 'locked';

export default function AchievementsPage() {
  return (
    <RequireAuth>
      <Achievements />
    </RequireAuth>
  );
}

function Achievements() {
  const { profile } = useAuth();
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [progress, setProgress] = useState<Record<string, AchievementProgress>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [category, setCategory] = useState<'all' | AchievementCategory>('all');

  const load = useCallback(async () => {
    if (!profile) return;
    setLoading(true);
    try {
      const supabase = getSupabase();
      const { data, error: listError } = await supabase
        .from('achievements')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('threshold', { ascending: true });
      if (listError) throw listError;

      const rows = ((data ?? []) as Achievement[]).filter((item) => item.is_active !== false);
      setAchievements(rows);

      const { data: prog, error: progError } = await supabase.rpc('get_achievement_progress', {
        p_user_id: null,
      });

      if (!progError && Array.isArray(prog)) {
        const map: Record<string, AchievementProgress> = {};
        for (const item of prog as AchievementProgress[]) map[item.achievement_id] = item;
        setProgress(map);
        setNotice(null);
      } else {
        // 마이그레이션 전(v2 DB 미적용) 환경 — 기본 수치로 진행률을 계산해 화면이 비지 않게 합니다.
        const [stampRes, questRes, eventRes] = await Promise.all([
          supabase.from('user_stamps').select('id', { count: 'exact', head: true }).eq('user_id', profile.id),
          supabase
            .from('submissions')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', profile.id)
            .eq('status', 'approved'),
          supabase
            .from('submissions')
            .select('id, quest:quests(type)', { count: 'exact', head: false })
            .eq('user_id', profile.id)
            .eq('status', 'approved'),
        ]);
        const approvedQuestIds = new Set(
          ((eventRes.data ?? []) as unknown as Array<{ id: string; quest: { type?: string } | null }>)
            .filter((row) => row.quest?.type === 'event')
            .map((row) => row.id)
        );
        const fallback: Record<string, AchievementProgress> = {};
        for (const item of rows) {
          const current =
            item.condition_type === 'stamps'
              ? stampRes.count ?? 0
              : item.condition_type === 'points'
                ? profile.points
                : item.condition_type === 'quests'
                  ? questRes.count ?? 0
                  : item.condition_type === 'event'
                    ? approvedQuestIds.size
                    : 0;
          fallback[item.id] = {
            achievement_id: item.id,
            code: item.code,
            current_value: current,
            threshold: item.threshold,
            achieved_at: current >= item.threshold && item.condition_type !== 'streak' ? null : null,
          };
        }
        setProgress(fallback);
        setNotice('업적 진행률은 v2 DB 마이그레이션 실행 후 정확한 값으로 표시됩니다.');
      }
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

  const achievedCount = useMemo(
    () => achievements.filter((item) => progress[item.id]?.achieved_at).length,
    [achievements, progress]
  );
  const rate = percent(achievedCount, achievements.length);

  const nextGoals = useMemo(() => {
    return achievements
      .filter((item) => !progress[item.id]?.achieved_at)
      .map((item) => {
        const current = progress[item.id]?.current_value ?? 0;
        return { item, current, ratio: percent(current, item.threshold) };
      })
      .sort((a, b) => b.ratio - a.ratio)
      .slice(0, 2);
  }, [achievements, progress]);

  const categories = useMemo(() => {
    const set = new Set<AchievementCategory>();
    for (const item of achievements) set.add(item.category ?? 'quest');
    return [...set];
  }, [achievements]);

  const filtered = useMemo(
    () =>
      achievements.filter((item) => {
        const achieved = Boolean(progress[item.id]?.achieved_at);
        if (filter === 'achieved' && !achieved) return false;
        if (filter === 'locked' && achieved) return false;
        if (category !== 'all' && (item.category ?? 'quest') !== category) return false;
        return true;
      }),
    [achievements, progress, filter, category]
  );

  if (loading) return <ScreenLoader label="업적 불러오는 중…" />;

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">ACHIEVEMENTS</p>
          <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">업적</h1>
          <p className="mt-1 text-[12px] text-steel">조건을 채우면 서버가 자동으로 배지를 지급합니다</p>
        </div>
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-400/25 bg-amber-400/10 text-lg">
          🏅
        </div>
      </header>

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
      ) : null}
      {notice ? (
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 px-4 py-3 text-[11.5px] leading-relaxed text-amber-200">
          {notice}
        </div>
      ) : null}

      <section className="card-pad flex items-center gap-5">
        <ProgressRing value={rate} size={112} stroke={9} label={`${rate}%`} sublabel="달성률" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-white">
            {achievedCount} / {achievements.length} 업적 달성
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-steel">
            {achievements.length === 0
              ? '운영진이 업적을 등록하면 여기에 표시됩니다.'
              : achievedCount === achievements.length
                ? '모든 업적을 달성했습니다. 전설의 라이더! 👑'
                : `${achievements.length - achievedCount}개가 남았습니다. 가까운 목표부터 노려보세요.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <Badge tone="ember">달성 {achievedCount}</Badge>
            <Badge tone="gray">미달성 {Math.max(0, achievements.length - achievedCount)}</Badge>
            {achievements.some((item) => item.tier === 'legend') ? <Badge tone="purple">레전드 등급</Badge> : null}
          </div>
        </div>
      </section>

      {nextGoals.length > 0 ? (
        <section>
          <SectionHeader title="다음 목표" subtitle="거의 다 온 업적부터" />
          <div className="space-y-2">
            {nextGoals.map(({ item, current, ratio }) => (
              <div key={item.id} className="card flex items-center gap-3 p-3">
                <span className="text-xl">{item.icon}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-bold text-white">{item.title}</p>
                  <div className="mt-1 flex items-center gap-2">
                    <ProgressBar value={ratio} className="h-1.5 flex-1" />
                    <span className="text-[9.5px] text-steel">
                      {Math.min(current, item.threshold)}/{item.threshold}
                    </span>
                  </div>
                </div>
                <span className="shrink-0 text-[10.5px] font-bold text-ember-300">{ratio}%</span>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="space-y-2">
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
          {(
            [
              { value: 'all', label: '전체' },
              { value: 'achieved', label: '달성' },
              { value: 'locked', label: '미달성' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.value}
              type="button"
              onClick={() => setFilter(tab.value)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                filter === tab.value
                  ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {categories.length > 1 ? (
          <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className={`shrink-0 rounded-full border px-3 py-1 text-[10.5px] font-bold transition ${
                category === 'all'
                  ? 'border-white/25 bg-white/[0.08] text-white'
                  : 'border-white/10 bg-white/[0.02] text-steel'
              }`}
            >
              모든 분류
            </button>
            {categories.map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setCategory(category === item ? 'all' : item)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[10.5px] font-bold transition ${
                  category === item
                    ? 'border-white/25 bg-white/[0.08] text-white'
                    : 'border-white/10 bg-white/[0.02] text-steel'
                }`}
              >
                {CATEGORY_LABEL[item] ?? item}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <section>
        <SectionHeader
          title={filter === 'achieved' ? '달성한 업적' : filter === 'locked' ? '도전 중인 업적' : '전체 업적'}
          subtitle={`${filtered.length}개`}
          action={
            <Link href="/stamps" className="text-[11px] font-semibold text-steel hover:text-white">
              스탬프 도감 →
            </Link>
          }
        />
        {filtered.length === 0 ? (
          <EmptyState
            icon="🏅"
            title={achievements.length === 0 ? '등록된 업적이 없습니다' : '조건에 맞는 업적이 없습니다'}
            description={
              achievements.length === 0
                ? '운영진이 업적을 등록하면 자동으로 표시됩니다.'
                : '다른 필터를 눌러 전체 업적을 확인해 보세요.'
            }
          />
        ) : (
          <div className="space-y-2">
            {filtered.map((item) => {
              const prog = progress[item.id];
              const achieved = Boolean(prog?.achieved_at);
              const current = Math.min(prog?.current_value ?? 0, item.threshold);
              const ratio = percent(current, item.threshold);
              const tier = item.tier ?? 'bronze';

              return (
                <div
                  key={item.id}
                  className={`relative overflow-hidden rounded-2xl border p-3.5 ${
                    achieved
                      ? 'border-amber-400/25 bg-gradient-to-r from-amber-400/[0.07] to-transparent'
                      : 'border-white/[0.06] bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border bg-gradient-to-br text-2xl ${
                        achieved ? TIER_RING[tier] : 'border-white/10 from-white/[0.04] to-transparent opacity-45 grayscale'
                      }`}
                    >
                      {item.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.image_url}
                          alt={item.title}
                          className={`h-full w-full rounded-2xl object-cover ${achieved ? '' : 'opacity-50'}`}
                        />
                      ) : (
                        item.icon
                      )}
                      {!achieved ? (
                        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-charcoal-950 bg-charcoal-800 text-steel">
                          <LockIcon className="h-3 w-3" />
                        </span>
                      ) : null}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className={`truncate text-[13px] font-extrabold ${achieved ? 'text-white' : 'text-white/75'}`}>
                          {item.title}
                        </p>
                        <Badge tone={TIER_TONE[tier]}>{TIER_LABEL[tier]}</Badge>
                        {achieved ? <Badge tone="green">달성</Badge> : null}
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-steel">
                        {item.description ?? achievementConditionText(item.condition_type, item.threshold)}
                      </p>
                      <p className="mt-1 text-[10px] font-semibold text-steel/80">
                        조건 · {achievementConditionText(item.condition_type, item.threshold)}
                      </p>

                      {achieved ? (
                        <p className="mt-1.5 text-[10.5px] font-semibold text-emerald-300">
                          {prog?.achieved_at ? `${formatDate(prog.achieved_at)} 달성` : '달성 완료'}
                          {item.points_reward > 0 ? ` · +${formatNumber(item.points_reward)}P` : ''}
                        </p>
                      ) : (
                        <div className="mt-2 flex items-center gap-2">
                          <ProgressBar value={ratio} className="h-1.5 flex-1" />
                          <span className="shrink-0 text-[9.5px] font-bold text-steel">
                            {current}/{item.threshold}
                          </span>
                        </div>
                      )}
                    </div>

                    {!achieved && item.points_reward > 0 ? (
                      <span className="shrink-0 text-[10.5px] font-extrabold text-steel/70">
                        +{formatNumber(item.points_reward)}P
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <p className="pb-2 text-center text-[10.5px] leading-relaxed text-steel">
        업적은 서버가 조건을 확인해 한 번만 지급합니다 · 같은 업적은 다시 지급되지 않습니다
      </p>
    </div>
  );
}
