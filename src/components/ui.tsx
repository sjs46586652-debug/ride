'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { XIcon } from './icons';

// ── 로딩 ─────────────────────────────────────────────────────
export function ScreenLoader({ label = '불러오는 중…' }: { label?: string }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-steel">
      <div className="relative h-12 w-12">
        <div className="absolute inset-0 rounded-full border-2 border-white/10" />
        <div className="absolute inset-0 animate-spin rounded-full border-2 border-transparent border-t-ember-500" />
      </div>
      <p className="text-xs tracking-wide">{label}</p>
    </div>
  );
}

export function SkeletonCard({ className }: { className?: string }) {
  return <div className={cn('skeleton h-24 w-full', className)} />;
}

// ── 섹션 헤더 ────────────────────────────────────────────────
export function SectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-[15px] font-bold tracking-tight text-white">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-[11px] text-steel">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

// ── 배지 ────────────────────────────────────────────────────
const badgeTones = {
  ember: 'bg-ember-500/15 text-ember-300 border-ember-500/25',
  green: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/25',
  red: 'bg-rose-500/15 text-rose-300 border-rose-500/25',
  blue: 'bg-sky-500/15 text-sky-300 border-sky-500/25',
  purple: 'bg-violet-500/15 text-violet-300 border-violet-500/25',
  gray: 'bg-white/[0.06] text-white/70 border-white/10',
} as const;

export type BadgeTone = keyof typeof badgeTones;

export function Badge({
  children,
  tone = 'gray',
  className,
}: {
  children: ReactNode;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold leading-5 tracking-wide',
        badgeTones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

// ── 진행률 ──────────────────────────────────────────────────
export function ProgressBar({
  value,
  className,
  tone = 'ember',
}: {
  value: number;
  className?: string;
  tone?: 'ember' | 'green';
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-white/[0.07]', className)}>
      <div
        className={cn(
          'h-full rounded-full transition-[width] duration-700',
          tone === 'ember'
            ? 'bg-gradient-to-r from-ember-600 via-ember-500 to-ember-400'
            : 'bg-gradient-to-r from-emerald-600 to-emerald-400'
        )}
        style={{ width: `${safe}%` }}
      />
    </div>
  );
}

export function ProgressRing({
  value,
  size = 132,
  stroke = 10,
  label,
  sublabel,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
}) {
  const safe = Math.max(0, Math.min(100, Math.round(value)));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safe / 100) * circumference;

  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <defs>
          <linearGradient id="ringGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#FDBA74" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={radius} stroke="rgba(255,255,255,0.07)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke="url(#ringGradient)"
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="transition-[stroke-dashoffset] duration-1000"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-2xl font-extrabold tracking-tight text-white">
          {label ?? `${safe}%`}
        </span>
        {sublabel ? <span className="mt-0.5 text-[10px] font-semibold text-steel">{sublabel}</span> : null}
      </div>
    </div>
  );
}

// ── 스탯 카드 ────────────────────────────────────────────────
export function StatCard({
  label,
  value,
  unit,
  icon,
  hint,
}: {
  label: string;
  value: string | number;
  unit?: string;
  icon?: ReactNode;
  hint?: string;
}) {
  return (
    <div className="card-pad">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wide text-steel">{label}</span>
        {icon ? <span className="text-ember-400/80">{icon}</span> : null}
      </div>
      <div className="mt-2 flex items-baseline gap-1">
        <span className="text-[22px] font-extrabold leading-none tracking-tight text-white">{value}</span>
        {unit ? <span className="text-[11px] font-bold text-steel">{unit}</span> : null}
      </div>
      {hint ? <p className="mt-1 text-[10px] text-steel/80">{hint}</p> : null}
    </div>
  );
}

// ── 빈 상태 ─────────────────────────────────────────────────
export function EmptyState({
  icon = '🏍️',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-white/[0.02] px-6 py-10 text-center">
      <span className="text-3xl">{icon}</span>
      <p className="mt-3 text-sm font-bold text-white/90">{title}</p>
      {description ? <p className="mt-1 max-w-xs text-xs leading-relaxed text-steel">{description}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

// ── 알림 박스 ───────────────────────────────────────────────
export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: 'info' | 'error' | 'success' | 'warn';
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    info: 'border-sky-500/25 bg-sky-500/10 text-sky-200',
    error: 'border-rose-500/25 bg-rose-500/10 text-rose-200',
    success: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-200',
    warn: 'border-amber-500/25 bg-amber-500/10 text-amber-200',
  } as const;
  return (
    <div className={cn('rounded-xl border px-3.5 py-2.5 text-[12.5px] leading-relaxed', tones[tone], className)}>
      {children}
    </div>
  );
}

// ── 아바타 ──────────────────────────────────────────────────
export function Avatar({
  nickname,
  src,
  size = 40,
  ring = false,
  zoomable = true,
}: {
  nickname: string | null | undefined;
  src?: string | null;
  size?: number;
  ring?: boolean;
  zoomable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const text = (nickname ?? 'RQ').trim().slice(0, 2).toUpperCase();
  const canZoom = Boolean(src && zoomable);

  return (
    <>
      <div
        role={canZoom ? 'button' : undefined}
        tabIndex={canZoom ? 0 : undefined}
        onClick={
          canZoom
            ? (e) => {
                e.preventDefault();
                e.stopPropagation();
                setOpen(true);
              }
            : undefined
        }
        className={cn(
          'relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-charcoal-700 text-[13px] font-bold text-white/80',
          ring && 'ring-2 ring-ember-500/50 ring-offset-2 ring-offset-charcoal-950',
          canZoom && 'cursor-pointer'
        )}
        style={{ width: size, height: size }}
      >
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={nickname ?? '프로필'} className="h-full w-full object-cover" />
        ) : (
          <span>{text}</span>
        )}
      </div>

      {open && src && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen flex-col items-center justify-center overflow-hidden bg-black p-4"
              onClick={(e) => {
                e.stopPropagation();
                setOpen(false);
              }}
            >
              <div className="mb-3 flex w-full max-w-md shrink-0 items-center justify-between">
                <p className="truncate text-sm font-extrabold text-white">{nickname ?? '프로필 사진'}</p>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-xl border border-white/20 px-3 py-1.5 text-xs font-bold text-white"
                >
                  닫기 ✕
                </button>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={nickname ?? '프로필 사진'}
                className="max-h-[78dvh] max-w-full rounded-xl object-contain"
              />
            </div>,
            document.body
          )
        : null}
    </>
  );
}

