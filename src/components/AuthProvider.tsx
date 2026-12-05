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
import { getSupabase, isSupabaseConfigured, readableError } from '@/lib/supabase';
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
        setProfile(row);
        setError(null);
      }
    } catch (err) {
      if (mounted.current) {
        setProfile(null);
        setError(readableError(err));
      }
    }
  }, []);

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
      setSession(nextSession);
      if (event === 'SIGNED_OUT' || !nextSession) {
        setProfile(null);
        return;
      }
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
    const supabase = getSupabase();
    await supabase.auth.signOut();
    setSession(null);
    setProfile(null);
  }, []);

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
