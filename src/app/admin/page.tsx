'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { RequireAuth } from '@/components/RequireAuth';
import { useAuth } from '@/components/AuthProvider';
import { Alert, Badge } from '@/components/ui';
import { ChevronLeftIcon, ShieldIcon } from '@/components/icons';
import { AdminOverview } from '@/components/admin/AdminOverview';
import { MemberManager } from '@/components/admin/MemberManager';
import { SubmissionReview } from '@/components/admin/SubmissionReview';
import { ContentManager } from '@/components/admin/ContentManager';
import { AdminLogList } from '@/components/admin/AdminLogList';
import { AchievementManager } from '@/components/admin/AchievementManager';
import { HallOfFameManager } from '@/components/admin/HallOfFameManager';
import { SocialManager } from '@/components/admin/SocialManager';
import { FeedbackManager } from '@/components/admin/FeedbackManager';
import { SeasonSettlement } from '@/components/admin/SeasonSettlement';
import { getSupabase, readableError } from '@/lib/supabase';
import { ROLE_LABEL, isAdminRole } from '@/lib/types';
import type { AdminTab } from '@/components/admin/types';

type TabId = AdminTab;

const TABS: Array<{ id: TabId; label: string; icon: string }> = [
  { id: 'overview', label: '대시보드', icon: '📊' },
  { id: 'members', label: '회원', icon: '👥' },
  { id: 'reviews', label: '사진 검수', icon: '🖼️' },
  { id: 'content', label: '콘텐츠', icon: '🗺️' },
  { id: 'achievements', label: '업적', icon: '🏅' },
  { id: 'hall', label: '명예의 전당', icon: '🏆' },
  { id: 'social', label: '소셜', icon: '💬' },
  { id: 'feedback', label: '건의함', icon: '🐞' },
  { id: 'settle', label: '시즌 결산', icon: '📄' },
  { id: 'logs', label: '로그', icon: '📜' },
];

/** 스태프가 쓸 수 있는 탭 (사진 검수함만) */
const STAFF_TABS: TabId[] = ['reviews'];

export default function AdminPage() {
  return (
    <RequireAuth adminOnly allowStaff>
      <AdminShell />
    </RequireAuth>
  );
}

