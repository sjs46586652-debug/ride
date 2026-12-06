'use client';

import { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { ScreenLoader, SetupNotice } from './ui';
import { LogOutIcon, ShieldIcon } from './icons';
import { isAdminRole, STATUS_LABEL } from '@/lib/types';

/**
 * 승인된 회원만 내용을 볼 수 있게 감싸는 가드.
 * - 비로그인 → /auth 로 이동
 * - 승인 대기/거절/정지 → 안내 화면
 * - adminOnly → 관리자만
 */
export function RequireAuth({
  children,
  adminOnly = false,
  allowStaff = false,
}: {
  children: ReactNode;
  adminOnly?: boolean;
  /** 스태프(사진 검수 전용)도 들어올 수 있는 화면 */
  allowStaff?: boolean;
}) {
  const { configured, loading, session, profile, signOut, refreshProfile } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) router.replace('/auth');
  }, [loading, session, router]);

  if (!configured) return <SetupNotice />;

  if (loading) return <ScreenLoader label="라이더 정보 확인 중…" />;

  if (!session) {
    return <ScreenLoader label="로그인 화면으로 이동 중…" />;
  }

  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <p className="text-3xl">🛠️</p>
        <h1 className="mt-4 text-lg font-bold text-white">프로필을 불러오지 못했습니다</h1>
        <p className="mt-2 text-sm text-steel">
          supabase/schema.sql 의 profiles 트리거가 정상 실행되었는지 확인한 뒤 다시 시도해 주세요.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button type="button" className="btn-ghost" onClick={() => void refreshProfile()}>
            다시 시도
          </button>
          <button type="button" className="btn-danger" onClick={() => void signOut()}>
            로그아웃
          </button>
        </div>
      </div>
    );
  }

  if (profile.status !== 'approved') {
    return <StatusScreen status={profile.status} reason={profile.reject_reason} />;
  }

  if (adminOnly && !isAdminRole(profile.role) && !(allowStaff && profile.role === 'staff')) {
    return (
      <div className="mx-auto max-w-md px-5 py-20 text-center">
        <ShieldIcon className="mx-auto h-10 w-10 text-rose-400/80" />
        <h1 className="mt-4 text-lg font-bold text-white">관리자 전용 페이지입니다</h1>
        <p className="mt-2 text-sm text-steel">운영진 계정으로 로그인해 주세요.</p>
        <Link href="/" className="btn-ghost mt-6 inline-flex">
          홈으로 돌아가기
        </Link>
      </div>
    );
  }

  return <>{children}</>;
}

function StatusScreen({ status, reason }: { status: string; reason: string | null }) {
  const { signOut, refreshProfile, profile } = useAuth();
  const isRejected = status === 'rejected';
  const isSuspended = status === 'suspended';

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-5">
      <div className="card-pad text-center">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-3xl ${
            isRejected || isSuspended ? 'bg-rose-500/10' : 'bg-ember-500/10'
          }`}
        >
          {isRejected ? '🚫' : isSuspended ? '⏸️' : '⏳'}
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-white">
          {isRejected ? '가입이 거절되었습니다' : isSuspended ? '이용이 정지되었습니다' : '가입 승인 대기 중입니다'}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-steel">
          {isRejected || isSuspended
            ? '동호회 운영진에게 문의해 주세요.'
            : `${profile?.nickname ?? '라이더'} 님, 운영진이 가입을 확인하고 있습니다. 승인되면 모든 퀘스트에 참여할 수 있습니다.`}
        </p>

        {reason ? (
          <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-left text-[12.5px] text-rose-200">
            <span className="font-bold">사유 · </span>
            {reason}
          </div>
        ) : null}

        <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-steel">
          <span className="rounded-full border border-white/10 px-2 py-0.5">{STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}</span>
          <span>@{profile?.username}</span>
        </div>

        <div className="mt-6 flex flex-col gap-2">
          <button type="button" className="btn-primary" onClick={() => void refreshProfile()}>
            승인 상태 다시 확인
          </button>
          <button type="button" className="btn-ghost" onClick={() => void signOut()}>
            <LogOutIcon className="h-4 w-4" /> 로그아웃
          </button>
        </div>
      </div>
    </div>
  );
}