// ── 모달 ────────────────────────────────────────────────────
export function Modal({
  open,
  onClose,
  title,
  children,
  size = 'md',
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  footer?: ReactNode;
}) {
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

  const widths = {
    sm: 'max-w-sm',
    md: 'max-w-md',
    lg: 'max-w-2xl',
    xl: 'max-w-4xl',
  } as const;

  // 카드(backdrop-blur) 안에 중첩되면 fixed 가 그 카드 기준으로 갇히므로 body 포털로 띄웁니다.
  if (!open || !mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cn(
          'relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-white/10 bg-charcoal-900 pb-[env(safe-area-inset-bottom)] shadow-2xl sm:rounded-2xl sm:pb-0',
          widths[size]
        )}
      >
        <div className="flex items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <h3 className="text-sm font-bold text-white">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-steel transition hover:bg-white/[0.06] hover:text-white"
            aria-label="닫기"
          >
            <XIcon className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="border-t border-white/[0.06] px-5 py-4">{footer}</div> : null}
      </div>
    </div>,
    document.body
  );
}

// ── Supabase 미설정 안내 ────────────────────────────────────
export function SetupNotice() {
  return (
    <div className="mx-auto max-w-lg px-5 py-16">
      <div className="card-pad">
        <p className="text-xs font-bold tracking-widest text-ember-400">SETUP REQUIRED</p>
        <h1 className="mt-2 text-xl font-extrabold text-white">Supabase 연결이 필요합니다</h1>
        <p className="mt-2 text-sm leading-relaxed text-steel">
          프로젝트 루트에 <code className="rounded bg-white/10 px-1">.env.local</code> 파일을 만들고 아래 두 값을
          채워 주세요. 값은 Supabase Dashboard → Project Settings → API 에서 복사할 수 있습니다.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl bg-charcoal-950 p-4 text-[11.5px] leading-relaxed text-emerald-300">
{`NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOi...`}
        </pre>
        <p className="mt-4 text-xs leading-relaxed text-steel">
          그 다음 <code className="rounded bg-white/10 px-1">supabase/schema.sql</code> 을 SQL Editor 에서
          실행하면 준비가 끝납니다. 자세한 순서는 README.md 를 따라 해 주세요.
        </p>
      </div>
    </div>
  );
}
