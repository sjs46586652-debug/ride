import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** .env.local 에 Supabase 키가 채워져 있는지 여부 */
export const isSupabaseConfigured =
  supabaseUrl.startsWith('http') && supabaseAnonKey.length > 20;

export const AUTO_LOGIN_KEY = 'rq_auto_login';
export const SAVED_ID_KEY = 'rq_saved_username';
export const REMEMBER_ID_KEY = 'rq_remember_id';

/** Supabase 세션 저장 키 */
export const AUTH_STORAGE_KEY = 'ride-quest-auth';
/**
 * 마지막으로 정상 저장된 세션의 사본 (v1.3.11)
 * - 토큰 갱신 경합·네트워크 순단으로 세션 칸이 비어 버려도 다음 읽기에서 되살립니다.
 * - 비밀번호는 저장하지 않습니다. Supabase 세션 토큰(JSON)만 담깁니다.
 */
export const AUTH_BACKUP_KEY = 'ride-quest-auth-backup';
const AUTH_RESTORE_COUNT_KEY = 'rq_auth_restore_count';
const MAX_BACKUP_RESTORES = 3;

/** 사용자가 직접 로그아웃했는지 — 이때만 세션·사본을 지웁니다. */
let explicitSignOut = false;

export function markAuthSignedOut(): void {
  explicitSignOut = true;
}

function autoLoginEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(AUTO_LOGIN_KEY) !== 'false';
}

/** 저장된 세션 사본·복원 횟수를 지웁니다. */
export function clearSessionBackup(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(AUTH_BACKUP_KEY);
  window.localStorage.removeItem(AUTH_RESTORE_COUNT_KEY);
}

/**
 * 자동 로그인 설정을 저장합니다.
 * 끄면 저장해 둔 세션 사본도 함께 지워 다음 방문에서 되살아나지 않게 합니다.
 */
export function setAutoLoginEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(AUTO_LOGIN_KEY, enabled ? 'true' : 'false');
  if (!enabled) clearSessionBackup();
}

function createAdaptiveAuthStorage() {
  return {
    getItem(key: string): string | null {
      if (typeof window === 'undefined') return null;
      const useLocal = autoLoginEnabled();

      if (key === AUTH_STORAGE_KEY) {
        if (!useLocal) return window.sessionStorage.getItem(key);
        const stored = window.localStorage.getItem(key);
        if (stored) return stored;

        // v1.3.11 — 세션 칸이 비었다 → 마지막 정상 세션 사본으로 복원을 시도합니다.
        if (explicitSignOut) return null;
        const backup = window.localStorage.getItem(AUTH_BACKUP_KEY);
        if (!backup) return null;
        const count = Number(window.localStorage.getItem(AUTH_RESTORE_COUNT_KEY)) || 0;
        if (count >= MAX_BACKUP_RESTORES) {
          // 계속 실패하는 세션(만료·폐기된 갱신 토큰)은 더 되살리지 않습니다.
          clearSessionBackup();
          return null;
        }
        window.localStorage.setItem(key, backup);
        window.localStorage.setItem(AUTH_RESTORE_COUNT_KEY, String(count + 1));
        return backup;
      }

      return useLocal
        ? window.localStorage.getItem(key) ?? window.sessionStorage.getItem(key)
        : window.sessionStorage.getItem(key);
    },
    setItem(key: string, value: string): void {
      if (typeof window === 'undefined') return;
      const useLocal = autoLoginEnabled();
      if (useLocal) {
        window.localStorage.setItem(key, value);
        window.sessionStorage.removeItem(key);
      } else {
        window.sessionStorage.setItem(key, value);
        window.localStorage.removeItem(key);
      }
      if (key === AUTH_STORAGE_KEY && useLocal) {
        // 정상 저장 = 살아 있는 세션. 사본을 갱신하고 복원 횟수를 초기화합니다.
        window.localStorage.setItem(AUTH_BACKUP_KEY, value);
        window.localStorage.setItem(AUTH_RESTORE_COUNT_KEY, '0');
      }
    },
    removeItem(key: string): void {
      if (typeof window === 'undefined') return;
      if (key === AUTH_STORAGE_KEY && !explicitSignOut && autoLoginEnabled()) {
        // 일시적 오류로 세션만 지운 경우 — 사본은 남기고 현재 칸만 비웁니다.
        window.localStorage.removeItem(key);
        window.sessionStorage.removeItem(key);
        return;
      }
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
      if (key === AUTH_STORAGE_KEY) {
        // 명시적 로그아웃(또는 자동 로그인 OFF) — 사본까지 정리합니다.
        clearSessionBackup();
        explicitSignOut = false;
      }
    },
  };
}

