'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from './AuthProvider';
import { Avatar } from './ui';
import { BellIcon, ShieldIcon } from './icons';
import { FeatureSearch } from './FeatureSearch';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase';
import { formatPoints, isAdmin } from '@/lib/utils';

export function TopBar() {
  const pathname = usePathname() ?? '/';
  const { profile, session } = useAuth();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured || !session?.user) {
      setUnread(0);
      return;
    }
    let alive = true;
    const supabase = getSupabase();
    void (async () => {
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', session.user.id)
        .is('read_at', null);
      if (alive) setUnread(count ?? 0);
    })();
    return () => {
      alive = false;
    };
  }, [session, pathname]);

  if (pathname.startsWith('/auth')) return null;

  return (
    <header className="safe-top sticky top-0 z-40 border-b border-white/[0.06] bg-charcoal-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white ring-1 ring-white/15">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand-yuja.png" alt="Team Yuja" className="h-full w-full object-cover" />
          </span>
          <span className="flex flex-col leading-none">
            <span className="text-[13px] font-extrabold tracking-[0.16em] text-white">TEAM YUJA</span>
            <span className="mt-0.5 text-[9px] font-semibold tracking-[0.22em] text-ember-500/80">
              TEAM YUJA · STAMP TOUR
            </span>
          </span>
        </Link>

        <div className="flex items-center gap-1.5">
          <FeatureSearch variant="header" />

          {profile ? (
            <Link
              href="/mypage"
              className="hidden items-center gap-1.5 rounded-full border border-ember-500/25 bg-ember-500/10 px-2.5 py-1 min-[440px]:flex"
            >
              <span className="text-[10px] font-bold text-ember-400">P</span>
              <span className="text-[12px] font-extrabold text-ember-200">
                {formatPoints(profile.points)}
              </span>
            </Link>
          ) : null}

          <Link
            href="/mypage#notifications"
            className="relative rounded-lg p-2 text-steel transition hover:bg-white/[0.06] hover:text-white"
            aria-label="알림"
          >
            <BellIcon className="h-5 w-5" />
            {unread > 0 ? (
              <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-ember-500 px-1 text-[9px] font-extrabold text-charcoal-950">
                {unread > 9 ? '9+' : unread}
              </span>
            ) : null}
          </Link>

          {isAdmin(profile?.role) ? (
            <Link
              href="/admin"
              className="rounded-lg p-2 text-ember-400 transition hover:bg-ember-500/10"
              aria-label="관리자"
            >
              <ShieldIcon className="h-5 w-5" />
            </Link>
          ) : null}

          {profile ? (
            <Link href="/mypage" aria-label="마이페이지">
              <Avatar nickname={profile.nickname} src={profile.avatar_url} size={30} />
            </Link>
          ) : null}
        </div>
      </div>
    </header>
  );
}
