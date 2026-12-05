'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, Avatar, Badge, SectionHeader } from '@/components/ui';
import { ChevronRightIcon, ShieldIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import { SUBMISSION_STATUS_LABEL, type AdminLog, type Submission } from '@/lib/types';
import { formatDateTime, formatNumber, formatPoints } from '@/lib/utils';
import { ADMIN_ACTION_LABEL, STATUS_TONE, type AdminTab } from './types';

interface Props {
  pendingMembers: number;
  pendingSubmissions: number;
  onNavigate: (tab: AdminTab) => void;
}

interface Stats {
  approvedMembers: number;
  suspendedMembers: number;
  approvedSubmissions: number;
  revokedSubmissions: number;
  totalPoints: number;
  stampCount: number;
}

export function AdminOverview({ pendingMembers, pendingSubmissions, onNavigate }: Props) {
  const [stats, setStats] = useState<Stats | null>(null);
  const [recent, setRecent] = useState<Submission[]>([]);
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const [approvedRes, suspendedRes, approvedSubsRes, revokedRes, pointsRes, stampRes, recentRes, logsRes] =
        await Promise.all([
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
          supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'suspended'),
          supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'approved'),
          supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'revoked'),
          supabase.from('profiles').select('points').eq('status', 'approved'),
          supabase.from('user_stamps').select('id', { count: 'exact', head: true }),
          supabase
            .from('submissions')
            .select('*, quest:quests(id, title, points), profile:profiles!submissions_user_id_fkey(id, nickname, username)')
            .order('created_at', { ascending: false })
            .limit(5),
          supabase
            .from('admin_logs')
            .select('*, actor:profiles!admin_logs_actor_id_fkey(id, nickname), target:profiles!admin_logs_target_user_id_fkey(id, nickname)')
            .order('created_at', { ascending: false })
            .limit(5),
        ]);

      const points = ((pointsRes.data ?? []) as Array<{ points: number }>).reduce(
        (sum, row) => sum + (row.points ?? 0),
        0
      );

      setStats({
        approvedMembers: approvedRes.count ?? 0,
        suspendedMembers: suspendedRes.count ?? 0,
        approvedSubmissions: approvedSubsRes.count ?? 0,
        revokedSubmissions: revokedRes.count ?? 0,
        totalPoints: points,
        stampCount: stampRes.count ?? 0,
      });
      setRecent((recentRes.data ?? []) as Submission[]);
      setLogs((logsRes.data ?? []) as AdminLog[]);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <section className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onNavigate('members')}
          className="card-pad text-left transition hover:border-ember-500/30"
        >
          <p className="text-[11px] font-semibold text-steel">가입 승인 대기</p>
          <p className="mt-1 text-[24px] font-extrabold text-ember-300">{formatNumber(pendingMembers)}</p>
          <p className="mt-0.5 text-[10.5px] text-steel">처리하러 가기 →</p>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('reviews')}
          className="card-pad text-left transition hover:border-ember-500/30"
        >
          <p className="text-[11px] font-semibold text-steel">사진 검수 대기</p>
          <p className="mt-1 text-[24px] font-extrabold text-ember-300">{formatNumber(pendingSubmissions)}</p>
          <p className="mt-0.5 text-[10.5px] text-steel">검수하러 가기 →</p>
        </button>
      </section>

      <section className="grid grid-cols-2 gap-2">
        <div className="card-pad">
          <p className="text-[10.5px] font-semibold text-steel">승인 회원</p>
          <p className="mt-1 text-[18px] font-extrabold text-white">{formatNumber(stats?.approvedMembers ?? 0)}명</p>
          {stats?.suspendedMembers ? (
            <p className="mt-0.5 text-[10px] text-rose-300">정지 {stats.suspendedMembers}명</p>
          ) : null}
        </div>
        <div className="card-pad">
          <p className="text-[10.5px] font-semibold text-steel">승인된 인증</p>
          <p className="mt-1 text-[18px] font-extrabold text-white">{formatNumber(stats?.approvedSubmissions ?? 0)}건</p>
          {stats?.revokedSubmissions ? (
            <p className="mt-0.5 text-[10px] text-steel">취소 {stats.revokedSubmissions}건</p>
          ) : null}
        </div>
        <div className="card-pad">
          <p className="text-[10.5px] font-semibold text-steel">지급 포인트 총합</p>
          <p className="mt-1 text-[18px] font-extrabold text-ember-300">{formatPoints(stats?.totalPoints ?? 0)}</p>
        </div>
        <div className="card-pad">
          <p className="text-[10.5px] font-semibold text-steel">발급된 스탬프</p>
          <p className="mt-1 text-[18px] font-extrabold text-white">{formatNumber(stats?.stampCount ?? 0)}개</p>
        </div>
      </section>

      <section>
        <SectionHeader
          title="최근 제출"
          subtitle="마지막 5건"
          action={
            <button
              type="button"
              onClick={() => onNavigate('reviews')}
              className="flex items-center text-[11px] font-semibold text-ember-300"
            >
              검수함 <ChevronRightIcon className="h-3.5 w-3.5" />
            </button>
          }
        />
        <div className="card divide-y divide-white/[0.05]">
          {recent.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11.5px] text-steel">제출 내역이 없습니다.</p>
          ) : (
            recent.map((submission) => (
              <div key={submission.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar nickname={submission.profile?.nickname} size={30} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-semibold text-white/90">
                    {submission.profile?.nickname ?? '알 수 없음'}
                    <span className="ml-1.5 font-normal text-steel">· {submission.quest?.title ?? '퀘스트'}</span>
                  </p>
                  <p className="text-[10px] text-steel">{formatDateTime(submission.created_at)}</p>
                </div>
                <Badge tone={STATUS_TONE[submission.status] ?? 'gray'}>
                  {SUBMISSION_STATUS_LABEL[submission.status]}
                </Badge>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="pb-2">
        <SectionHeader
          title="최근 관리자 작업"
          subtitle="감사 로그"
          action={
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="flex items-center text-[11px] font-semibold text-ember-300"
            >
              전체 <ChevronRightIcon className="h-3.5 w-3.5" />
            </button>
          }
        />
        <div className="card divide-y divide-white/[0.05]">
          {logs.length === 0 ? (
            <p className="px-4 py-6 text-center text-[11.5px] text-steel">기록이 없습니다.</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2.5 px-4 py-3">
                <ShieldIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ember-400/70" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11.5px] text-white/90">
                    <span className="font-bold">{log.actor?.nickname ?? '시스템'}</span>{' '}
                    <span className="text-steel">→</span>{' '}
                    <span className="font-semibold text-ember-200">
                      {ADMIN_ACTION_LABEL[log.action] ?? log.action}
                    </span>
                    {log.target?.nickname ? <span className="text-steel"> · {log.target.nickname}</span> : null}
                  </p>
                  <p className="text-[10px] text-steel">{formatDateTime(log.created_at)}</p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
