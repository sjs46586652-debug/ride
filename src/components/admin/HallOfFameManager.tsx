'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, EmptyState, SectionHeader } from '@/components/ui';
import { PlusIcon, RefreshIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  HALL_CATEGORY_LABEL,
  type HallCategory,
  type HallOfFameEntry,
  type HallOfFameLog,
} from '@/lib/types';
import { formatDateTime, formatNumber } from '@/lib/utils';

const CATEGORIES: HallCategory[] = ['monthly', 'event', 'achievement', 'special'];

interface Member {
  id: string;
  nickname: string;
  avatar_url: string | null;
}

interface Draft {
  category: HallCategory;
  period_label: string;
  title: string;
  user_id: string;
  nickname_snapshot: string;
  avatar_snapshot: string;
  rank_no: number;
  points: number;
  badge: string;
  memo: string;
  is_visible: boolean;
}

function previousMonth(): string {
  const now = new Date();
  const date = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

const EMPTY_DRAFT: Draft = {
  category: 'monthly',
  period_label: previousMonth(),
  title: '',
  user_id: '',
  nickname_snapshot: '',
  avatar_snapshot: '',
  rank_no: 1,
  points: 0,
  badge: '🏆',
  memo: '',
  is_visible: true,
};

export function HallOfFameManager() {
  const [entries, setEntries] = useState<HallOfFameEntry[]>([]);
  const [logs, setLogs] = useState<HallOfFameLog[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(previousMonth());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const [entryRes, logRes, memberRes] = await Promise.all([
        supabase
          .from('hall_of_fame')
          .select('*')
          .order('period_label', { ascending: false })
          .order('rank_no', { ascending: true })
          .limit(200),
        supabase
          .from('hall_of_fame_logs')
          .select('*, actor:profiles(id, nickname)')
          .order('created_at', { ascending: false })
          .limit(30),
        supabase
          .from('profiles')
          .select('id, nickname, avatar_url')
          .eq('status', 'approved')
          .order('nickname', { ascending: true })
          .limit(300),
      ]);
      if (entryRes.error) throw entryRes.error;
      setEntries((entryRes.data ?? []) as HallOfFameEntry[]);
      setLogs((logRes.data ?? []) as unknown as HallOfFameLog[]);
      setMembers((memberRes.data ?? []) as Member[]);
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

  const runSnapshot = async () => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      setError('연월을 YYYY-MM 형식으로 입력해 주세요. (예: 2026-11)');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('snapshot_monthly_ranking', {
        p_year_month: month,
      });
      if (rpcError) throw rpcError;
      const result = data as { ranked_users?: number; top3?: Array<{ nickname: string; rank_no: number; points: number }> };
      const top = (result?.top3 ?? [])
        .map((row) => `${row.rank_no}위 ${row.nickname}(${formatNumber(row.points)}P)`)
        .join(', ');
      setNotice(
        `${month} 집계 완료 · 참여 ${result?.ranked_users ?? 0}명${top ? ` · ${top}` : ''} (1~3위는 명예의 전당에 자동 등록)`
      );
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const startCreate = () => {
    setCreating(true);
    setEditingId(null);
    setDraft({ ...EMPTY_DRAFT, period_label: previousMonth() });
    setNotice(null);
    setError(null);
  };

  const startEdit = (entry: HallOfFameEntry) => {
    setCreating(false);
    setEditingId(entry.id);
    setDraft({
      category: entry.category,
      period_label: entry.period_label,
      title: entry.title,
      user_id: entry.user_id ?? '',
      nickname_snapshot: entry.nickname_snapshot,
      avatar_snapshot: entry.avatar_snapshot ?? '',
      rank_no: entry.rank_no,
      points: entry.points,
      badge: entry.badge ?? '',
      memo: entry.memo ?? '',
      is_visible: entry.is_visible,
    });
    setNotice(null);
    setError(null);
  };

  const pickMember = (memberId: string) => {
    const member = members.find((item) => item.id === memberId);
    setDraft((prev) => ({
      ...prev,
      user_id: memberId,
      nickname_snapshot: member ? member.nickname : prev.nickname_snapshot,
      avatar_snapshot: member?.avatar_url ?? prev.avatar_snapshot,
    }));
  };

  const save = async () => {
    if (!draft.title.trim() || !draft.period_label.trim() || !draft.nickname_snapshot.trim()) {
      setError('제목·기간·수상자 이름은 필수입니다.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const payload = {
        category: draft.category,
        period_label: draft.period_label.trim(),
        title: draft.title.trim(),
        user_id: draft.user_id || null,
        nickname_snapshot: draft.nickname_snapshot.trim(),
        avatar_snapshot: draft.avatar_snapshot.trim() || null,
        rank_no: Math.max(1, Number(draft.rank_no) || 1),
        points: Math.max(0, Number(draft.points) || 0),
        badge: draft.badge.trim() || null,
        memo: draft.memo.trim() || null,
        is_visible: draft.is_visible,
      };
      if (editingId) {
        const { error: updateError } = await supabase.from('hall_of_fame').update(payload).eq('id', editingId);
        if (updateError) throw updateError;
        setNotice('수상 기록을 수정했습니다. (수정 이력이 자동 저장됩니다)');
      } else {
        const { error: insertError } = await supabase.from('hall_of_fame').insert(payload);
        if (insertError) {
          if (insertError.code === '23505') throw new Error('같은 분류·기간·순위에 이미 등록된 기록이 있습니다.');
          throw insertError;
        }
        setNotice('수상 기록을 등록했습니다.');
      }
      setCreating(false);
      setEditingId(null);
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (entry: HallOfFameEntry) => {
    if (
      typeof window !== 'undefined' &&
      !window.confirm(`${entry.period_label} ${entry.nickname_snapshot} 기록을 삭제할까요?\n삭제 이력은 로그에 보존됩니다.`)
    ) {
      return;
    }
    setBusy(true);
    try {
      const supabase = getSupabase();
      const { error: deleteError } = await supabase.from('hall_of_fame').delete().eq('id', entry.id);
      if (deleteError) throw deleteError;
      setNotice('기록을 삭제했습니다. (이력 보존)');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const grouped = useMemo(() => {
    const map = new Map<string, HallOfFameEntry[]>();
    for (const entry of entries) {
      const key = `${entry.category}:${entry.period_label}`;
      map.set(key, [...(map.get(key) ?? []), entry]);
    }
    return [...map.entries()];
  }, [entries]);

  const ACTION_LABEL: Record<HallOfFameLog['action'], string> = {
    create: '등록',
    update: '수정',
    delete: '삭제',
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <section className="card-pad space-y-3">
        <div>
          <p className="text-[12.5px] font-bold text-white">월간 랭킹 스냅샷 집계</p>
          <p className="mt-0.5 text-[10.5px] leading-relaxed text-steel">
            지정한 달의 포인트·스탬프·퀘스트를 집계해 월간 순위를 확정하고, 1~3위를 명예의 전당에 자동 등록합니다.
            (같은 달을 다시 돌려도 중복 등록되지 않습니다)
          </p>
        </div>
        <div className="flex gap-2">
          <input
            className="input-sm flex-1"
            value={month}
            onChange={(event) => setMonth(event.target.value)}
            placeholder="2026-11"
            aria-label="집계 연월"
          />
          <button type="button" className="btn-primary shrink-0 px-3 py-2 text-[11.5px]" onClick={() => void runSnapshot()} disabled={busy}>
            <RefreshIcon className="h-4 w-4" /> {busy ? '집계 중…' : '집계 실행'}
          </button>
        </div>
      </section>

      <div className="flex items-center justify-between gap-2">
        <SectionHeader title="수상 기록 관리" subtitle={`${grouped.length}개 기간 · ${entries.length}건`} />
        <button type="button" className="btn-ghost shrink-0 px-3 py-2 text-[11.5px]" onClick={startCreate} disabled={busy}>
          <PlusIcon className="h-4 w-4" /> 직접 등록
        </button>
      </div>

      {creating || editingId ? (
        <section className="card-pad space-y-3">
          <p className="text-[12.5px] font-bold text-white">{creating ? '수상 기록 등록' : '수상 기록 수정'}</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">분류</label>
              <select
                className="input-sm"
                value={draft.category}
                onChange={(event) => setDraft({ ...draft, category: event.target.value as HallCategory })}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {HALL_CATEGORY_LABEL[category]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">기간 / 이벤트명</label>
              <input
                className="input-sm"
                value={draft.period_label}
                onChange={(event) => setDraft({ ...draft, period_label: event.target.value })}
                maxLength={40}
              />
            </div>
          </div>
          <div>
            <label className="label">제목</label>
            <input
              className="input-sm"
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              placeholder="2026년 11월 랭킹"
              maxLength={60}
            />
          </div>
          <div>
            <label className="label">회원 연결 (선택 — 이름·사진 자동 입력)</label>
            <select className="input-sm" value={draft.user_id} onChange={(event) => pickMember(event.target.value)}>
              <option value="">연결 안 함 (직접 입력)</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.nickname}
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="label">수상자 이름 (스냅샷)</label>
              <input
                className="input-sm"
                value={draft.nickname_snapshot}
                onChange={(event) => setDraft({ ...draft, nickname_snapshot: event.target.value })}
                maxLength={20}
              />
            </div>
            <div>
              <label className="label">프로필 사진 URL (스냅샷)</label>
              <input
                className="input-sm"
                value={draft.avatar_snapshot}
                onChange={(event) => setDraft({ ...draft, avatar_snapshot: event.target.value })}
                placeholder="https://…"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="label">순위</label>
              <input
                type="number"
                className="input-sm"
                min={1}
                value={draft.rank_no}
                onChange={(event) => setDraft({ ...draft, rank_no: Number(event.target.value) })}
              />
            </div>
            <div>
              <label className="label">포인트</label>
              <input
                type="number"
                className="input-sm"
                min={0}
                value={draft.points}
                onChange={(event) => setDraft({ ...draft, points: Number(event.target.value) })}
              />
            </div>
            <div>
              <label className="label">배지</label>
              <input
                className="input-sm"
                value={draft.badge}
                onChange={(event) => setDraft({ ...draft, badge: event.target.value })}
                maxLength={4}
              />
            </div>
          </div>
          <div>
            <label className="label">메모 (선택)</label>
            <input
              className="input-sm"
              value={draft.memo}
              onChange={(event) => setDraft({ ...draft, memo: event.target.value })}
              placeholder="월간 랭킹 1위 / 이벤트 우승"
              maxLength={80}
            />
          </div>
          <label className="flex items-center gap-2 text-[11.5px] text-white/80">
            <input
              type="checkbox"
              checked={draft.is_visible}
              onChange={(event) => setDraft({ ...draft, is_visible: event.target.checked })}
            />
            회원에게 공개
          </label>
          <div className="flex gap-2">
            <button type="button" className="btn-primary flex-1 text-[12px]" onClick={() => void save()} disabled={busy}>
              {busy ? '저장 중…' : '저장'}
            </button>
            <button
              type="button"
              className="btn-ghost flex-1 text-[12px]"
              onClick={() => {
                setCreating(false);
                setEditingId(null);
              }}
              disabled={busy}
            >
              취소
            </button>
          </div>
        </section>
      ) : null}

      {loading ? (
        <div className="skeleton h-40 w-full" />
      ) : entries.length === 0 ? (
        <EmptyState
          icon="🏆"
          title="등록된 수상 기록이 없습니다"
          description="위의 '집계 실행'을 누르면 지난달 1~3위가 자동 등록됩니다."
        />
      ) : (
        <div className="space-y-2">
          {grouped.map(([key, group]) => (
            <div key={key} className="card overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-white/[0.05] px-3 py-2">
                <p className="truncate text-[11.5px] font-bold text-white">
                  {HALL_CATEGORY_LABEL[group[0].category]} · {group[0].period_label}
                </p>
                <Badge tone="gray">{group.length}명</Badge>
              </div>
              <div className="divide-y divide-white/[0.04]">
                {group
                  .sort((a, b) => a.rank_no - b.rank_no)
                  .map((entry) => (
                    <div key={entry.id} className="flex items-center gap-2 px-3 py-2.5">
                      <span className="shrink-0 text-[13px]">{entry.badge ?? '🏅'}</span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11.5px] font-bold text-white">
                          {entry.rank_no}위 · {entry.nickname_snapshot}
                          {!entry.is_visible ? <span className="ml-1 text-[9px] text-rose-300">비공개</span> : null}
                        </p>
                        <p className="truncate text-[9.5px] text-steel">
                          {entry.title} · {formatNumber(entry.points)}P {entry.user_id ? '' : '· 탈퇴/미연결'}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(entry)}
                          className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] font-bold text-white/80"
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(entry)}
                          className="rounded-lg border border-rose-500/25 bg-rose-500/10 px-2 py-1 text-[10px] font-bold text-rose-300"
                          disabled={busy}
                        >
                          삭제
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <section>
        <SectionHeader title="수정 · 삭제 이력" subtitle="최근 30건" />
        {logs.length === 0 ? (
          <div className="card px-4 py-5 text-center text-[11px] text-steel">이력이 없습니다.</div>
        ) : (
          <div className="card divide-y divide-white/[0.05]">
            {logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 px-4 py-2.5">
                <Badge tone={log.action === 'delete' ? 'red' : log.action === 'update' ? 'blue' : 'green'}>
                  {ACTION_LABEL[log.action]}
                </Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] text-white/85">
                    {String(
                      (log.snapshot as Record<string, unknown>)?.title ??
                        ((log.snapshot as Record<string, unknown>)?.after as Record<string, unknown>)?.title ??
                        '기록'
                    )}
                  </p>
                  <p className="text-[9.5px] text-steel">
                    {log.actor?.nickname ?? '시스템'} · {formatDateTime(log.created_at)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="pb-2 text-[10.5px] leading-relaxed text-steel">
        삭제해도 원본 내용은 이력(snapshot)에 남아 추적할 수 있습니다. 회원이 탈퇴해도 이름·사진 스냅샷은 유지됩니다.
      </p>
    </div>
  );
}
