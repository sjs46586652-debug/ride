'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AuthProvider';
import { BikeModelFields } from '@/components/BikeModelFields';
import { joinBikeModel } from '@/lib/bikeModel';
import { Alert, ScreenLoader, SetupNotice } from '@/components/ui';
import { CheckIcon, LogOutIcon, RefreshIcon } from '@/components/icons';
import {
  AUTO_LOGIN_KEY,
  REMEMBER_ID_KEY,
  SAVED_ID_KEY,
  getSupabase,
  isSupabaseConfigured,
  readableError,
  setAutoLoginEnabled,
  usernameToEmail,
} from '@/lib/supabase';
import { STATUS_LABEL } from '@/lib/types';

type Mode = 'login' | 'signup';

export default function AuthPage() {
  const { configured, loading, session, profile, refreshProfile, signOut } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('login');

  useEffect(() => {
    if (!loading && session && profile?.status === 'approved') {
      router.replace('/');
    }
  }, [loading, session, profile?.status, router]);

  if (!configured) return <SetupNotice />;
  if (loading) return <ScreenLoader label="세션 확인 중…" />;

  if (session && profile && profile.status !== 'approved') {
    return <PendingScreen status={profile.status} reason={profile.reject_reason} onRefresh={refreshProfile} onSignOut={signOut} />;
  }

  if (session && !profile) {
    return <ScreenLoader label="프로필 준비 중…" />;
  }

  if (session && profile?.status === 'approved') {
    return <ScreenLoader label="홈으로 이동 중…" />;
  }

  return (
    <div className="animate-fade-up">
      {/* 브랜드 히어로 */}
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-charcoal-900 px-5 py-7 text-center shadow-card">
        <div className="pointer-events-none absolute -top-24 left-1/2 h-56 w-56 -translate-x-1/2 rounded-full bg-ember-500/20 blur-3xl" />
        <div className="relative mx-auto flex h-20 w-20 items-center justify-center overflow-hidden rounded-2xl bg-white ring-1 ring-white/15">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand-yuja.png" alt="Team Yuja" className="h-full w-full object-cover" />
        </div>
        <h1 className="relative mt-4 text-[22px] font-extrabold tracking-[0.18em] text-white">TEAM YUJA</h1>
        <p className="relative mt-1 text-[11.5px] leading-relaxed text-steel">
          유유자적 낭만라이더 · 라이딩하며 스탬프를 모으는 동호회 전용 스탬프투어
          <br />
          <span className="text-ember-400/90">가입 후 운영진 승인</span>이 완료되면 모든 퀘스트에 참여할 수 있습니다.
        </p>
      </div>

      {/* 로그인 / 회원가입 탭 */}
      <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl border border-white/[0.07] bg-charcoal-900/70 p-1">
        {(['login', 'signup'] as const).map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setMode(value)}
            className={`rounded-xl px-3 py-2.5 text-[13px] font-bold transition ${
              mode === value ? 'bg-ember-500 text-charcoal-950 shadow-glow' : 'text-steel hover:text-white'
            }`}
          >
            {value === 'login' ? '로그인' : '회원가입'}
          </button>
        ))}
      </div>

      <div className="mt-4">{mode === 'login' ? <LoginForm /> : <SignupForm onDone={() => setMode('login')} />}</div>
    </div>
  );
}

