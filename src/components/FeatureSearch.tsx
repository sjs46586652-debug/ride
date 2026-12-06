'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { SearchIcon, XIcon } from './icons';
import {
  FEATURE_GROUP_LABEL,
  FEATURE_GROUP_ORDER,
  popularFeatures,
  searchFeatures,
  type FeatureGroup,
  type FeatureItem,
} from '@/lib/featureSearch';

/**
 * 기능 검색 (v1.3.3)
 *
 * - 전역 헤더(TopBar)의 🔍 버튼과 홈 상단 검색바에서 열립니다.
 * - 입력하면 카탈로그(lib/featureSearch.ts)를 실시간으로 뒤져 결과를 보여 주고,
 *   고르면 해당 화면으로 바로 이동합니다. (건의함·알림 설정·관리자 탭 등)
 * - 빈 입력에서는 자주 찾는 기능 칩과 전체 목록을 보여 줍니다.
 */

type Variant = 'header' | 'home';

export function FeatureSearch({ variant = 'header' }: { variant?: Variant }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="기능 검색"
          className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2 py-1.5 text-steel transition hover:border-ember-500/30 hover:text-white"
        >
          <SearchIcon className="h-4 w-4" />
          <span className="hidden text-[11px] font-bold sm:inline">검색</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="기능 검색 열기"
          className="group flex w-full items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-left transition active:scale-[0.99] hover:border-ember-500/30"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-ember-300">
            <SearchIcon className="h-4 w-4" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-extrabold text-white">기능 검색</span>
            <span className="mt-0.5 block truncate text-[11px] font-semibold text-steel">
              건의함 · 알림 설정 · 명예의 전당 · 관리자 탭까지 바로 이동
            </span>
          </span>
          <span className="shrink-0 rounded-lg border border-white/10 px-2 py-1 text-[10px] font-bold text-steel">
            찾기
          </span>
        </button>
      )}

      <FeatureSearchModal open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function FeatureSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { profile } = useAuth();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [mounted, setMounted] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    const timer = setTimeout(() => inputRef.current?.focus(), 60);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      clearTimeout(timer);
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  const results = useMemo(() => searchFeatures(query, profile?.role), [query, profile?.role]);
  const popular = useMemo(() => popularFeatures(profile?.role), [profile?.role]);
  const trimmed = query.trim();

  const move = useCallback(
    (target: FeatureItem) => {
      onClose();
      router.push(target.href);
      // 이미 같은 페이지에 있어도(주소만 바뀌는 경우) 화면이 반응하도록 이벤트를 보냅니다.
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('rq:navigate', { detail: { href: target.href } }));
        if (target.openEvent) window.dispatchEvent(new CustomEvent(`rq:open-${target.openEvent}`));
      }, 90);
    },
    [onClose, router]
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((prev) => Math.min(prev + 1, Math.max(0, results.length - 1)));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((prev) => Math.max(0, prev - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[active] ?? results[0];
      if (target) move(target);
    }
  };

  if (!open || !mounted) return null;

  const grouped = FEATURE_GROUP_ORDER.map((group) => ({
    group,
    items: results.filter((item) => item.group === group),
  })).filter((row) => row.items.length > 0);

  return createPortal(
    <div className="fixed inset-0 z-[260] flex items-start justify-center px-3 pt-[8vh] sm:px-5">
      <button type="button" aria-label="닫기" onClick={onClose} className="absolute inset-0 bg-black/80 backdrop-blur-sm" />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="기능 검색"
        className="relative flex max-h-[80dvh] w-full max-w-lg animate-fade-up flex-col overflow-hidden rounded-2xl border border-white/10 bg-charcoal-900 shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-3">
          <SearchIcon className="h-4 w-4 shrink-0 text-ember-400" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            placeholder="어디로 갈까요? 예: 건의함, 알림, 명예"
            aria-label="기능 검색어"
            className="min-w-0 flex-1 bg-transparent text-[14px] font-semibold text-white outline-none placeholder:text-steel/70"
          />
          {trimmed ? (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="검색어 지우기"
              className="shrink-0 rounded-full px-1.5 py-0.5 text-[10.5px] font-bold text-steel hover:text-white"
            >
              지우기
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-steel hover:text-white"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="relative flex-1 overflow-y-auto px-3 py-3">
          {trimmed.length === 0 ? (
            <>
              <p className="px-1 text-[10.5px] font-extrabold tracking-[0.18em] text-steel">자주 찾는 기능</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {popular.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => move(item)}
                    className="flex items-center gap-1.5 rounded-full border border-ember-500/25 bg-ember-500/10 px-3 py-1.5 text-[11.5px] font-bold text-ember-200 transition hover:border-ember-500/50 hover:text-white"
                  >
                    <span>{item.icon}</span>
                    {item.title}
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {results.length === 0 ? (
            <div className="mt-6 rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center">
              <p className="text-2xl">🔍</p>
              <p className="mt-2 text-[13px] font-bold text-white">“{query.trim()}” 에 맞는 기능이 없습니다</p>
              <p className="mt-1 text-[11px] leading-relaxed text-steel">
                다른 말로 찾아보세요. 예: 건의 · 알림 · 가이드 · 도감 · 랭킹 · 관리자
              </p>
            </div>
          ) : (
            grouped.map(({ group, items }) => (
              <div key={group} className="mt-3 first:mt-2">
                <p className="px-1 text-[10px] font-extrabold tracking-[0.18em] text-steel">
                  {FEATURE_GROUP_LABEL[group as FeatureGroup]}
                </p>
                <div className="mt-1.5 space-y-1">
                  {items.map((item) => {
                    const index = results.indexOf(item);
                    const isActive = index === active;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActive(index)}
                        onClick={() => move(item)}
                        className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition ${
                          isActive
                            ? 'border-ember-500/40 bg-ember-500/[0.12]'
                            : 'border-transparent bg-white/[0.02] hover:border-white/10'
                        }`}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.05] text-[15px]">
                          {item.icon}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[12.5px] font-extrabold text-white">{item.title}</span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-steel">{item.description}</span>
                        </span>
                        <span className="shrink-0 rounded-full border border-white/[0.08] bg-white/[0.03] px-2 py-0.5 text-[9.5px] font-bold text-steel">
                          {item.location}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] px-4 py-2.5">
          <p className="text-[10px] text-steel/80">
            {trimmed ? `${results.length}개 결과 · ↑↓ 이동, Enter 바로가기` : `전체 ${results.length}개 기능 · 고르면 바로 이동`}
          </p>
          <p className="text-[10px] font-semibold text-steel/70">ESC 닫기</p>
        </div>
      </div>
    </div>,
    document.body
  );
}
