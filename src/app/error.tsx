'use client';

import Link from 'next/link';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <p className="text-5xl">🔧</p>
      <h1 className="mt-4 text-xl font-extrabold text-white">잠시 문제가 생겼습니다</h1>
      <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-steel">
        {error.message || '네트워크 상태를 확인하고 다시 시도해 주세요.'}
      </p>
      <div className="mt-6 flex gap-2">
        <button type="button" className="btn-primary" onClick={reset}>
          다시 시도
        </button>
        <Link href="/" className="btn-ghost">
          홈으로
        </Link>
      </div>
    </div>
  );
}
