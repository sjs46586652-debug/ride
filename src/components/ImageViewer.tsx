'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

/**
 * 인증 사진·썸네일을 화면 가득 크게 보는 뷰어.
 * - React Portal 로 document.body 에 그려 헤더/하단 내비에 가리지 않습니다.
 * - 배경 탭 · 닫기 버튼 · ESC 로 닫힙니다.
 */
export function ImageViewer({
  src,
  title,
  subtitle,
  onClose,
}: {
  src: string | null | undefined;
  title?: string;
  subtitle?: string;
  onClose: () => void;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!src) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [src, onClose]);

  if (!mounted || !src) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title ?? '인증 사진 크게 보기'}
      className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen flex-col overflow-hidden bg-black/95"
      onClick={onClose}
    >
      <div
        className="flex w-full shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-4"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="min-w-0">
          <p className="truncate text-sm font-extrabold text-white">{title ?? '인증 사진'}</p>
          {subtitle ? <p className="mt-0.5 truncate text-[11px] text-steel">{subtitle}</p> : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="shrink-0 rounded-xl border border-white/20 px-3 py-1.5 text-xs font-bold text-white"
        >
          닫기 ✕
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center justify-center px-2 pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={title ?? '인증 사진'}
          className="max-h-full max-w-full rounded-xl object-contain"
          onClick={(event) => event.stopPropagation()}
        />
      </div>
    </div>,
    document.body
  );
}
