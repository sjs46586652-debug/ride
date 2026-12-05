'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { EmptyState, ProgressBar, ScreenLoader, SectionHeader } from '@/components/ui';
import { QuestCard } from '@/components/QuestCard';
import { getSupabase, readableError } from '@/lib/supabase';
import type { Quest, QuestType, Season, Submission } from '@/lib/types';
import { percent } from '@/lib/utils';

type TypeFilter = 'all' | QuestType;

const TYPE_FILTERS: Array<{ value: TypeFilter; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'visit', label: '방문 인증' },
  { value: 'special_photo', label: '특별 사진' },
  { value: 'cumulative', label: '누적 달성' },
  { value: 'completion', label: '완주 보너스' },
  { value: 'event', label: '이벤트' },
];

export default function QuestsPage() {
  return (
    <RequireAuth>
      <QuestList />
    </RequireAuth>
  );
}

function QuestList() {
  const { profile } = useAuth();
  const [quests, setQuests] = useState<Quest[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [season, setSeason] = useState<Season | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TypeFilter>('all');

  const load = useCallback(async () => {
    if (!profile) return;
    try {
      const supabase = getSupabase();
      const [seasonRes, questsRes, subsRes] = await Promise.all([
        supabase.from('seasons').select('*').eq('is_current', true).maybeSingle(),
        supabase.from('quests').select('*, stamp:stamps(*)').order('sort_order', { ascending: true }),
        supabase
          .from('submissions')
          .select('id, quest_id, status, reject_reason, created_at')
          .eq('user_id', profile.id)
          .order('created_at', { ascending: false }),
      ]);
      setSeason((seasonRes.data as Season | null) ?? null);
      setQuests((questsRes.data ?? []) as Quest[]);
      setSubmissions((subsRes.data ?? []) as Submission[]);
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

  const latestByQuest = useMemo(() => {
    const map = new Map<string, Submission>();
    for (const submission of submissions) {
      if (!map.has(submission.quest_id)) map.set(submission.quest_id, submission);
    }
    return map;
  }, [submissions]);

  const filtered = useMemo(
    () => quests.filter((quest) => filter === 'all' || quest.type === filter),
    [quests, filter]
  );

  const groups = useMemo(() => {
    const active = filtered.filter((q) => q.status === 'active');
    const upcoming = filtered.filter((q) => q.status === 'upcoming');
    const ended = filtered.filter((q) => q.status === 'completed' || q.status === 'ended');
    const doneCount = active.filter((q) => latestByQuest.get(q.id)?.status === 'approved').length;
    return { active, upcoming, ended, doneCount };
  }, [filtered, latestByQuest]);

  if (loading) return <ScreenLoader label="퀘스트 불러오는 중…" />;

  return (
    <div className="animate-fade-up space-y-5">
      <header>
        <p className="text-[11px] font-bold tracking-[0.2em] text-ember-500/90">QUESTS</p>
        <h1 className="mt-1 text-xl font-extrabold tracking-tight text-white">퀘스트</h1>
        <p className="mt-1 text-[12px] text-steel">
          {season ? season.title : '진행 중인 시즌이 없습니다'} · 사진 한 장으로 포인트와 스탬프를 획득하세요
        </p>
      </header>

      {error ? (
        <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-[12.5px] text-rose-200">
          {error}
        </div>
      ) : null}

      <section className="card-pad">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[12.5px] font-bold text-white">내 시즌 진행률</p>
            <p className="mt-0.5 text-[11px] text-steel">
              진행 중 퀘스트 {groups.doneCount}/{groups.active.length} 완료
            </p>
          </div>
          <span className="text-xl font-extrabold text-ember-400">
            {percent(groups.doneCount, groups.active.length)}%
          </span>
        </div>
        <ProgressBar value={percent(groups.doneCount, groups.active.length)} className="mt-3" />
      </section>

      {/* 유형 필터 */}
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {TYPE_FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              filter === item.value
                ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <Group title="진행 중" subtitle="지금 바로 참여할 수 있어요" quests={groups.active} latestByQuest={latestByQuest} />
      <Group title="오픈 예정" subtitle="곧 열리는 퀘스트" quests={groups.upcoming} latestByQuest={latestByQuest} />
      <Group title="지난 퀘스트" subtitle="종료된 퀘스트" quests={groups.ended} latestByQuest={latestByQuest} muted />

      {filtered.length === 0 ? (
        <EmptyState icon="🗺️" title="해당 유형의 퀘스트가 없습니다" description="다른 유형을 선택해 보세요." />
      ) : null}
    </div>
  );
}

function Group({
  title,
  subtitle,
  quests,
  latestByQuest,
  muted = false,
}: {
  title: string;
  subtitle: string;
  quests: Quest[];
  latestByQuest: Map<string, Submission>;
  muted?: boolean;
}) {
  if (quests.length === 0) return null;
  return (
    <section>
      <SectionHeader title={title} subtitle={subtitle} />
      <div className="space-y-2">
        {quests.map((quest) => (
          <QuestCard key={quest.id} quest={quest} submission={latestByQuest.get(quest.id)} muted={muted} />
        ))}
      </div>
    </section>
  );
}
