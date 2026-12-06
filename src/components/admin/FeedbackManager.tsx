'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, EmptyState, Modal, ScreenLoader } from '../ui';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  FEEDBACK_CATEGORY_LABEL,
  FEEDBACK_STATUS_LABEL,
  type FeedbackReport,
  type FeedbackStatus,
} from '@/lib/types';
import { formatDateTime, timeAgo } from '@/lib/utils';

/**
 * 관리자 콘솔 → 건의함 (v1.3.0 · 20번)
 * 회원 제보 목록 조회 · 상태 변경 · 답변 등록 (답변 시 회원에게 알림/푸시)
 */

const STATUS_TONE: Record<FeedbackStatus, 'blue' | 'ember' | 'green'> = {
  open: 'blue',
  in_progress: 'ember',
  resolved: 'green',
};

const FILTERS: Array<{ value: 'all' | FeedbackStatus; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'open', label: '접수' },
  { value: 'in_progress', label: '확인 중' },
  { value: 'resolved', label: '답변 완료' },
];

export function FeedbackManager({ onChanged }: { onChanged?: () => void }) {
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | FeedbackStatus>('all');
  const [unavailable, setUnavailable] = useState(false);
  const [target, setTarget] = useState<FeedbackReport | null>(null);
  const [status, setStatus] = useState<FeedbackStatus>('in_progress');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { data, error: selectError } = await getSupabase()
        .from('feedback_reports')
        .select('*, profile:profiles!feedback_reports_user_id_fkey(id, nickname, avatar_url)')
        .order('created_at', { ascending: false })
        .limit(100);
      if (selectError) throw selectError;
      setReports((data ?? []) as unknown as FeedbackReport[]);
      setUnavailable(false);
      setError(null);
    } catch (err) {
      const message = readableError(err);
      if (message.includes('feedback_reports') || message.includes('schema cache')) {
        setUnavailable(true);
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

  const counts = useMemo(
    () => ({
      all: reports.length,
      open: reports.filter((item) => item.status === 'open').length,
      in_progress: reports.filter((item) => item.status === 'in_progress').length,
      resolved: reports.filter((item) => item.status === 'resolved').length,
    }),
    [reports]
  );

  const visible = useMemo(
    () => (filter === 'all' ? reports : reports.filter((item) => item.status === filter)),
    [reports, filter]
  );

  const openTarget = (item: FeedbackReport) => {
    setTarget(item);
    setStatus(item.status === 'open' ? 'in_progress' : item.status);
    setReply(item.admin_reply ?? '');
  };

  const save = async (withReply: boolean) => {
    if (!target) return;
    if (withReply && reply.trim().length < 2) {
      setError('답변 내용을 2자 이상 적어 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { data, error: rpcError } = await getSupabase().rpc('reply_feedback', {
        p_feedback_id: target.id,
        p_status: withReply && status === 'open' ? 'resolved' : status,
        p_reply: withReply ? reply.trim() : null,
      });
      if (rpcError) throw rpcError;
      const result = data as { status?: string } | null;
      setNotice(
        withReply
          ? '답변을 등록하고 회원에게 알림을 보냈습니다.'
          : `상태를 ${FEEDBACK_STATUS_LABEL[(result?.status as FeedbackStatus) ?? status]} 로 바꿨습니다.`
      );
      setTarget(null);
      await load();
      onChanged?.();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <ScreenLoader label="제보 불러오는 중…" />;

  if (unavailable) {
    return (
      <div className="card-pad text-[12px] leading-relaxed text-steel">
        건의함은 DB 업데이트(v1.3.0 패치 · migration_v4.sql)를 실행하면 사용할 수 있습니다.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
        {FILTERS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => setFilter(item.value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
              filter === item.value
                ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            {item.label} {counts[item.value]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <EmptyState icon="🐞" title="제보가 없습니다" description="회원이 보낸 버그·건의가 이곳에 모입니다." />
      ) : (
        <div className="space-y-2">
          {visible.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => openTarget(item)}
              className="block w-full rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3 text-left transition hover:border-ember-500/30"
            >
              <div className="flex items-center gap-1.5">
                <Badge tone={item.category === 'bug' ? 'red' : item.category === 'feature' ? 'purple' : 'gray'}>
                  {FEEDBACK_CATEGORY_LABEL[item.category]}
                </Badge>
                <Badge tone={STATUS_TONE[item.status]}>{FEEDBACK_STATUS_LABEL[item.status]}</Badge>
                {item.admin_reply ? <span className="text-[10px] font-bold text-emerald-300">답변됨</span> : null}
                <span className="ml-auto shrink-0 text-[10px] text-steel">{timeAgo(item.created_at)}</span>
              </div>
              <p className="mt-1.5 truncate text-[12.5px] font-bold text-white/90">{item.title}</p>
              <p className="mt-0.5 line-clamp-1 text-[11px] text-steel">
                {item.profile?.nickname ?? '회원'} · {formatDateTime(item.created_at)}
                {item.app_version ? ` · v${item.app_version}` : ''}
                {item.platform ? ` · ${item.platform}` : ''}
              </p>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(target)}
        onClose={() => setTarget(null)}
        title="제보 확인 · 답변"
        size="lg"
        footer={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void save(false)}
              disabled={busy}
              className="btn-ghost flex-1 py-2.5 text-[12px] disabled:opacity-40"
            >
              상태만 변경
            </button>
            <button
              type="button"
              onClick={() => void save(true)}
              disabled={busy}
              className="btn-primary flex-1 py-2.5 text-[12px] disabled:opacity-40"
            >
              {busy ? '저장 중…' : '답변 등록 + 알림'}
            </button>
          </div>
        }
      >
        {target ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/[0.06] bg-charcoal-950/40 px-3 py-2.5">
              <p className="text-[12.5px] font-extrabold text-white">{target.title}</p>
              <p className="mt-0.5 text-[10.5px] text-steel">
                {target.profile?.nickname ?? '회원'} · {formatDateTime(target.created_at)}
                {target.app_version ? ` · v${target.app_version}` : ''}
                {target.platform ? ` · ${target.platform}` : ''}
              </p>
              <p className="mt-2 whitespace-pre-line text-[12px] leading-relaxed text-white/80">{target.content}</p>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold text-steel">상태</p>
              <div className="flex gap-1.5">
                {(['open', 'in_progress', 'resolved'] as FeedbackStatus[]).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setStatus(value)}
                    className={`flex-1 rounded-xl border px-2 py-2 text-[11px] font-bold transition ${
                      status === value
                        ? 'border-ember-500/50 bg-ember-500/15 text-ember-300'
                        : 'border-white/10 bg-white/[0.02] text-steel'
                    }`}
                  >
                    {FEEDBACK_STATUS_LABEL[value]}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-1.5 text-[11px] font-bold text-steel">답변 (회원에게 알림이 갑니다)</p>
              <textarea
                className="input min-h-[110px] resize-none"
                value={reply}
                onChange={(event) => setReply(event.target.value)}
                placeholder="예: v1.3.0 에서 수정했습니다. 업데이트 후에도 같은 증상이면 알려 주세요."
                maxLength={1000}
              />
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
