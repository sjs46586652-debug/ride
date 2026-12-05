'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { CompassIcon, HomeIcon, MedalIcon, TrophyIcon, UserIcon } from './icons';

// v2: 홈 / 퀘스트 / 랭킹 / 업적 / 마이 (스탬프 도감은 홈·업적 화면에서 1탭 진입)
const items = [
  { href: '/', label: '홈', Icon: HomeIcon },
  { href: '/quests', label: '퀘스트', Icon: CompassIcon },
  { href: '/ranking', label: '랭킹', Icon: TrophyIcon },
  { href: '/achievements', label: '업적', Icon: MedalIcon },
  { href: '/mypage', label: '마이', Icon: UserIcon },
] as const;

export function BottomNav() {
  const pathname = usePathname() ?? '/';

  if (pathname.startsWith('/auth')) return null;

  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.07] bg-charcoal-950/85 backdrop-blur-xl">
      <div className="safe-bottom mx-auto flex max-w-2xl items-stretch justify-between px-2 pt-1.5">
        {items.map(({ href, label, Icon }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex flex-1 flex-col items-center gap-1 rounded-xl px-1 py-1.5 transition-colors',
                active ? 'text-ember-400' : 'text-steel hover:text-white/80'
              )}
            >
              <span
                className={cn(
                  'flex h-8 w-12 items-center justify-center rounded-full transition-colors',
                  active && 'bg-ember-500/12'
                )}
              >
                <Icon className="h-[21px] w-[21px]" strokeWidth={active ? 2.1 : 1.8} />
              </span>
              <span className={cn('text-[10px]', active ? 'font-bold' : 'font-medium')}>{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
