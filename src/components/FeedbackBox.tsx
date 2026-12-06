'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, SectionHeader } from './ui';
import { getSupabase, readableError } from '@/lib/supabase';
import {
  FEEDBACK_CATEGORY_LABEL,
  FEEDBACK_STATUS_LABEL,
  type FeedbackCategory,
  type FeedbackReport,
  type FeedbackStatus,
} from '@/lib/types';
import { formatDateTime } from '@/lib/utils';
import { APP_VERSION } from '@/lib/patchNotes';

/**
 * 1:1 버그 제보 · 건의함 (v1.3.0 · 20번) — 회원 화면
 * 작성 + 내 제보의 처리 상태·운영진 답변 확인
 */

const CATEGORIES: FeedbackCategory[] = ['bug', 'feature', 'etc'];

const STATUS_TONE: Record<FeedbackStatus, 'blue' | 'ember' | 'green'> = {
  open: 'blue',
  in_progress: 'ember',
  resolved: 'green',
};

export function FeedbackBox({ userId }: { userId: string }) {
  const [reports, setReports] = useState<FeedbackReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<FeedbackCategory>('bug');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [writing, setWriting] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    try {
      const { data, error: selectError } = await getSupabase()
        .from('feedback_reports')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(30);
      if (selectError) throw selectError;
      setReports((data ?? []) as FeedbackReport[]);
      setUnavailable(false);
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
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load]);

  const answered = useMemo(() => reports.filter((item) => item.admin_reply).length, [reports]);

  const submit = async () => {
    if (title.trim().length < 2) {
      setError('제목을 2자 이상 적어 주세요.');
      return;
    }
    if (content.trim().length < 5) {
      setError('내용을 5자 이상 적어 주세요.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const platform =
        typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
          ? 'android-web'
          : typeof navigator !== 'undefined' && /iPhone|iPad/i.test(navigator.userAgent)
            ? 'ios-web'
            : 'web';
      const { error: rpcError } = await getSupabase().rpc('submit_feedback', {
        p_category: category,
        p_title: title.trim(),
        p_content: content.trim(),
        p_app_version: APP_VERSION,
        p_platform: platform,
      });
      if (rpcError) throw rpcError;
      setTitle('');
      setContent('');
      setWriting(false);
      setNotice('제보를 보냈습니다. 운영진이 확인하고 답변을 남겨 드릴게요.');
      await load();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: FeedbackReport) => {
    if (!window.confirm('이 제보를 삭제할까요? (접수 상태일 때만 삭제할 수 있습니다)')) return;
    setBusy(true);
    try {
      const { error: deleteError } = await getSupabase().from('feedback_reports').delete().eq('id', item.id);
      if (deleteError) throw deleteError;
      setReports((prev) => prev.filter((row) => row.id !== item.id));
      setNotice('제보를 삭제했습니다.');
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="feedback" className="scroll-mt-20">
      <SectionHeader
        title="🐞 버그 제보 · 건의함"
        subtitle={
          loading
            ? '불러오는 중…'
            : reports.length > 0
              ? `내 제보 ${reports.length}건 · 답변 완료 ${answered}건`
              : '불편한 점·바라는 기능을 1:1로 보내 주세요'
        }
        action={
          unavailable ? null : (
            <button
              type="button"
              onClick={() => setWriting((prev) => !prev)}
              className="text-[11px] font-bold text-ember-300 hover:text-ember-200"
            >
              {writing ? '닫기' : '✍️ 새 제보'}
            </button>
          )
        }
      />

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      {unavailable ? (
        <div className="card-pad text-[11.5px] leading-relaxed text-steel">
          건의함은 DB 업데이트(v1.3.0 패치) 후 사용할 수 있습니다.
        </div>
      ) : (
        <>
          {(writing || reports.length === 0) && !loading ? (
            <div className="card-pad">
              <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1">
                {CATEGORIES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setCategory(item)}
                    className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                      category === item
                        ? 'border-ember-500/50 bg-ember-500/20 text-ember-200'
                        : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
                    }`}
                  >
                    {item === 'bug' ? '🐞' : item === 'feature' ? '💡' : '💬'} {FEEDBACK_CATEGORY_LABEL[item]}
                  </button>
                ))}
              </div>
              <input
                className="input mt-2.5"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="제목 (예: 사진 올리기가 계속 로딩됩니다)"
                maxLength={100}
              />
              <textarea
                className="input mt-2 min-h-[96px] resize-none"
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="어떤 화면에서 무엇이 잘못됐는지 적어 주세요. 가능하면 기종·앱 버전도 함께요."
                maxLength={2000}
              />
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[10px] text-steel">
                  {content.length} / 2000 · v{APP_VERSION}
                </span>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={busy}
                  className="btn-primary px-4 py-2 text-[11.5px] disabled:opacity-40"
                >
                  {busy ? '보내는 중…' : '제보 보내기'}
                </button>
              </div>
            </div>
          ) : null}

          {reports.length > 0 ? (
            <div className="mt-2 space-y-2">
              {reports.map((item) => (
                <div key={item.id} className="rounded-2xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-3">
                  <div className="flex items-center gap-1.5">
                    <Badge tone={item.category === 'bug' ? 'red' : item.category === 'feature' ? 'purple' : 'gray'}>
                      {FEEDBACK_CATEGORY_LABEL[item.category]}
                    </Badge>
                    <Badge tone={STATUS_TONE[item.status]}>{FEEDBACK_STATUS_LABEL[item.status]}</Badge>
                    <span className="ml-auto shrink-0 text-[10px] text-steel">{formatDateTime(item.created_at)}</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] font-bold text-white/90">{item.title}</p>
                  <p className="mt-1 whitespace-pre-line text-[11.5px] leading-relaxed text-steel">{item.content}</p>
                  {item.admin_reply ? (
                    <div className="mt-2 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.08] px-3 py-2">
                      <p className="text-[10.5px] font-extrabold text-emerald-300">
                        🛡️ 운영진 답변{item.replied_at ? ` · ${formatDateTime(item.replied_at)}` : ''}
                      </p>
                      <p className="mt-1 whitespace-pre-line text-[11.5px] leading-relaxed text-emerald-100/90">
                        {item.admin_reply}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-2 text-[10.5px] text-steel">아직 답변이 등록되지 않았습니다. 확인되는 대로 알려 드릴게요.</p>
                  )}
                  {item.status === 'open' ? (
                    <button
                      type="button"
                      onClick={() => void remove(item)}
                      disabled={busy}
                      className="mt-2 text-[10.5px] font-bold text-rose-300/80 hover:text-rose-200"
                    >
                      제보 삭제
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
