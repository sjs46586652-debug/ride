'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, EmptyState, Modal, SectionHeader } from '@/components/ui';
import { CheckIcon, DownloadIcon, RefreshIcon, XIcon } from '@/components/icons';
import { createProofUrl, getSupabase, readableError } from '@/lib/supabase';
import { triggerPushDispatch } from '@/lib/pushClient';
import { useAuth } from '@/components/AuthProvider';
import { SUBMISSION_STATUS_LABEL, type Profile, type Quest, type Submission, type SubmissionStatus } from '@/lib/types';
import { downloadCsv, formatDateTime, formatPoints, todayStamp } from '@/lib/utils';
import { ReviewActorLine } from '@/components/ReviewActorLine';
import { reviewActorText } from '@/lib/reviewActor';

const STATUS_TABS: Array<{ value: SubmissionStatus; label: string }> = [
  { value: 'pending', label: '검수 대기' },
  { value: 'approved', label: '승인' },
  { value: 'rejected', label: '반려' },
  { value: 'revoked', label: '승인 취소' },
];

/** RPC 오류 문장에 다음에 해야 할 일을 덧붙입니다. */
function hintForRpcError(message: string): string {
  if (message.includes('function') && (message.includes('not exist') || message.includes('Could not find')))
    return `${message}\n\nDB에 revoke_submission 함수가 없습니다. Supabase SQL Editor 에서 migration_v2.sql 이후 ride-quest-fix-patch.sql 을 실행해 주세요.`;
  if (message.includes('permission denied') && message.includes('function'))
    return `${message}\n\n이 계정에 함수 실행 권한이 없습니다. ride-quest-fix-patch.sql 의 grant 문을 실행해 주세요.`;
  if (message.includes('JWT') || message.includes('jwt'))
    return `${message}\n\n로그인이 만료되었습니다. 다시 로그인한 뒤 시도해 주세요.`;
  if (message.includes('승인된 제출물만'))
    return `${message}\n\n이미 취소되었거나 상태가 바뀐 제출물입니다. “승인” 탭에서 새로고침해 주세요.`;
  return message;
}

