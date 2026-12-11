import { questIconKey, questIconSrc, themeColor, withAlpha } from '@/lib/questIcon';

/**
 * 퀘스트 카드 아이콘 (v1.3.12)
 * 이모지(📍) 대신 테마 PNG 아이콘을 그립니다. 웹·앱이 같은 256px 파일을 씁니다.
 */
export function QuestIcon({
  quest,
  size = 28,
  chip = 44,
  radius = 16,
  status = 'default',
  className = '',
}: {
  quest: { theme?: string | null; icon_key?: string | null; type?: string | null } | null | undefined;
  /** 아이콘 크기(px) */
  size?: number;
  /** 칩(배경) 크기(px) — 0 이면 배경 없이 아이콘만 */
  chip?: number;
  /** 칩 모서리(px) */
  radius?: number;
  status?: 'default' | 'approved' | 'rejected';
  className?: string;
}) {
  const color = themeColor(quest?.theme);
  const src = questIconSrc(questIconKey(quest));
  const border =
    status === 'approved'
      ? 'rgba(52, 211, 153, 0.45)'
      : status === 'rejected'
        ? 'rgba(251, 113, 133, 0.45)'
        : withAlpha(color, 0.28);

  const image = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} style={{ width: size, height: size }} className="object-contain" draggable={false} />
  );

  if (!chip) return <span className={className}>{image}</span>;

  return (
    <span
      className={`flex shrink-0 items-center justify-center ${className}`}
      style={{
        width: chip,
        height: chip,
        borderRadius: radius,
        backgroundColor: withAlpha(color, 0.14),
        border: `1px solid ${border}`,
      }}
    >
      {image}
    </span>
  );
}