function AdminShell() {
  const { profile } = useAuth();
  const isStaffOnly = profile?.role === 'staff';
  const visibleTabs = isStaffOnly ? TABS.filter((item) => STAFF_TABS.includes(item.id)) : TABS;
  const [tab, setTab] = useState<TabId>(isStaffOnly ? 'reviews' : 'overview');
  const [pendingMembers, setPendingMembers] = useState(0);
  const [pendingSubmissions, setPendingSubmissions] = useState(0);
  const [pendingReports, setPendingReports] = useState(0);
  const [pendingFeedback, setPendingFeedback] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // 기능 검색(v1.3.3) — /admin?tab=feedback 처럼 해당 탭으로 바로 열립니다.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const apply = (href?: string) => {
      const query = href ? href.split('?')[1] ?? '' : window.location.search.replace(/^\?/, '');
      const requested = new URLSearchParams(query).get('tab');
      if (!requested) return;
      const allowed = isStaffOnly ? STAFF_TABS : TABS.map((item) => item.id);
      if ((allowed as string[]).includes(requested)) setTab(requested as TabId);
    };
    apply();
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ href?: string }>).detail;
      apply(detail?.href);
    };
    window.addEventListener('rq:navigate', handler);
    return () => window.removeEventListener('rq:navigate', handler);
  }, [isStaffOnly]);

  const loadCounts = useCallback(async () => {
    try {
      const supabase = getSupabase();
      const [membersRes, subsRes, reportsRes, feedbackRes] = await Promise.all([
        isStaffOnly
          ? Promise.resolve({ count: 0 })
          : supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        supabase.from('submissions').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        isStaffOnly
          ? Promise.resolve({ count: 0 })
          : supabase.from('content_reports').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        isStaffOnly
          ? Promise.resolve({ count: 0 })
          : supabase.from('feedback_reports').select('id', { count: 'exact', head: true }).eq('status', 'open'),
      ]);
      setPendingMembers(membersRes.count ?? 0);
      setPendingSubmissions(subsRes.count ?? 0);
      setPendingReports(reportsRes.count ?? 0);
      setPendingFeedback((feedbackRes as { count: number | null }).count ?? 0);
      setError(null);
    } catch (err) {
      setError(readableError(err));
    }
  }, [isStaffOnly]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts, tab]);

  return (
    <div className="animate-fade-up space-y-5">
      <header className="flex items-end justify-between gap-3">
        <div>
          <Link href="/mypage" className="inline-flex items-center gap-1 text-[11px] font-semibold text-steel hover:text-white">
            <ChevronLeftIcon className="h-3.5 w-3.5" /> 마이페이지
          </Link>
          <h1 className="mt-1 flex items-center gap-2 text-xl font-extrabold tracking-tight text-white">
            <ShieldIcon className="h-5 w-5 text-ember-400" /> {isStaffOnly ? '스태프 콘솔' : '관리자 콘솔'}
          </h1>
          <p className="mt-1 text-[11.5px] text-steel">
            {profile?.nickname} · {ROLE_LABEL[profile?.role ?? 'member']}
          </p>
        </div>
        <button type="button" onClick={() => void loadCounts()} className="btn-ghost px-3 py-2 text-[11.5px]">
          새로고침
        </button>
      </header>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {visibleTabs.map((item) => {
          const badge =
            item.id === 'members' && pendingMembers > 0
              ? pendingMembers
              : item.id === 'reviews' && pendingSubmissions > 0
                ? pendingSubmissions
                : item.id === 'social' && pendingReports > 0
                  ? pendingReports
                  : item.id === 'feedback' && pendingFeedback > 0
                    ? pendingFeedback
                    : null;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-bold transition ${
                tab === item.id
                  ? 'border-ember-500/40 bg-ember-500/15 text-ember-300'
                  : 'border-white/10 bg-white/[0.02] text-steel hover:text-white'
              }`}
            >
              <span>{item.icon}</span>
              {item.label}
              {badge ? (
                <span className="rounded-full bg-rose-500 px-1.5 text-[9.5px] font-extrabold text-white">{badge}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      {pendingMembers + pendingSubmissions + pendingReports + pendingFeedback > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ember-500/20 bg-ember-500/[0.07] px-3.5 py-2.5 text-[11.5px] text-ember-200">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-ember-400" />
          처리할 일이 있습니다
          {pendingMembers > 0 ? <Badge tone="ember">가입 {pendingMembers}건</Badge> : null}
          {pendingSubmissions > 0 ? <Badge tone="ember">검수 {pendingSubmissions}건</Badge> : null}
          {pendingReports > 0 ? <Badge tone="ember">신고 {pendingReports}건</Badge> : null}
          {pendingFeedback > 0 ? <Badge tone="ember">건의 {pendingFeedback}건</Badge> : null}
        </div>
      ) : null}

      {tab === 'overview' ? <AdminOverview pendingMembers={pendingMembers} pendingSubmissions={pendingSubmissions} onNavigate={setTab} /> : null}
      {tab === 'members' ? <MemberManager onChanged={loadCounts} /> : null}
      {tab === 'reviews' ? <SubmissionReview onChanged={loadCounts} /> : null}
      {tab === 'content' ? <ContentManager /> : null}
      {tab === 'achievements' ? <AchievementManager /> : null}
      {tab === 'hall' ? <HallOfFameManager /> : null}
      {tab === 'social' ? <SocialManager /> : null}
      {tab === 'feedback' ? <FeedbackManager onChanged={loadCounts} /> : null}
      {tab === 'settle' ? <SeasonSettlement /> : null}
      {tab === 'logs' ? <AdminLogList /> : null}

      {isStaffOnly ? (
        <p className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-[10.5px] leading-relaxed text-steel">
          스태프 계정은 <span className="font-bold text-white/80">사진 검수함</span>만 사용할 수 있습니다. 가입 승인 · 포인트 · 콘텐츠 ·
          업적 · 명예의 전당 · 설정은 관리자에게 문의해 주세요.
        </p>
      ) : null}
    </div>
  );
}
