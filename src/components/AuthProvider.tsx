'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import { getSupabase, isSupabaseConfigured, markAuthSignedOut, readableError } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  profile: Profile | null;
  error: string | null;
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true);

  /** 마지막으로 화면에 올린 프로필 (일시적 오류로 지워지지 않게 지켜 줍니다) */
  const profileRef = useRef<Profile | null>(null);
  const profileUserIdRef = useRef<string | null>(null);
  /** 사용자가 직접 로그아웃했는지 — 이때만 세션·프로필을 지웁니다. */
  const userSignOut = useRef(false);
  /** 일시적 SIGNED_OUT 에서 세션 복구를 이미 시도했는지 (한 번만) */
  const recoveryTried = useRef(false);

  const applyProfile = useCallback((row: Profile | null, userId: string | null) => {
    profileRef.current = row;
    profileUserIdRef.current = row ? userId : null;
    setProfile(row);
  }, []);

  const loadProfile = useCallback(async (userId: string, metadata?: Record<string, unknown>) => {
    try {
      const supabase = getSupabase();
      const { data, error: selectError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (selectError) throw selectError;

      let row = data as Profile | null;

      // 트리거가 아직 실행되지 못한 예외 상황 보정
      if (!row && metadata) {
        const username = String(metadata.username ?? '').toLowerCase().replace(/[^a-z0-9_]/g, '');
        const nickname = String(metadata.nickname ?? '').trim();
        const bike = String(metadata.bike_model ?? '').trim() || null;
        if (username.length >= 3) {
          const { data: inserted } = await supabase
            .from('profiles')
            .insert({
              id: userId,
              username,
              nickname: nickname.length >= 2 ? nickname : username,
              bike_model: bike,
            })
            .select('*')
            .maybeSingle();
          row = (inserted as Profile | null) ?? null;
        }
      }

      if (mounted.current) {
        if (row) {
          applyProfile(row, userId);
          setError(null);
          return;
        }
        // 조회는 성공했는데 행이 없음 — 같은 사용자의 프로필을 이미 갖고 있으면 유지합니다.
        if (!(profileRef.current && profileUserIdRef.current === userId)) {
          applyProfile(null, null);
        }
        setError(null);
      }
    } catch (err) {
      if (mounted.current) {
        // v1.3.11 — 백그라운드 복귀·토큰 갱신 중 일시적 오류로 조회가 실패해도
        // 이미 갖고 있는 프로필은 지우지 않습니다.
        if (profileRef.current && profileUserIdRef.current === userId) return;
        applyProfile(null, null);
        setError(readableError(err));
      }
    }
  }, [applyProfile]);

  useEffect(() => {
    mounted.current = true;

    if (!isSupabaseConfigured) {
      setLoading(false);
      return () => {
        mounted.current = false;
      };
    }

    const supabase = getSupabase();

    void (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (!mounted.current) return;
        setSession(data.session ?? null);
        if (data.session?.user) {
          await loadProfile(data.session.user.id, data.session.user.user_metadata);
        }
      } catch (err) {
        if (mounted.current) setError(readableError(err));
      } finally {
        if (mounted.current) setLoading(false);
      }
    })();

    const { data: listener } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted.current) return;
      if (event === 'SIGNED_OUT' || !nextSession) {
        if (userSignOut.current) {
          applyProfile(null, null);
          setSession(null);
          return;
        }
        // 사용자가 누르지 않았는데 세션이 사라졌다 → 한 번만 조용히 복구를 시도합니다.
        if (!recoveryTried.current) {
          recoveryTried.current = true;
          setTimeout(() => {
            if (!mounted.current) return;
            void (async () => {
              try {
                const { data: recovered } = await supabase.auth.getSession();
                if (!mounted.current) return;
                const next = recovered.session ?? null;
                setSession(next);
                if (next?.user) {
                  await loadProfile(next.user.id, next.user.user_metadata as Record<string, unknown>);
                } else {
                  applyProfile(null, null);
                }
              } catch {
                if (mounted.current) applyProfile(null, null);
              }
            })();
          }, 600);
          return;
        }
        applyProfile(null, null);
        setSession(null);
        return;
      }
      recoveryTried.current = false;
      // 새로 로그인/세션이 살아 있으면 '직접 로그아웃' 상태를 해제합니다.
      userSignOut.current = false;
      setSession(nextSession);
      // 콜백 안에서 직접 await 하면 Supabase auth 락과 충돌할 수 있어 다음 tick 으로 미룹니다.
      const userId = nextSession.user.id;
      const metadata = nextSession.user.user_metadata as Record<string, unknown>;
      setTimeout(() => {
        if (mounted.current) void loadProfile(userId, metadata);
      }, 0);
    });

    return () => {
      mounted.current = false;
      listener.subscription.unsubscribe();
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    const current = session?.user;
    if (!current) return;
    await loadProfile(current.id, current.user_metadata as Record<string, unknown>);
  }, [loadProfile, session]);

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    // 사용자가 직접 끊은 세션 — 저장된 세션과 사본을 모두 지웁니다.
    userSignOut.current = true;
    markAuthSignedOut();
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setSession(null);
    applyProfile(null, null);
  }, [applyProfile]);

  return (
    <AuthContext.Provider
      value={{
        configured: isSupabaseConfigured,
        loading,
        session,
        profile,
        error,
        refreshProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth 는 AuthProvider 안에서만 사용할 수 있습니다.');
  return context;
}
