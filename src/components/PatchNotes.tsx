'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { APP_VERSION, LATEST_PATCH_NOTE, PATCH_NOTES } from '@/lib/patchNotes';
import { formatDate } from '@/lib/utils';
import { ChevronRightIcon, XIcon } from './icons';

/**
 * 홈 최상단 "패치노트 v1.1.1" 배너 — 누르면 버전별 패치 내역 모달이 열립니다.
 * 목록은 src/lib/patchNotes.ts 하나에서 관리합니다.
 */
export function PatchNotesButton() {
  const [open, setOpen] = useState(false);

  // 기능 검색(v1.3.3)에서 "패치노트"를 고르면 바로 열립니다. (다른 화면에서도 동작)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('open') === 'patchnotes') setOpen(true);
    const handler = () => setOpen(true);
    window.addEventListener('rq:open-patchnotes', handler);
    return () => window.removeEventListener('rq:open-patchnotes', handler);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="group relative flex w-full items-center gap-3 overflow-hidden rounded-2xl border border-ember-500/25 bg-gradient-to-r from-ember-500/15 via-ember-500/[0.06] to-charcoal-900 px-4 py-3 text-left shadow-card transition active:scale-[0.99]"
        aria-label={`패치노트 열기 (현재 버전 v${APP_VERSION})`}
      >
        <span className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full bg-ember-500/20 blur-2xl" />
        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ember-500/20 text-lg">
          📋
        </span>
        <span className="relative min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="text-[13px] font-extrabold text-white">패치노트</span>
            <span className="rounded-full border border-ember-500/30 bg-ember-500/15 px-2 py-0.5 text-[10px] font-extrabold text-ember-300">
              v{APP_VERSION}
            </span>
            <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300">
              NEW
            </span>
          </span>
          <span className="mt-0.5 block truncate text-[11px] font-semibold text-ember-100/80">
            {LATEST_PATCH_NOTE?.title ?? '업데이트 내역을 확인하세요'}
          </span>
        </span>
        <ChevronRightIcon className="relative h-4 w-4 shrink-0 text-ember-300/80 transition group-hover:translate-x-0.5" />
      </button>

      <PatchNotesModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function PatchNotesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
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
  }, [open, onClose]);

  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[220] flex items-end justify-center sm:items-center sm:px-5">
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="absolute inset-0 bg-black/80 backdrop-blur-sm"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="패치노트"
        className="relative flex max-h-[88dvh] w-full max-w-lg animate-fade-up flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-charcoal-900 pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-3xl sm:pb-0"
      >
        <div className="pointer-events-none absolute -left-20 -top-24 h-56 w-56 rounded-full bg-ember-500/15 blur-3xl" />

        <div className="relative flex items-start gap-3 border-b border-white/[0.07] px-5 pb-4 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-extrabold tracking-[0.24em] text-ember-400">PATCH NOTES</p>
            <h2 className="mt-1 text-lg font-extrabold tracking-tight text-white">Team Yuja 업데이트</h2>
            <p className="mt-0.5 text-[11px] text-steel">
              현재 버전 <span className="font-bold text-ember-300">v{APP_VERSION}</span> · 최신순으로 정리했습니다
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-steel transition hover:text-white"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        <div className="relative overflow-y-auto px-5 py-4">
          <ol className="space-y-4">
            {PATCH_NOTES.map((note, index) => {
              const latest = index === 0;
              return (
                <li
                  key={note.version}
                  className={
                    latest
                      ? 'rounded-2xl border border-ember-500/25 bg-ember-500/[0.07] p-4'
                      : 'rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4'
                  }
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={
                        latest
                          ? 'rounded-lg bg-ember-500 px-2 py-0.5 text-[11.5px] font-extrabold text-charcoal-950'
                          : 'rounded-lg border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[11.5px] font-extrabold text-white/80'
                      }
                    >
                      v{note.version}
                    </span>
                    {latest ? (
                      <span className="rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold text-emerald-300">
                        최신
                      </span>
                    ) : null}
                    <span className="ml-auto text-[10.5px] font-semibold text-steel">{formatDate(note.date)}</span>
                  </div>

                  <p className="mt-2 text-[13px] font-extrabold text-white">{note.title}</p>

                  <ul className="mt-2 space-y-1.5">
                    {note.highlights.map((line) => (
                      <li key={line} className="flex gap-2 text-[11.5px] leading-relaxed text-white/70">
                        <span className={latest ? 'mt-[3px] text-ember-400' : 'mt-[3px] text-steel'}>•</span>
                        <span className="min-w-0 flex-1">{line}</span>
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>

          <p className="mt-4 rounded-xl border border-white/[0.06] bg-white/[0.02] px-3 py-2.5 text-[10.5px] leading-relaxed text-steel">
            앱을 지우지 않아도 새 패치가 자동으로 적용됩니다. 다음 업데이트는 v
            {nextVersion(APP_VERSION)} 로 이 목록 맨 위에 추가됩니다.
          </p>
        </div>

        <div className="relative border-t border-white/[0.07] px-5 py-3">
          <button type="button" onClick={onClose} className="btn-primary w-full py-2.5 text-[13px]">
            확인
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

function nextVersion(version: string): string {
  const parts = version.split('.').map((part) => Number(part));
  if (parts.length !== 3 || parts.some((part) => Number.isNaN(part))) return version;
  return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
}