export function SubmissionReview({ onChanged }: { onChanged: () => void }) {
  const { profile } = useAuth();
  const isAdmin = profile?.role === 'admin' || profile?.role === 'super_admin';
  const [status, setStatus] = useState<SubmissionStatus>('pending');
  const [items, setItems] = useState<Submission[]>([]);
  const [images, setImages] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<SubmissionStatus, number>>({
    pending: 0,
    approved: 0,
    rejected: 0,
    revoked: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [detail, setDetail] = useState<Submission | null>(null);
  const [reasonModal, setReasonModal] = useState<{ type: 'reject' | 'revoke'; submission: Submission } | null>(null);
  const [reason, setReason] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const supabase = getSupabase();
      const [listRes, ...countRes] = await Promise.all([
        supabase
          .from('submissions')
          .select(
            '*, quest:quests(id, title, points, type, stamp_id), profile:profiles!submissions_user_id_fkey(id, nickname, username, bike_model, avatar_url), reviewer:profiles!submissions_reviewed_by_fkey(id, nickname, username), revoker:profiles!submissions_revoked_by_fkey(id, nickname, username)'
          )
          .eq('status', status)
          .order('created_at', { ascending: status === 'pending' })
          .limit(60),
        ...STATUS_TABS.map((tab) =>
          supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('status', tab.value)
        ),
      ]);

      if (listRes.error) throw listRes.error;
      setItems((listRes.data ?? []) as Submission[]);
      setCounts({
        pending: countRes[0]?.count ?? 0,
        approved: countRes[1]?.count ?? 0,
        rejected: countRes[2]?.count ?? 0,
        revoked: countRes[3]?.count ?? 0,
      });

      const pairs = await Promise.all(
        ((listRes.data ?? []) as Submission[]).map(async (submission) => {
          const url = await createProofUrl(submission.image_path);
          return [submission.id, url] as const;
        })
      );
      setImages(Object.fromEntries(pairs.filter(([, url]) => Boolean(url)) as Array<[string, string]>));
      setSelected(new Set());
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const pendingIds = useMemo(() => items.filter((item) => item.status === 'pending').map((item) => item.id), [items]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const afterChange = async () => {
    await load();
    onChanged();
  };

  const approveOne = async (submission: Submission) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    setProgress(null);
    try {
      const supabase = getSupabase();
      const { data, error: rpcError } = await supabase.rpc('approve_submission', {
        p_submission_id: submission.id,
      });
      if (rpcError) throw rpcError;
      const result = data as { points_awarded?: number; stamp_awarded?: boolean } | null;
      setNotice(
        `${submission.profile?.nickname ?? '회원'} 님 승인 완료 · +${result?.points_awarded ?? 0}P${
          result?.stamp_awarded ? ' · 스탬프 지급' : ''
        }`
      );
      setDetail(null);
      triggerPushDispatch();
      await afterChange();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  const approveSelected = async () => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    if (!window.confirm(`선택한 ${ids.length}건을 일괄 승인할까요? 포인트와 스탬프가 즉시 지급됩니다.`)) return;

    setBusy(true);
    setError(null);
    setNotice(null);
    let ok = 0;
    const failures: string[] = [];

    for (let index = 0; index < ids.length; index += 1) {
      setProgress(`승인 처리 중 ${index + 1}/${ids.length}`);
      try {
        const supabase = getSupabase();
        const { error: rpcError } = await supabase.rpc('approve_submission', { p_submission_id: ids[index] });
        if (rpcError) throw rpcError;
        ok += 1;
      } catch (err) {
        failures.push(readableError(err));
      }
    }

    setProgress(null);
    setBusy(false);
    setNotice(`일괄 승인 완료 · 성공 ${ok}건${failures.length ? ` / 실패 ${failures.length}건` : ''}`);
    if (failures.length) setError(failures[0]);
    if (ok > 0) triggerPushDispatch();
    await afterChange();
  };

  const openReasonModal = (type: 'reject' | 'revoke', submission: Submission) => {
    setReason('');
    setModalError(null);
    setError(null);
    setNotice(null);
    setReasonModal({ type, submission });
    // 상세 모달이 뒤에 열려 있으면 오류/버튼이 가려지므로 항상 하나만 띄웁니다.
    setDetail(null);
  };

  const closeReasonModal = () => {
    if (busy) return;
    setReasonModal(null);
    setModalError(null);
    setReason('');
  };

  const submitReasonAction = async () => {
    if (!reasonModal) return;
    if (reason.trim().length < 2) {
      setModalError('사유를 2자 이상 입력해 주세요.');
      return;
    }
    setBusy(true);
    setModalError(null);
    setError(null);
    setNotice(null);
    try {
      const supabase = getSupabase();
      const isRevoke = reasonModal.type === 'revoke';
      const { data, error: rpcError } = await supabase.rpc(isRevoke ? 'revoke_submission' : 'reject_submission', {
        p_submission_id: reasonModal.submission.id,
        p_reason: reason.trim(),
      });
      if (rpcError) throw rpcError;

      if (isRevoke) {
        const result = data as { points_revoked?: number; balance?: number } | null;
        setNotice(
          `승인을 취소하고 ${result?.points_revoked ?? 0}P 를 회수했습니다.` +
            (typeof result?.balance === 'number' ? ` (회원 잔액 ${result.balance}P)` : '')
        );
      } else {
        setNotice('반려 처리했습니다. 사유가 회원에게 알림으로 전달됩니다.');
      }
      triggerPushDispatch();
      setReasonModal(null);
      setReason('');
      setDetail(null);
      // 처리 결과가 바로 보이도록 해당 상태 탭으로 이동합니다.
      const nextStatus: SubmissionStatus = isRevoke ? 'revoked' : 'rejected';
      if (nextStatus !== status) setStatus(nextStatus);
      else await afterChange();
      onChanged();
    } catch (err) {
      const message = readableError(err);
      setModalError(hintForRpcError(message));
      setError(message);
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = () => {
    downloadCsv(
      `ride-quest-submissions-${status}-${todayStamp()}.csv`,
      ['제출ID', '회원', '아이디', '퀘스트', '상태', '제출일', '검수일', '처리자', '반려사유'],
      items.map((item) => [
        item.id,
        item.profile?.nickname ?? '',
        item.profile?.username ?? '',
        item.quest?.title ?? '',
        SUBMISSION_STATUS_LABEL[item.status],
        formatDateTime(item.created_at),
        item.status === 'revoked'
          ? item.revoked_at
            ? formatDateTime(item.revoked_at)
            : ''
          : item.reviewed_at
            ? formatDateTime(item.reviewed_at)
            : '',
        reviewActorText(item),
        item.reject_reason ?? '',
      ])
    );
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {progress ? <Alert tone="info">{progress}</Alert> : null}

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setStatus(tab.value)}
            className={`shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
              status === tab.value
                ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
            }`}
          >
            {tab.label}
            <span className="ml-1 text-[10px] opacity-70">{counts[tab.value]}</span>
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        {status === 'pending' && pendingIds.length > 0 ? (
          <>
            <button
              type="button"
              className="btn-ghost flex-1 px-3 py-2 text-[11.5px]"
              onClick={() =>
                setSelected((prev) => (prev.size === pendingIds.length ? new Set() : new Set(pendingIds)))
              }
              disabled={busy}
            >
              {selected.size === pendingIds.length ? '선택 해제' : `전체 선택 (${pendingIds.length})`}
            </button>
            <button
              type="button"
              className="btn-primary flex-1 px-3 py-2 text-[11.5px]"
              onClick={() => void approveSelected()}
              disabled={busy || selected.size === 0}
            >
              <CheckIcon className="h-4 w-4" /> 일괄 승인 ({selected.size})
            </button>
          </>
        ) : (
          <div className="flex flex-1 items-center justify-between">
            <p className="text-[11px] text-steel">
              {items.length}건 표시 중
              {status === 'pending' ? ' · 오래된 순' : ' · 최신 순'}
            </p>
            <button type="button" className="btn-ghost px-3 py-2 text-[11.5px]" onClick={exportCsv}>
              <DownloadIcon className="h-4 w-4" /> CSV
            </button>
          </div>
        )}
        <button
          type="button"
          className="btn-ghost px-3 py-2 text-[11.5px]"
          onClick={() => void load()}
          disabled={busy}
          aria-label="새로고침"
        >
          <RefreshIcon className="h-4 w-4" />
        </button>
      </div>

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-24 w-full" />
          <div className="skeleton h-24 w-full" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon="✅"
          title={status === 'pending' ? '검수할 사진이 없습니다' : '해당 상태의 제출물이 없습니다'}
          description={status === 'pending' ? '새 제출이 들어오면 이곳에 표시됩니다.' : undefined}
        />
      ) : (
        <div className="space-y-2">
          {items.map((item) => {
            const quest = item.quest as Quest | undefined;
            const member = item.profile as Profile | undefined;
            const isSelected = selected.has(item.id);
            return (
              <div
                key={item.id}
                className={`card p-3 transition ${isSelected ? 'border-ember-500/40 bg-ember-500/[0.06]' : ''}`}
              >
                <div className="flex gap-3">
                  {status === 'pending' ? (
                    <button
                      type="button"
                      onClick={() => toggleSelect(item.id)}
                      className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                        isSelected ? 'border-ember-500 bg-ember-500 text-charcoal-950' : 'border-white/20'
                      }`}
                      aria-label="선택"
                    >
                      {isSelected ? <CheckIcon className="h-3.5 w-3.5" /> : null}
                    </button>
                  ) : null}

                  <button
                    type="button"
                    className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-charcoal-800"
                    onClick={() => setDetail(item)}
                    aria-label="사진 확대"
                  >
                    {images[item.id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={images[item.id]} alt="인증 사진" className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full items-center justify-center text-[10px] text-steel">로딩</span>
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-bold text-white">{member?.nickname ?? '회원'}</p>
                        <p className="truncate text-[10.5px] text-steel">
                          @{member?.username} · {quest?.title ?? '퀘스트'}
                        </p>
                      </div>
                      <Badge
                        tone={
                          item.status === 'approved'
                            ? 'green'
                            : item.status === 'pending'
                              ? 'blue'
                              : item.status === 'rejected'
                                ? 'red'
                                : 'gray'
                        }
                      >
                        {SUBMISSION_STATUS_LABEL[item.status]}
                      </Badge>
                    </div>

                    <p className="mt-1 text-[10px] text-steel">
                      {formatDateTime(item.created_at)}
                      {quest ? ` · ${formatPoints(quest.points)}` : ''}
                      {item.reviewed_at ? ` · 검수 ${formatDateTime(item.reviewed_at)}` : ''}
                    </p>

                    {item.reject_reason ? (
                      <div className="mt-1 rounded-lg border border-rose-500/20 bg-rose-500/[0.08] px-2 py-1">
                        <p className="text-[10px] leading-relaxed text-rose-200">사유 · {item.reject_reason}</p>
                        <ReviewActorLine submission={item} tone="rose" className="mt-0.5" />
                      </div>
                    ) : (
                      <ReviewActorLine submission={item} className="mt-1" />
                    )}

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {item.status === 'pending' ? (
                        <>
                          <button
                            type="button"
                            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-50"
                            onClick={() => void approveOne(item)}
                            disabled={busy}
                          >
                            승인
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[10.5px] font-bold text-rose-300 hover:bg-rose-500/20 disabled:opacity-50"
                            onClick={() => {
                              openReasonModal('reject', item);
                            }}
                            disabled={busy}
                          >
                            반려
                          </button>
                        </>
                      ) : null}

                      {item.status === 'approved' && isAdmin ? (
                        <button
                          type="button"
                          className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[10.5px] font-semibold text-white/80 hover:bg-white/[0.07] disabled:opacity-50"
                          onClick={() => {
                            openReasonModal('revoke', item);
                          }}
                          disabled={busy}
                        >
                          승인 취소 · 포인트 회수
                        </button>
                      ) : null}

                      <button
                        type="button"
                        className="rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-1.5 text-[10.5px] font-semibold text-steel hover:text-white"
                        onClick={() => setDetail(item)}
                      >
                        확대
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 확대 모달 */}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title="사진 검수"
        size="lg"
        footer={
          detail ? (
            <div className="flex flex-wrap gap-2">
              {detail.status === 'pending' ? (
                <>
                  <button
                    type="button"
                    className="btn-primary flex-1"
                    onClick={() => void approveOne(detail)}
                    disabled={busy}
                  >
                    <CheckIcon className="h-4 w-4" /> 승인하고 포인트 지급
                  </button>
                  <button
                    type="button"
                    className="btn-danger flex-1"
                    onClick={() => {
                      openReasonModal('reject', detail);
                    }}
                    disabled={busy}
                  >
                    <XIcon className="h-4 w-4" /> 반려
                  </button>
                </>
              ) : null}
              {detail.status === 'approved' && isAdmin ? (
                <button
                  type="button"
                  className="btn-danger w-full"
                  onClick={() => {
                    openReasonModal('revoke', detail);
                  }}
                  disabled={busy}
                >
                  승인 취소 · 지급 포인트/스탬프 회수
                </button>
              ) : null}
            </div>
          ) : null
        }
      >
        {detail ? (
          <div>
            {images[detail.id] ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={images[detail.id]} alt="인증 사진" className="max-h-[58vh] w-full rounded-xl object-contain" />
            ) : (
              <div className="flex h-64 items-center justify-center rounded-xl bg-charcoal-950 text-[11px] text-steel">
                이미지를 불러올 수 없습니다.
              </div>
            )}

            <div className="mt-4 space-y-1.5 text-[12px]">
              <div className="flex justify-between">
                <span className="text-steel">회원</span>
                <span className="font-bold text-white">
                  {detail.profile?.nickname} (@{detail.profile?.username})
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-steel">기종</span>
                <span className="text-white/90">{detail.profile?.bike_model ?? '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-steel">퀘스트</span>
                <span className="text-white/90">{detail.quest?.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-steel">지급 예정</span>
                <span className="font-bold text-ember-300">{formatPoints(detail.quest?.points ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-steel">제출</span>
                <span className="text-white/90">{formatDateTime(detail.created_at)}</span>
              </div>
              {detail.memo ? (
                <div className="flex justify-between gap-4">
                  <span className="shrink-0 text-steel">메모</span>
                  <span className="text-right text-white/80">{detail.memo}</span>
                </div>
              ) : null}
            </div>

            {detail.reject_reason || detail.status !== 'pending' ? (
              <div className="mt-3 rounded-xl border border-rose-500/20 bg-rose-500/[0.07] px-3 py-2">
                {detail.reject_reason ? (
                  <p className="text-[11px] leading-relaxed text-rose-200">사유 · {detail.reject_reason}</p>
                ) : null}
                <ReviewActorLine submission={detail} tone="rose" className={detail.reject_reason ? 'mt-1' : ''} />
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* 반려/취소 사유 모달 */}
      <Modal
        open={!!reasonModal}
        onClose={closeReasonModal}
        title={reasonModal?.type === 'reject' ? '사진 반려' : '승인 취소 · 회수'}
        size="sm"
        footer={
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={closeReasonModal} disabled={busy}>
              취소
            </button>
            <button type="button" className="btn-danger flex-1" onClick={() => void submitReasonAction()} disabled={busy}>
              {busy
                ? reasonModal?.type === 'reject'
                  ? '반려 중…'
                  : '회수 중…'
                : reasonModal?.type === 'reject'
                  ? '반려 확정'
                  : '회수 확정'}
            </button>
          </div>
        }
      >
        <p className="text-[12px] leading-relaxed text-steel">
          {reasonModal?.type === 'reject'
            ? '반려 사유는 회원에게 알림으로 전달되며, 회원은 사진을 다시 제출할 수 있습니다.'
            : '지급된 포인트와 스탬프가 정확히 회수되며, 모든 이력이 로그에 남습니다.'}
        </p>
        {reasonModal ? (
          <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2 text-[10.5px] leading-relaxed text-steel">
            <span className="font-bold text-white/85">{reasonModal.submission.profile?.nickname ?? '회원'}</span>
            {' · '}
            {reasonModal.submission.quest?.title ?? '퀘스트'}
            {' · '}
            {formatPoints(reasonModal.submission.quest?.points ?? 0)}
          </div>
        ) : null}
        {modalError ? (
          <div className="mt-3 whitespace-pre-line rounded-xl border border-rose-500/30 bg-rose-500/[0.12] px-3 py-2 text-[11px] leading-relaxed text-rose-200">
            {modalError}
          </div>
        ) : null}
        <textarea
          className="input mt-3 min-h-[96px] resize-none"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder={
            reasonModal?.type === 'reject'
              ? '예: 번호판이 보이지 않습니다. 오토바이와 함께 다시 촬영해 주세요.'
              : '예: 중복 인증으로 확인되어 승인을 취소합니다.'
          }
          maxLength={200}
        />
      </Modal>

      <SectionHeader title="검수 기준" />
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5 text-[10.5px] leading-relaxed text-steel">
        · 승인 시 포인트와 스탬프가 <span className="text-white/80">한 번만</span> 지급됩니다(DB RPC + 유니크 인덱스).
        <br />· 승인 취소 시 지급된 포인트·스탬프가 회수되고 되돌릴 수 없습니다.
        <br />· 반려 시에는 포인트 변동이 없으며, 사유가 회원 알림으로 전송됩니다.
      </div>
    </div>
  );
}
