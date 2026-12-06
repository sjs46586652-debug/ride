'use client';

/**
 * 닉네임 옆에 붙는 칭호 배지 (v1.2.0 · 9번)
 * profiles.equipped_title 이 있으면 [칭호] 형태로 작게 보여줍니다.
 */
export function TitleBadge({
  title,
  className = '',
  tone = 'ember',
}: {
  title?: string | null;
  className?: string;
  tone?: 'ember' | 'gold' | 'plain';
}) {
  const value = (title ?? '').trim();
  if (!value) return null;

  const palette =
    tone === 'gold'
      ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
      : tone === 'plain'
        ? 'border-white/15 bg-white/[0.06] text-white/80'
        : 'border-ember-500/35 bg-ember-500/12 text-ember-300';

  return (
    <span
      className={`inline-flex max-w-[9rem] shrink-0 items-center truncate rounded-full border px-1.5 py-[1px] text-[9.5px] font-extrabold leading-tight ${palette} ${className}`}
      title={`칭호 · ${value}`}
    >
      {value}
    </span>
  );
}
