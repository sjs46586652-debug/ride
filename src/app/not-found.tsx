import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-6 text-center">
      <p className="text-5xl">🛣️</p>
      <h1 className="mt-4 text-xl font-extrabold text-white">길을 잃으셨나요?</h1>
      <p className="mt-2 text-[13px] leading-relaxed text-steel">
        찾으시는 페이지가 없거나 이동되었습니다.
      </p>
      <Link href="/" className="btn-primary mt-6">
        홈으로 돌아가기
      </Link>
    </div>
  );
}
