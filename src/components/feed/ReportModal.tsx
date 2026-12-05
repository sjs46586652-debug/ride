'use client';

import { useState } from 'react';
import { Alert, Modal } from '@/components/ui';
import { getSupabase, readableError } from '@/lib/supabase';

const REASONS = ['스팸·광고', '욕설·비방', '부적절한 사진', '허위 정보', '기타'] as const;

export interface ReportTarget {
  type: 'post' | 'comment';
  id: string;
  postId: string;
  label: string;
}

export function ReportModal({
  open,
  target,
  onClose,
  onSubmitted,
}: {
  open: boolean;
  target: ReportTarget | null;
  onClose: () => void;
  onSubmitted?: () => void;
}) {
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const close = () => {
    if (busy) return;
    setDetail('');
    setError(null);
    setDone(false);
    setReason(REASONS[0]);
    onClose();
  };

  const submit = async () => {
    if (!target) return;
    setBusy(true);
    setError(null);
    try {
      const supabase = getSupabase();
      const { data: auth } = await supabase.auth.getUser();
      const userId = auth.user?.id;
      if (!userId) throw new Error('로그인이 필요합니다.');

      const { error: insertError } = await supabase.from('content_reports').insert({
        reporter_id: userId,
        target_type: target.type,
        target_id: target.id,
        post_id: target.postId,
        reason,
        detail: detail.trim() || null,
      });
      if (insertError) {
        if (insertError.code === '23505') throw new Error('이미 신고한 항목입니다. 운영진이 확인 중입니다.');
        throw insertError;
      }
      setDone(true);
      onSubmitted?.();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="신고하기" size="sm">
      {done ? (
        <div className="space-y-3 py-4 text-center">
          <p className="text-3xl">🛡️</p>
          <p className="text-[13px] font-bold text-white">신고가 접수되었습니다</p>
          <p className="text-[11.5px] leading-relaxed text-steel">
            운영진이 확인 후 게시물 숨김·삭제 등 조치를 진행합니다. 처리 결과는 알림으로 알려드릴게요.
          </p>
          <button type="button" className="btn-primary w-full" onClick={close}>
            확인
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {target ? (
            <div className="rounded-xl border border-white/[0.06] bg-charcoal-950/50 px-3 py-2">
              <p className="text-[10px] font-semibold text-steel">
                {target.type === 'post' ? '게시물' : '댓글'} 신고
              </p>
              <p className="mt-0.5 line-clamp-2 text-[11.5px] text-white/80">{target.label}</p>
            </div>
          ) : null}

          {error ? <Alert tone="error">{error}</Alert> : null}

          <div>
            <p className="label">신고 사유</p>
            <div className="space-y-1.5">
              {REASONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setReason(item)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-[12px] font-semibold transition ${
                    reason === item
                      ? 'border-ember-500/40 bg-ember-500/12 text-ember-200'
                      : 'border-white/10 bg-white/[0.02] text-white/80'
                  }`}
                >
                  {item}
                  {reason === item ? <span className="text-[11px]">✓</span> : null}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label" htmlFor="report-detail">
              상세 내용 (선택)
            </label>
            <textarea
              id="report-detail"
              className="input min-h-[80px] resize-none text-[12.5px]"
              value={detail}
              onChange={(event) => setDetail(event.target.value)}
              placeholder="어떤 점이 문제인지 적어 주시면 처리에 도움이 됩니다."
              maxLength={300}
            />
          </div>

          <button type="button" className="btn-danger w-full" onClick={submit} disabled={busy || !target}>
            {busy ? '접수 중…' : '신고 접수'}
          </button>
          <p className="text-center text-[10px] leading-relaxed text-steel">
            허위·악의적 신고는 이용이 제한될 수 있습니다.
          </p>
        </div>
      )}
    </Modal>
  );
}