let client: SupabaseClient | null = null;

/**
 * 브라우저용 Supabase 싱글턴 클라이언트.
 * 빌드 시점(SSR)에 환경 변수가 없어도 죽지 않도록 지연 생성합니다.
 */
export function getSupabase(): SupabaseClient {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase 환경 변수가 설정되지 않았습니다. .env.example 을 참고해 NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 를 채워 주세요.'
    );
  }
  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: AUTH_STORAGE_KEY,
        storage: createAdaptiveAuthStorage(),
        flowType: 'pkce',
      },
      global: {
        headers: { 'x-application-name': 'ride-quest' },
      },
    });
  }
  return client;
}

/** 아이디(username) 기반 로그인용 가상 이메일 */
export const AUTH_EMAIL_DOMAIN = 'ridequest.local';
export function usernameToEmail(username: string): string {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}

export const PROOF_BUCKET = 'quest-proofs';
export const AVATAR_BUCKET = 'avatars';
export const FEED_BUCKET = 'feed-images';

/** 비공개 버킷(quest-proofs)의 서명 URL 발급 (1시간) */
export async function createProofUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  const supabase = getSupabase();
  const { data, error } = await supabase.storage
    .from(PROOF_BUCKET)
    .createSignedUrl(path, 60 * 60);
  if (error) return null;
  return data.signedUrl;
}

/** 공개 버킷(avatars) URL */
export function avatarPublicUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  const supabase = getSupabase();
  return supabase.storage.from(AVATAR_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Storage 에 업로드하고 파일 경로를 돌려줍니다. */
export async function uploadProof(userId: string, questId: string, file: File): Promise<string> {
  const supabase = getSupabase();
  const ext = file.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  const path = `${userId}/${questId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from(PROOF_BUCKET).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error(`사진 업로드 실패: ${error.message}`);
  return path;
}

/** 활동 피드 사진 업로드 (공개 버킷) — public URL 반환 */
export async function uploadFeedImage(userId: string, file: File): Promise<string> {
  const supabase = getSupabase();
  const ext = file.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(FEED_BUCKET).upload(path, file, {
    cacheControl: '3600',
    contentType: file.type || 'image/jpeg',
    upsert: false,
  });
  if (error) throw new Error(`사진 업로드 실패: ${error.message}`);
  return supabase.storage.from(FEED_BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Supabase 오류 메시지를 사용자에게 보여줄 문장으로 변환 */
export function readableError(error: unknown): string {
  if (!error) return '알 수 없는 오류가 발생했습니다.';
  const raw =
    typeof error === 'string'
      ? error
      : typeof (error as { message?: unknown }).message === 'string'
        ? (error as { message: string }).message
        : JSON.stringify(error);

  if (raw.includes('Invalid login credentials')) return '아이디 또는 비밀번호가 올바르지 않습니다.';
  if (raw.includes('Email not confirmed')) return '이메일 확인이 켜져 있습니다. Supabase 설정에서 이메일 확인을 꺼 주세요.';
  if (raw.includes('User already registered')) return '이미 사용 중인 아이디입니다.';
  if (raw.includes('rate limit') || raw.includes('Too many requests')) return '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.';
  if (raw.includes('Failed to fetch')) return '네트워크 연결을 확인해 주세요.';
  return raw;
}