// ── 로그인 ───────────────────────────────────────────────────
function LoginForm() {
  const { refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberId, setRememberId] = useState(true);
  const [autoLogin, setAutoLogin] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const savedRemember = window.localStorage.getItem(REMEMBER_ID_KEY) !== 'false';
    const savedAuto = window.localStorage.getItem(AUTO_LOGIN_KEY) !== 'false';
    const savedId = window.localStorage.getItem(SAVED_ID_KEY) ?? '';
    setRememberId(savedRemember);
    setAutoLogin(savedAuto);
    if (savedRemember && savedId) setUsername(savedId);
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    const id = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(id)) {
      setError('아이디는 영문 소문자·숫자·밑줄 3~20자입니다.');
      return;
    }
    if (password.length < 6) {
      setError('비밀번호는 6자 이상이어야 합니다.');
      return;
    }
    setBusy(true);
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(REMEMBER_ID_KEY, rememberId ? 'true' : 'false');
        if (rememberId) {
          window.localStorage.setItem(SAVED_ID_KEY, id);
        } else {
          window.localStorage.removeItem(SAVED_ID_KEY);
        }
        // 자동 로그인을 끄면 저장해 둔 세션 사본도 함께 지웁니다. (v1.3.11)
        setAutoLoginEnabled(autoLogin);
      }
      const supabase = getSupabase();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: usernameToEmail(id),
        password,
      });
      if (authError) throw authError;
      await refreshProfile();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card-pad space-y-4">
      <div>
        <label className="label" htmlFor="login-username">아이디</label>
        <input
          id="login-username"
          className="input"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="rider_kim"
          autoComplete="username"
          autoCapitalize="none"
          required
        />
      </div>
      <div>
        <label className="label" htmlFor="login-password">비밀번호</label>
        <div className="relative">
          <input
            id="login-password"
            className="input pr-16"
            type={showPassword ? 'text' : 'password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••"
            autoComplete="current-password"
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-steel hover:text-white"
          >
            {showPassword ? '숨기기' : '보기'}
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 pt-0.5">
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-steel select-none">
          <input
            type="checkbox"
            checked={rememberId}
            onChange={(event) => setRememberId(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-charcoal-950 accent-ember-500"
          />
          <span>아이디 기억하기</span>
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-[12px] text-steel select-none">
          <input
            type="checkbox"
            checked={autoLogin}
            onChange={(event) => setAutoLogin(event.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-charcoal-950 accent-ember-500"
          />
          <span>자동 로그인</span>
        </label>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? '로그인 중…' : '라이딩 시작하기'}
      </button>

      <p className="text-center text-[11px] leading-relaxed text-steel">
        아이디·비밀번호를 잊으셨다면 운영진에게 문의해 주세요.
      </p>
    </form>
  );
}

// ── 회원가입 ─────────────────────────────────────────────────
function SignupForm({ onDone }: { onDone: () => void }) {
  const { refreshProfile } = useAuth();
  const [username, setUsername] = useState('');
  const [nickname, setNickname] = useState('');
  const [bikeMake, setBikeMake] = useState('');
  const [bikeModelName, setBikeModelName] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    const id = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(id)) {
      setError('아이디는 영문 소문자·숫자·밑줄 3~20자로 만들어 주세요.');
      return;
    }
    if (nickname.trim().length < 2 || nickname.trim().length > 20) {
      setError('닉네임은 2~20자로 입력해 주세요.');
      return;
    }
    const bikeModel = joinBikeModel(bikeMake, bikeModelName);
    if (!bikeModel) {
      setError('오토바이 제조사나 기종을 입력해 주세요. (예: 스즈키 / 하야부사)');
      return;
    }
    if (password.length < 6) {
      setError('비밀번호는 6자 이상이어야 합니다.');
      return;
    }
    if (password !== password2) {
      setError('비밀번호가 서로 다릅니다.');
      return;
    }

    setBusy(true);
    try {
      const supabase = getSupabase();

      const { data: available, error: rpcError } = await supabase.rpc('is_username_available', {
        p_username: id,
      });
      if (rpcError) throw rpcError;
      if (available === false) {
        setError('이미 사용 중인 아이디입니다. 다른 아이디를 입력해 주세요.');
        return;
      }

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: usernameToEmail(id),
        password,
        options: {
          data: { username: id, nickname: nickname.trim(), bike_model: bikeModel },
        },
      });
      if (signUpError) throw signUpError;

      // 이메일 확인이 켜져 있으면 session 이 없고 identities 가 비어 있을 수 있습니다.
      if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setError('이미 가입된 아이디입니다. 로그인해 주세요.');
        onDone();
        return;
      }

      if (!data.session) {
        const { error: loginError } = await supabase.auth.signInWithPassword({
          email: usernameToEmail(id),
          password,
        });
        if (loginError) {
          setError(
            '가입은 접수되었습니다. 다만 Supabase에서 이메일 확인이 켜져 있어 자동 로그인이 되지 않았습니다. 운영진에게 알려 주세요.'
          );
          return;
        }
      }

      await refreshProfile();
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card-pad space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="signup-username">아이디</label>
          <input
            id="signup-username"
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value.toLowerCase())}
            placeholder="rider_kim"
            autoCapitalize="none"
            autoComplete="username"
            required
          />
          <p className="mt-1 text-[10.5px] text-steel">영문 소문자·숫자·밑줄 3~20자</p>
        </div>
        <div>
          <label className="label" htmlFor="signup-nickname">닉네임</label>
          <input
            id="signup-nickname"
            className="input"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            placeholder="바람의아들"
            maxLength={20}
            required
          />
          <p className="mt-1 text-[10.5px] text-steel">랭킹·도감에 표시됩니다</p>
        </div>
      </div>

      <div>
        <p className="mb-1 text-[12px] font-semibold tracking-wide text-steel">오토바이</p>
        <BikeModelFields
          idPrefix="signup-bike"
          make={bikeMake}
          model={bikeModelName}
          onChangeMake={setBikeMake}
          onChangeModel={setBikeModelName}
          hint="제조사는 칩을 눌러 고르거나 직접 입력하세요. 저장하면 “제조사 / 기종” 형태로 랭킹·도감에 표시됩니다."
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="signup-password">비밀번호</label>
          <div className="relative">
            <input
              id="signup-password"
              className="input pr-16"
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="6자 이상"
              autoComplete="new-password"
              required
            />
            <button
              type="button"
              onClick={() => setShowPw((prev) => !prev)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-bold text-steel hover:text-white"
            >
              {showPw ? '숨기기' : '보기'}
            </button>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="signup-password2">비밀번호 확인</label>
          <input
            id="signup-password2"
            className="input"
            type={showPw ? 'text' : 'password'}
            value={password2}
            onChange={(event) => setPassword2(event.target.value)}
            placeholder="다시 입력"
            autoComplete="new-password"
            required
          />
          {password2.length > 0 ? (
            <p className={`mt-1 text-[11px] font-semibold ${password === password2 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {password === password2 ? '✓ 비밀번호가 일치합니다.' : '✕ 비밀번호가 서로 다릅니다.'}
            </p>
          ) : null}
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-2.5 text-[11px] leading-relaxed text-steel">
        가입 신청 후 <span className="font-bold text-white/80">운영진 승인</span>이 완료되면 퀘스트 참여가 열립니다.
        승인 전에도 로그인은 가능하며, 승인 상태를 확인할 수 있습니다.
      </div>

      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {busy ? '가입 신청 중…' : '가입 신청하기'}
      </button>
    </form>
  );
}

// ── 승인 대기 / 거절 ─────────────────────────────────────────
function PendingScreen({
  status,
  reason,
  onRefresh,
  onSignOut,
}: {
  status: string;
  reason: string | null;
  onRefresh: () => Promise<void>;
  onSignOut: () => Promise<void>;
}) {
  const rejected = status === 'rejected';
  const suspended = status === 'suspended';
  const [refreshing, setRefreshing] = useState(false);

  return (
    <div className="animate-fade-up">
      <div className="card-pad text-center">
        <div
          className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl text-3xl ${
            rejected || suspended ? 'bg-rose-500/10' : 'bg-ember-500/10'
          }`}
        >
          {rejected ? '🚫' : suspended ? '⏸️' : '⏳'}
        </div>
        <h1 className="mt-4 text-lg font-extrabold text-white">
          {rejected ? '가입이 거절되었습니다' : suspended ? '이용이 정지되었습니다' : '가입 승인 대기 중입니다'}
        </h1>
        <p className="mt-2 text-[13px] leading-relaxed text-steel">
          {rejected || suspended
            ? '자세한 내용은 동호회 운영진에게 문의해 주세요.'
            : '운영진이 가입 신청을 확인하고 있습니다. 승인되면 자동으로 모든 퀘스트에 참여할 수 있습니다.'}
        </p>

        {reason ? (
          <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-3 text-left text-[12.5px] text-rose-200">
            <span className="font-bold">사유 · </span>
            {reason}
          </div>
        ) : null}

        <div className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-[11px] text-steel">
          <CheckIcon className="h-3.5 w-3.5" />
          현재 상태 · {STATUS_LABEL[status as keyof typeof STATUS_LABEL] ?? status}
        </div>

        <div className="mt-6 space-y-2">
          <button
            type="button"
            className="btn-primary w-full"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await onRefresh();
              setRefreshing(false);
            }}
          >
            <RefreshIcon className="h-4 w-4" /> {refreshing ? '확인 중…' : '승인 상태 다시 확인'}
          </button>
          <button type="button" className="btn-ghost w-full" onClick={() => void onSignOut()}>
            <LogOutIcon className="h-4 w-4" /> 다른 계정으로 로그인
          </button>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-[11px] leading-relaxed text-steel">
        💡 승인은 보통 하루 안에 처리됩니다. 급하면 동호회 단체 채팅방에서 운영진을 불러 주세요.
      </div>
    </div>
  );
}
