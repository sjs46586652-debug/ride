'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert, Avatar, Badge, EmptyState, Modal, SectionHeader } from '@/components/ui';
import { TitleBadge } from '@/components/TitleBadge';
import { CheckIcon, DownloadIcon, XIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import { triggerPushDispatch } from '@/lib/pushClient';
import { ROLE_LABEL, STATUS_LABEL, isAdminRole, isSuperAdminRole, type Profile, type UserStatus } from '@/lib/types';
import { downloadCsv, formatDate, formatPoints, todayStamp } from '@/lib/utils';

type Filter = 'all' | UserStatus;

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'pending', label: '승인 대기' },
  { value: 'approved', label: '승인' },
  { value: 'rejected', label: '거절' },
  { value: 'suspended', label: '정지' },
  { value: 'all', label: '전체' },
];

export function MemberManager({ onChanged }: { onChanged: () => void }) {
  const { profile: me } = useAuth();
  const [members, setMembers] = useState<Profile[]>([]);
  const [filter, setFilter] = useState<Filter>('pending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<Profile | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [pwTarget, setPwTarget] = useState<Profile | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const { data, error: selectError } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500);
      if (selectError) throw selectError;
      setMembers((data ?? []) as Profile[]);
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

  const counts = useMemo(() => {
    const base: Record<Filter, number> = { all: members.length, pending: 0, approved: 0, rejected: 0, suspended: 0 };
    for (const member of members) base[member.status] += 1;
    return base;
  }, [members]);

  const visible = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return members
      .filter((member) => filter === 'all' || member.status === filter)
      .filter(
        (member) =>
          !keyword ||
          member.nickname.toLowerCase().includes(keyword) ||
          member.username.toLowerCase().includes(keyword) ||
          (member.bike_model ?? '').toLowerCase().includes(keyword)
      );
  }, [members, filter, search]);

  const run = async (id: string, task: () => Promise<unknown>, message: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      await task();
      await load();
      onChanged();
      setNotice(message);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusyId(null);
    }
  };

  const approve = (member: Profile) =>
    run(
      member.id,
      async () => {
        const supabase = getSupabase();
        const { error: rpcError } = await supabase.rpc('approve_member', { p_user_id: member.id });
        if (rpcError) throw rpcError;
      },
      `${member.nickname} 님의 가입을 승인했습니다.`
    ).then(() => triggerPushDispatch());

  const reject = async () => {
    if (!rejectTarget) return;
    if (rejectReason.trim().length < 2) {
      setError('거절 사유를 2자 이상 입력해 주세요.');
      return;
    }
    const target = rejectTarget;
    await run(
      target.id,
      async () => {
        const supabase = getSupabase();
        const { error: rpcError } = await supabase.rpc('reject_member', {
          p_user_id: target.id,
          p_reason: rejectReason.trim(),
        });
        if (rpcError) throw rpcError;
      },
      `${target.nickname} 님의 가입을 거절했습니다.`
    ).then(() => triggerPushDispatch());
    setRejectTarget(null);
    setRejectReason('');
  };

  const changeStatus = (member: Profile, status: UserStatus) => {
    if (!window.confirm(`${member.nickname} 님의 상태를 "${STATUS_LABEL[status]}"(으)로 바꿀까요?`)) return;
    void run(
      member.id,
      async () => {
        const supabase = getSupabase();
        const { error: rpcError } = await supabase.rpc('set_member_status', {
          p_user_id: member.id,
          p_status: status,
        });
        if (rpcError) throw rpcError;
      },
      `${member.nickname} 님 상태를 ${STATUS_LABEL[status]}(으)로 변경했습니다.`
    );
  };

  const changeRole = (member: Profile, role: string) => {
    if (!window.confirm(`${member.nickname} 님의 역할을 "${ROLE_LABEL[role as keyof typeof ROLE_LABEL] ?? role}"(으)로 바꿀까요?`)) return;
    void run(
      member.id,
      async () => {
        const supabase = getSupabase();
        const { error: rpcError } = await supabase.rpc('set_member_role', {
          p_user_id: member.id,
          p_role: role,
        });
        if (rpcError) throw rpcError;
      },
      `${member.nickname} 님의 역할을 변경했습니다.`
    );
  };

  const exportCsv = () => {
    downloadCsv(
      `ride-quest-members-${todayStamp()}.csv`,
      ['아이디', '닉네임', '기종', '역할', '상태', '포인트', '가입일'],
      visible.map((member) => [
        member.username,
        member.nickname,
        member.bike_model ?? '',
        ROLE_LABEL[member.role],
        STATUS_LABEL[member.status],
        member.points,
        formatDate(member.created_at),
      ])
    );
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}

      <div className="flex gap-2">
        <input
          className="input-sm flex-1"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="닉네임·아이디·기종 검색"
        />
        <button type="button" className="btn-ghost px-3 py-2 text-[11.5px]" onClick={exportCsv}>
          <DownloadIcon className="h-4 w-4" /> CSV
        </button>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {FILTERS.map((item) => (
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
            <span className="ml-1 text-[10px] opacity-70">{counts[item.value]}</span>
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-16 w-full" />
          <div className="skeleton h-16 w-full" />
        </div>
      ) : visible.length === 0 ? (
        <EmptyState icon="👥" title="해당하는 회원이 없습니다" description="필터를 바꾸거나 검색어를 지워 보세요." />
      ) : (
        <div className="space-y-2">
          {visible.map((member) => {
            const isSelf = member.id === me?.id;
            const busy = busyId === member.id;
            return (
              <div key={member.id} className="card p-3.5">
                <div className="flex items-start gap-3">
                  <Avatar nickname={member.nickname} src={member.avatar_url} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="truncate text-[13px] font-bold text-white">{member.nickname}</p>
                      <TitleBadge title={member.equipped_title} />
                      <Badge tone={member.role === 'super_admin' ? 'ember' : member.role === 'admin' ? 'purple' : 'gray'}>
                        {ROLE_LABEL[member.role]}
                      </Badge>
                      <Badge
                        tone={
                          member.status === 'approved'
                            ? 'green'
                            : member.status === 'pending'
                              ? 'blue'
                              : member.status === 'suspended'
                                ? 'red'
                                : 'gray'
                        }
                      >
                        {STATUS_LABEL[member.status]}
                      </Badge>
                      {isSelf ? <Badge tone="gray">나</Badge> : null}
                    </div>
                    <p className="mt-0.5 truncate text-[10.5px] text-steel">
                      @{member.username} · {member.bike_model ?? '기종 미등록'}
                    </p>
                    <p className="mt-0.5 text-[10px] text-steel/80">
                      {formatPoints(member.points)} · 가입 {formatDate(member.created_at)}
                    </p>
                    {member.reject_reason ? (
                      <p className="mt-1 rounded-lg border border-rose-500/20 bg-rose-500/[0.08] px-2 py-1 text-[10px] text-rose-200">
                        거절 사유 · {member.reject_reason}
                      </p>
                    ) : null}
                  </div>
                </div>

                {!isSelf ? (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {member.status !== 'approved' ? (
                      <button
                        type="button"
                        className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
                        onClick={() => void approve(member)}
                        disabled={busy}
                      >
                        <span className="inline-flex items-center gap-1">
                          <CheckIcon className="h-3.5 w-3.5" /> 승인
                        </span>
                      </button>
                    ) : null}

                    {member.status === 'pending' ? (
                      <button
                        type="button"
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
                        onClick={() => {
                          setRejectTarget(member);
                          setRejectReason('');
                        }}
                        disabled={busy}
                      >
                        <span className="inline-flex items-center gap-1">
                          <XIcon className="h-3.5 w-3.5" /> 거절
                        </span>
                      </button>
                    ) : null}

                    {member.status === 'approved' ? (
                      <button
                        type="button"
                        className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition hover:bg-white/[0.07] disabled:opacity-50"
                        onClick={() => changeStatus(member, 'suspended')}
                        disabled={busy}
                      >
                        이용 정지
                      </button>
                    ) : null}

                    {member.status === 'suspended' ? (
                      <button
                        type="button"
                        className="rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-semibold text-white/80 transition hover:bg-white/[0.07] disabled:opacity-50"
                        onClick={() => changeStatus(member, 'approved')}
                        disabled={busy}
                      >
                        정지 해제
                      </button>
                    ) : null}

                    {isAdminRole(me?.role) && member.id !== me?.id ? (
                      <select
                        className="rounded-lg border border-white/10 bg-charcoal-950 px-2 py-1.5 text-[11px] font-semibold text-white/80 outline-none"
                        value={member.role}
                        onChange={(event) => changeRole(member, event.target.value)}
                        disabled={busy}
                        aria-label={`${member.nickname} 권한`}
                      >
                        <option value="member">회원</option>
                        <option value="staff">스태프 (사진 검수)</option>
                        {isSuperAdminRole(me?.role) ? <option value="admin">관리자</option> : null}
                        {isSuperAdminRole(me?.role) ? <option value="super_admin">최고 관리자</option> : null}
                      </select>
                    ) : null}

                    <button
                      type="button"
                      className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 transition hover:bg-amber-500/20 disabled:opacity-50"
                      onClick={() => {
                        setPwTarget(member);
                        setNewPassword('');
                      }}
                      disabled={busy}
                    >
                      🔑 비번 변경
                    </button>

                    {busy ? <span className="text-[10.5px] text-ember-300">처리 중…</span> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={!!rejectTarget}
        onClose={() => setRejectTarget(null)}
        title="가입 거절"
        size="sm"
        footer={
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={() => setRejectTarget(null)}>
              취소
            </button>
            <button type="button" className="btn-danger flex-1" onClick={() => void reject()}>
              거절 확정
            </button>
          </div>
        }
      >
        <p className="text-[12px] text-steel">
          <span className="font-bold text-white">{rejectTarget?.nickname}</span> 님의 가입을 거절합니다. 사유는
          본인에게 알림으로 전달됩니다.
        </p>
        <textarea
          className="input mt-3 min-h-[96px] resize-none"
          value={rejectReason}
          onChange={(event) => setRejectReason(event.target.value)}
          placeholder="예: 동호회 회원이 아닌 계정으로 확인됩니다."
          maxLength={200}
        />
      </Modal>

      <Modal
        open={!!pwTarget}
        onClose={() => setPwTarget(null)}
        title="회원 비밀번호 변경"
        size="sm"
        footer={
          <div className="flex gap-2">
            <button type="button" className="btn-ghost flex-1" onClick={() => setPwTarget(null)}>
              취소
            </button>
            <button
              type="button"
              className="btn-primary flex-1"
              disabled={pwBusy || newPassword.length < 6}
              onClick={async () => {
                if (!pwTarget) return;
                setPwBusy(true);
                setError(null);
                setNotice(null);
                try {
                  const supabase = getSupabase();
                  const {
                    data: { session },
                  } = await supabase.auth.getSession();
                  const res = await fetch('/api/admin/reset-password', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${session?.access_token ?? ''}`,
                    },
                    body: JSON.stringify({ userId: pwTarget.id, newPassword }),
                  });
                  const json = (await res.json()) as { ok?: boolean; error?: string };
                  if (!res.ok) throw new Error(json.error ?? '비밀번호 변경 실패');
                  setNotice(`${pwTarget.nickname} 님의 비밀번호를 변경했습니다.`);
                  setPwTarget(null);
                } catch (err) {
                  setError(readableError(err));
                } finally {
                  setPwBusy(false);
                }
              }}
            >
              {pwBusy ? '변경 중…' : '비밀번호 변경'}
            </button>
          </div>
        }
      >
        <p className="text-[12px] text-steel">
          <span className="font-bold text-white">{pwTarget?.nickname}</span> (@{pwTarget?.username}) 님의 새 임시
          비밀번호를 입력해 주세요. (6자 이상)
        </p>
        <input
          className="input mt-3"
          type="text"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          placeholder="예: ride1234"
          autoComplete="off"
        />
      </Modal>

      <SectionHeader title="회원 관리 안내" />
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5 text-[10.5px] leading-relaxed text-steel">
        · 가입 승인/거절은 RPC 로 처리되며 모든 작업이 관리자 로그에 기록됩니다.
        <br />· <span className="font-bold text-white/80">스태프</span>는 사진 검수함(승인·반려)만 사용할 수 있습니다.
        <br />· 관리자 지정은 최고 관리자만, 스태프 지정은 관리자도 할 수 있습니다.
        <br />· 정지된 회원은 로그인은 되지만 퀘스트 참여가 제한됩니다.
      </div>
    </div>
  );
}
