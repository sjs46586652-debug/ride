'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Badge, EmptyState, SectionHeader } from '@/components/ui';
import { DownloadIcon, ShieldIcon } from '@/components/icons';
import { getSupabase, readableError } from '@/lib/supabase';
import type { AdminLog } from '@/lib/types';
import { downloadCsv, formatDateTime, todayStamp } from '@/lib/utils';
import { ADMIN_ACTION_LABEL } from './types';

const ACTION_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'all', label: '전체' },
  { value: 'approve_submission', label: '사진 승인' },
  { value: 'reject_submission', label: '사진 반려' },
  { value: 'revoke_submission', label: '승인 취소' },
  { value: 'approve_member', label: '가입 승인' },
  { value: 'reject_member', label: '가입 거절' },
  { value: 'set_member_status', label: '상태 변경' },
  { value: 'set_member_role', label: '역할 변경' },
];

export function AdminLogList() {
  const [logs, setLogs] = useState<AdminLog[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const supabase = getSupabase();
      let query = supabase
        .from('admin_logs')
        .select(
          '*, actor:profiles!admin_logs_actor_id_fkey(id, nickname, username), target:profiles!admin_logs_target_user_id_fkey(id, nickname, username)'
        )
        .order('created_at', { ascending: false })
        .limit(100);

      if (filter !== 'all') query = query.eq('action', filter);

      const { data, error: selectError } = await query;
      if (selectError) throw selectError;
      setLogs((data ?? []) as AdminLog[]);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const log of logs) counts[log.action] = (counts[log.action] ?? 0) + 1;
    return counts;
  }, [logs]);

  const exportCsv = () => {
    downloadCsv(
      `ride-quest-admin-logs-${todayStamp()}.csv`,
      ['일시', '관리자', '작업', '대상', '상세'],
      logs.map((log) => [
        formatDateTime(log.created_at),
        log.actor?.nickname ?? '',
        ADMIN_ACTION_LABEL[log.action] ?? log.action,
        log.target?.nickname ?? '',
        JSON.stringify(log.detail ?? {}),
      ])
    );
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="flex items-center justify-between">
        <p className="text-[11px] text-steel">최근 {logs.length}건 · 모든 관리자 작업이 기록됩니다</p>
        <button type="button" className="btn-ghost px-3 py-2 text-[11.5px]" onClick={exportCsv}>
          <DownloadIcon className="h-4 w-4" /> CSV
        </button>
      </div>

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {ACTION_FILTERS.map((item) => (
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
            {item.label}
            {item.value !== 'all' && stats[item.value] ? (
              <span className="ml-1 text-[9.5px] opacity-70">{stats[item.value]}</span>
            ) : null}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          <div className="skeleton h-14 w-full" />
          <div className="skeleton h-14 w-full" />
        </div>
      ) : logs.length === 0 ? (
        <EmptyState icon="📜" title="로그가 없습니다" description="관리자 작업이 발생하면 자동으로 기록됩니다." />
      ) : (
        <div className="space-y-2">
          {logs.map((log) => (
            <div key={log.id} className="card p-3.5">
              <div className="flex items-start gap-2.5">
                <ShieldIcon className="mt-0.5 h-4 w-4 shrink-0 text-ember-400/70" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge tone="ember">{ADMIN_ACTION_LABEL[log.action] ?? log.action}</Badge>
                    <span className="text-[11px] text-steel">
                      {log.actor?.nickname ?? '시스템'} → {log.target?.nickname ?? '대상 없음'}
                    </span>
                  </div>
                  {Object.keys(log.detail ?? {}).length > 0 ? (
                    <p className="mt-1 break-all rounded-lg bg-charcoal-950/60 px-2 py-1 text-[10px] leading-relaxed text-steel">
                      {Object.entries(log.detail)
                        .map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)
                        .join(' · ')}
                    </p>
                  ) : null}
                  <p className="mt-1 text-[9.5px] text-steel/70">{formatDateTime(log.created_at)}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <SectionHeader title="감사 로그 안내" />
      <div className="rounded-2xl border border-white/[0.06] bg-white/[0.02] p-3.5 text-[10.5px] leading-relaxed text-steel">
        승인·반려·취소·회원 상태 변경은 모두 서버(PostgreSQL RPC)에서 처리되며, 이 화면의 기록은 클라이언트에서
        수정할 수 없습니다.
      </div>
    </div>
  );
}
