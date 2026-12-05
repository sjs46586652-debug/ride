'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Badge, EmptyState, Modal, ProgressBar, ProgressRing, ScreenLoader, SectionHeader } from '@/components/ui';
import { LockIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import type { Achievement, Season, Stamp, UserAchievement, UserStamp } from '@/lib/types';
import { formatDate, formatPoints, percent } from '@/lib/utils';

export default function StampsPage() {
  return (
    <RequireAuth>
      <StampBook />
    </RequireAuth>
  );
}

const RARITY_LABEL: Record<Stamp['rarity'], { label: string; tone: 'gray' | 'blue' | 'purple' | 'ember' }> = {
  common: { label: '일반', tone: 'gray' },
  rare: { label: '레어', tone: 'blue' },
  epic: { label: '에픽', tone: 'purple' },
  legendary: { label: '레전드', tone: 'ember' },
};

function StampBook() {
  const { profile } = useAuth();
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [seasonId, setSeasonId] = useState<string | null>(null);
  const [stamps, setStamps] = useState<Stamp[]>([]);
  const [owned, setOwned] = useState<UserStamp[]>([]);
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [userAchievements, setUserAchievements] = useState<UserAchievement[]>([]);
  const [approvedQuests, setApprovedQuests] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeStamp, setActiveStamp] = useState<Stamp | null>(null);

  useEffect(() => {
    if (!profile) return;
    let alive = true;
    void (async () => {
      try {
        const supabase = getSupabase();
        const { data } = await supabase.from('seasons').select('*').order('start_date', { ascending: false });
        if (!alive) return;
        const list = (data ?? []) as Season[];
        setSeasons(list);
        setSeasonId((list.find((s) => s.is_current) ?? list[0])?.id ?? null);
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
    try {
      const supabase = getSupabase();
      let stampQuery = supabase.from('stamps').select('*').order('sort_order', { ascending: true });
      if (seasonId) stampQuery = stampQuery.eq('season_id', seasonId);

      const [stampsRes, ownedRes, achievRes, userAchievRes, questsRes] = await Promise.all([
        stampQuery,
        supabase.from('user_stamps').select('*, stamp:stamps(*)').eq('user_id', profile.id),
        supabase.from('achievements').select('*').order('sort_order', { ascending: true }),
        supabase.from('user_achievements').select('*').eq('user_id', profile.id),
        supabase
          .from('submissions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', profile.id)
          .eq('status', 'approved'),
      ]);

      setStamps((stampsRes.data ?? []) as Stamp[]);
      setOwned((ownedRes.data ?? []) as UserStamp[]);
      setAchievements((achievRes.data ?? []) as Achievement[]);
      setUserAchievements((userAchievRes.data ?? []) as UserAchievement[]);
      setApprovedQuests(questsRes.count ?? 0);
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

  const ownedMap = useMemo(() => {
    const map = new Map<string, UserStamp>();
    for (const item of owned) map.set(item.stamp_id, item);
    return map;
  }, [owned]);

  const earnedCount = stamps.filter((stamp) => ownedMap.has(stamp.id)).length;
  const earnedAchievements = useMemo(() => {
    const ids = new Set(userAchievements.map((item) => item.achievement_id));
    return new Set(ids);
  }, [userAchievements]);

  if (loading) return <ScreenLoader label="도감 펼치는 중…" />;

  const achievementValue = (achievement: Achievement): number => {
    if (achievement.condition_type === 'stamps') return owned.length;
    if (achievement.condition_type === 'points') return profile?.points ?? 0;
    return approvedQuests;
  };

  return (
    <div className="animate-fade-up space-y-5">
      <header>
        <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">STAMP BOOK</p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">스탬프 도감</h1>
        <p className="mt-1 text-[12px] text-steel">라이딩으로 모은 스탬프와 업적을 확인하세요</p>
      </header>

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">{error}</div>
      ) : null}

      <section className="card-pad flex items-center gap-5">
        <ProgressRing
          value={percent(earnedCount, stamps.length)}
          size={110}
          stroke={9}
          label={`${earnedCount}`}
          sublabel={`/ ${stamps.length} 스탬프`}
        />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-white">컬렉션 완성도</p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-steel">
            {stamps.length === 0
              ? '이 시즌에 등록된 스탬프가 없습니다.'
              : earnedCount === stamps.length
                ? '이번 시즌 모든 스탬프를 모았습니다! 🏆'
                : `${stamps.length - earnedCount}개의 스탬프가 남았습니다.`}
          </p>
          <div className="mt-3 flex gap-2">
            <Badge tone="ember">총 {stamps.length}종</Badge>
            <Badge tone="green">획득 {earnedCount}</Badge>
            <Badge tone="gray">미획득 {Math.max(0, stamps.length - earnedCount)}</Badge>
          </div>
        </div>
      </section>

      {seasons.length > 0 ? (
        <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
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
            </button>
          ))}
        </div>
      ) : null}

      {/* 스탬프 그리드 */}
      {stamps.length === 0 ? (
        <EmptyState icon="🎫" title="스탬프가 준비 중입니다" description="운영진이 시즌 스탬프를 등록하면 여기에 표시됩니다." />
      ) : (
        <div className="grid grid-cols-3 gap-2.5">
          {stamps.map((stamp) => {
            const earned = ownedMap.get(stamp.id);
            const rarity = RARITY_LABEL[stamp.rarity];
            return (
              <button
                key={stamp.id}
                type="button"
                onClick={() => setActiveStamp(stamp)}
                className={`relative flex flex-col items-center overflow-hidden rounded-2xl border px-2 py-4 text-center transition active:scale-[0.98] ${
                  earned
                    ? 'border-ember-500/30 bg-gradient-to-b from-ember-500/[0.14] to-transparent'
                    : 'border-white/[0.06] bg-white/[0.02]'
                }`}
              >
                {earned ? (
                  <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
                ) : (
                  <LockIcon className="absolute right-2 top-2 h-3.5 w-3.5 text-steel/60" />
                )}
                <span className={`text-3xl ${earned ? '' : 'opacity-25 grayscale'}`}>{stamp.icon}</span>
                <span className={`mt-2 w-full truncate text-[11px] font-bold ${earned ? 'text-white' : 'text-steel'}`}>
                  {stamp.name}
                </span>
                <span className="mt-1">
                  {earned ? (
                    <Badge tone={rarity.tone}>{rarity.label}</Badge>
                  ) : (
                    <span className="text-[9.5px] text-steel/70">미획득</span>
                  )}
                </span>
                {earned ? (
                  <span className="mt-1 text-[9px] text-steel/80">{formatDate(earned.acquired_at)}</span>
                ) : null}
              </button>
            );
          })}
        </div>
      )}

      {/* 업적 */}
      <section>
        <SectionHeader
          title="업적 배지"
          subtitle={`${earnedAchievements.size} / ${achievements.length} 달성`}
        />
        <div className="space-y-2">
          {achievements.map((achievement) => {
            const earned = earnedAchievements.has(achievement.id);
            const value = achievementValue(achievement);
            const progress = percent(value, achievement.threshold);
            return (
              <div
                key={achievement.id}
                className={`flex items-center gap-3 rounded-2xl border p-3 ${
                  earned ? 'border-amber-400/25 bg-amber-400/[0.06]' : 'border-white/[0.06] bg-white/[0.02]'
                }`}
              >
                <span
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl ${
                    earned ? 'bg-amber-400/15' : 'bg-white/[0.04] opacity-40 grayscale'
                  }`}
                >
                  {achievement.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className={`truncate text-[12.5px] font-bold ${earned ? 'text-white' : 'text-white/70'}`}>
                      {achievement.title}
                    </p>
                    {earned ? <Badge tone="ember">달성</Badge> : null}
                  </div>
                  <p className="mt-0.5 truncate text-[10.5px] text-steel">{achievement.description}</p>
                  {!earned ? (
                    <div className="mt-1.5 flex items-center gap-2">
                      <ProgressBar value={progress} className="h-1.5 flex-1" />
                      <span className="text-[9.5px] text-steel">
                        {Math.min(value, achievement.threshold)}/{achievement.threshold}
                      </span>
                    </div>
                  ) : null}
                </div>
                {achievement.points_reward > 0 ? (
                  <span className={`shrink-0 text-[11px] font-extrabold ${earned ? 'text-amber-300' : 'text-steel/60'}`}>
                    +{formatPoints(achievement.points_reward)}
                  </span>
                ) : null}
              </div>
            );
          })}
          {achievements.length === 0 ? (
            <p className="card px-4 py-6 text-center text-[11.5px] text-steel">등록된 업적이 없습니다.</p>
          ) : null}
        </div>
      </section>

      {/* 스탬프 상세 */}
      <Modal open={!!activeStamp} onClose={() => setActiveStamp(null)} title="스탬프 정보" size="sm">
        {activeStamp ? (
          <div className="pb-2 text-center">
            <span
              className={`inline-flex h-24 w-24 items-center justify-center rounded-3xl border text-5xl ${
                ownedMap.has(activeStamp.id)
                  ? 'border-ember-500/30 bg-ember-500/10'
                  : 'border-white/10 bg-white/[0.03] opacity-50 grayscale'
              }`}
            >
              {activeStamp.icon}
            </span>
            <h3 className="mt-4 text-base font-extrabold text-white">{activeStamp.name}</h3>
            <div className="mt-2 flex justify-center gap-1.5">
              <Badge tone={RARITY_LABEL[activeStamp.rarity].tone}>{RARITY_LABEL[activeStamp.rarity].label}</Badge>
              {ownedMap.has(activeStamp.id) ? <Badge tone="green">획득 완료</Badge> : <Badge tone="gray">미획득</Badge>}
            </div>
            <p className="mt-3 text-[12px] leading-relaxed text-steel">
              {activeStamp.description ?? '현장에서 사진을 인증하면 획득할 수 있습니다.'}
            </p>
            {ownedMap.get(activeStamp.id) ? (
              <p className="mt-3 text-[11px] text-emerald-300">
                {formatDate(ownedMap.get(activeStamp.id)!.acquired_at)} 획득
              </p>
            ) : (
              <p className="mt-3 text-[11px] text-steel">해당 스탬프가 걸린 퀘스트를 완료해 보세요.</p>
            )}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
