'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, EmptyState, SectionHeader } from '@/components/ui';
import { PlusIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  CATEGORY_LABEL,
  TIER_LABEL,
  TIER_TONE,
  achievementConditionText,
  type Achievement,
  type AchievementCategory,
  type AchievementCondition,
  type AchievementTier,
} from '@/lib/types';
import { formatNumber } from '@/lib/utils';

const TIERS: AchievementTier[] = ['bronze', 'silver', 'gold', 'platinum', 'legend'];
const CATEGORIES: AchievementCategory[] = ['quest', 'stamp', 'point', 'social', 'event', 'special'];
const CONDITIONS: Array<{ value: AchievementCondition; label: string }> = [
  { value: 'quests', label: '퀘스트 완료 수' },
  { value: 'stamps', label: '스탬프·배지 수' },
  { value: 'points', label: '누적 포인트' },
  { value: 'streak', label: '연속 활동 주 수' },
  { value: 'event', label: '이벤트 퀘스트 완료 수' },
];

interface Draft {
  code: string;
  title: string;
  description: string;
  icon: string;
  tier: AchievementTier;
  category: AchievementCategory;
  condition_type: AchievementCondition;
  threshold: number;
  points_reward: number;
  sort_order: number;
  image_url: string;
  is_active: boolean;
}

const EMPTY_DRAFT: Draft = {
  code: '',
  title: '',
  description: '',
  icon: '🏅',
  tier: 'bronze',
  category: 'quest',
  condition_type: 'quests',
  threshold: 1,
  points_reward: 0,
  sort_order: 200,
  image_url: '',
  is_active: true,
};

export function AchievementManager() {
  const [items, setItems] = useState<Achievement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const { data, error: listError } = await supabase
        .from('achievements')
        .select('*')
        .order('sort_order', { ascending: true });
      if (listError) throw listError;
      setItems((data ?? []) as Achievement[]);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const startEdit = (item: Achievement) => {
    setCreating(false);
    setEditingId(item.id);
    setDraft({
      code: item.code,
      title: item.title,
      description: item.description ?? '',
      icon: item.icon,
      tier: item.tier ?? 'bronze',
      category: item.category ?? 'quest',
      condition_type: item.condition_type,
      threshold: item.threshold,
      points_reward: 0,
      sort_order: item.sort_order,
      image_url: item.image_url ?? '',
      is_active: item.is_active !== false,
    });
    setNotice(null);
    setError(null);
  };

  const startCreate = () => {
    setEditingId(null);
    setCreating(true);
    setDraft({ ...EMPTY_DRAFT, sort_order: (items[items.length - 1]?.sort_order ?? 100) + 10 });
    setNotice(null);
    setError(null);
  };

  const cancel = () => {
    setEditingId(null);
    setCreating(false);
  };

  const save = async () => {
    if (!draft.title.trim()) {
      setError('업적 이름을 입력해 주세요.');
      return;
    }
    if (!draft.code.trim() || !/^[a-z0-9_]{2,40}$/.test(draft.code.trim())) {
      setError('코드는 영문 소문자·숫자·밑줄 2~40자로 입력해 주세요. (예: winter_rider)');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const payload = {
        code: draft.code.trim(),
        title: draft.title.trim(),
        description: draft.description.trim() || null,
        icon: draft.icon.trim() || '🏅',
        tier: draft.tier,
        category: draft.category,
        condition_type: draft.condition_type,
        threshold: Math.max(1, Number(draft.threshold) || 1),
        points_reward: 0,
        sort_order: Number(draft.sort_order) || 0,
        image_url: draft.image_url.trim() || null,
        is_active: draft.is_active,
      };

      if (editingId) {
        const { error: updateError } = await supabase.from('achievements').update(payload).eq('id', editingId);
        if (updateError) throw updateError;
        setNotice('업적을 수정했습니다.');
      } else {
        const { error: insertError } = await supabase.from('achievements').insert(payload);
        if (insertError) throw insertError;
        setNotice('새 업적을 만들었습니다. 조건을 달성한 회원에게 다음 승인 시 자동 지급됩니다.');
      }
      cancel();
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (item: Achievement) => {
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: updateError } = await supabase
        .from('achievements')
        .update({ is_active: item.is_active === false })
        .eq('id', item.id);
      if (updateError) throw updateError;
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: Achievement) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`'${item.title}' 업적을 삭제할까요?\n회원이 받은 이 업적 기록도 함께 사라집니다. (비활성화를 권장)`)
    ) {
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('achievements').delete().eq('id', item.id);
      if (deleteError) throw deleteError;
      setNotice('업적을 삭제했습니다.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const activeCount = useMemo(() => items.filter((item) => item.is_active !== false).length, [items]);

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[10.5px] leading-relaxed text-steel">
        🏅 업적은 <span className="text-white/85">배지와 기록만 지급</span>하며 포인트는 지급하지 않습니다. (업적 보상은 항상 0P)
      </div>

      <div className="flex items-center justify-between gap-2">
        <SectionHeader title="업적 관리" subtitle={`전체 ${items.length}종 · 사용 중 ${activeCount}종`} />
        <button type="button" className="btn-primary shrink-0 px-3 py-2 text-[11.5px]" onClick={startCreate} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 새 업적
        </button>
      </div>

      {creating || editingId ? (
        <section className="card-pad space-y-3">
          <p className="text-[12.5px] font-bold text-white">{creating ? '새 업적 만들기' : '업적 수정'}</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">코드 (고유)</label>
              <input
                className="input-sm"
                value={draft.code}
                onChange={(event) => setDraft({ ...draft, code: event.target.value.toLowerCase() })}
                placeholder="winter_rider"
                maxLength={40}
                disabled={Boolean(editingId)}
              />
            </div>
            <div>
              <label className="label">아이콘 (이모지)</label>
              <input
                className="input-sm"
                value={draft.icon}
                onChange={(event) => setDraft({ ...draft, icon: event.target.value })}
                maxLength={4}
              />
            </div>
          </div>
          <div>
            <label className="label">이름</label>
            <input
              className="input-sm"
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              maxLength={30}
            />
          </div>
          <div>
            <label className="label">설명</label>
            <input
              className="input-sm"
              value={draft.description}
              onChange={(event) => setDraft({ ...draft, description: event.target.value })}
              maxLength={120}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">등급</label>
              <select
                className="input-sm"
                value={draft.tier}
                onChange={(event) => setDraft({ ...draft, tier: event.target.value as AchievementTier })}
              >
                {TIERS.map((tier) => (
                  <option key={tier} value={tier}>
                    {TIER_LABEL[tier]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">분류</label>
              <select
                className="input-sm"
                value={draft.category}
                onChange={(event) => setDraft({ ...draft, category: event.target.value as AchievementCategory })}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {CATEGORY_LABEL[category]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label">조건</label>
              <select
                className="input-sm"
                value={draft.condition_type}
                onChange={(event) =>
                  setDraft({ ...draft, condition_type: event.target.value as AchievementCondition })
                }
              >
                {CONDITIONS.map((condition) => (
                  <option key={condition.value} value={condition.value}>
                    {condition.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">기준값</label>
              <input
                type="number"
                className="input-sm"
                value={draft.threshold}
                min={1}
                onChange={(event) => setDraft({ ...draft, threshold: Number(event.target.value) })}
              />
            </div>
            <div>
              <label className="label">보상 P</label>
              <div className="input-sm flex items-center justify-center text-[11px] font-bold text-steel">0P · 지급 안 함</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">정렬 순서</label>
              <input
                type="number"
                className="input-sm"
                value={draft.sort_order}
                onChange={(event) => setDraft({ ...draft, sort_order: Number(event.target.value) })}
              />
            </div>
            <div>
              <label className="label">배지 이미지 URL (선택)</label>
              <input
                className="input-sm"
                value={draft.image_url}
                onChange={(event) => setDraft({ ...draft, image_url: event.target.value })}
                placeholder="https://…"
              />
            </div>
          </div>
          <label className="flex items-center gap-2 text-[11.5px] text-white/80">
            <input
              type="checkbox"
              checked={draft.is_active}
              onChange={(event) => setDraft({ ...draft, is_active: event.target.checked })}
            />
            사용 중 (체크 해제하면 신규 지급이 멈춥니다)
          </label>
          <p className="text-[10.5px] text-steel">
            지급 조건 · {achievementConditionText(draft.condition_type, draft.threshold)}
            {draft.points_reward > 0 ? ` · +${formatNumber(draft.points_reward)}P` : ''}
          </p>
          <div className="flex gap-2">
            <button type="button" className="btn-primary flex-1 text-[12px]" onClick={() => void save()} disabled={busy}>
              {busy ? '저장 중…' : '저장'}
            </button>
            <button type="button" className="btn-ghost flex-1 text-[12px]" onClick={cancel} disabled={busy}>
              취소
            </button>
          </div>
        </section>
      ) : null}

      {loading ? (
        <div className="skeleton h-40 w-full" />
      ) : items.length === 0 ? (
        <EmptyState icon="🏅" title="등록된 업적이 없습니다" description="새 업적을 만들어 회원의 성취를 기록하세요." />
      ) : (
        <div className="space-y-2">
          {items.map((item) => (
            <div
              key={item.id}
              className={`card flex items-center gap-3 p-3 ${
                item.is_active === false ? 'opacity-60' : ''
              } ${editingId === item.id ? 'border-ember-500/40' : ''}`}
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-xl">
                {item.icon}
              </span>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-[12.5px] font-bold text-white">{item.title}</span>
                  <Badge tone={TIER_TONE[item.tier ?? 'bronze']}>{TIER_LABEL[item.tier ?? 'bronze']}</Badge>
                  {item.is_active === false ? <Badge tone="red">사용 중지</Badge> : null}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-steel">
                  {item.code} · {achievementConditionText(item.condition_type, item.threshold)}
                  {item.points_reward > 0 ? ` · +${formatNumber(item.points_reward)}P` : ''}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/80"
                >
                  수정
                </button>
                <button
                  type="button"
                  onClick={() => void toggleActive(item)}
                  className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/80"
                  disabled={busy}
                >
                  {item.is_active === false ? '사용' : '중지'}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(item)}
                  className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300"
                  disabled={busy}
                >
                  삭제
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <p className="pb-2 text-[10.5px] leading-relaxed text-steel">
        업적은 퀘스트 승인 시 서버(RPC)가 조건을 검사해 중복 없이 지급합니다. 지급과 동시에 알림·활동 피드가 자동으로 기록됩니다.
      </p>
    </div>
  );
}
