import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasKakaoKey, MAX_BATCH, requestMotoBatch, type RouteOrigin } from '@/lib/kakaoRoute';
import { roundCoord } from '@/lib/geo';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/route/moto/batch  (v1.4.0)
 *
 *   body { origin: {lat,lng}, questIds: string[] }   ← 좌표는 body 로만 받습니다 (URL·로그 노출 방지)
 *   res  { ok: true, routes: [{questId, distanceM, durationS}] }
 *        { ok: false, fallback: 'straight', reason: 'no-key' | 'provider' | 'unauthorized' | 'bad-request' }
 *
 * · 승인된 로그인 회원만 호출할 수 있습니다 (Supabase access token 검증).
 * · KAKAO_REST_API_KEY 가 없으면 아무 것도 호출하지 않고 직선 폴백을 돌려줍니다.
 * · 결과를 저장·캐시하지 않습니다 (카카오 정책). 응답에도 no-store 를 붙입니다.
 */

const NO_STORE = { 'cache-control': 'no-store' } as const;

function fallback(reason: string, status = 200) {
  return NextResponse.json({ ok: false, fallback: 'straight', reason }, { status, headers: NO_STORE });
}

function parseOrigin(raw: unknown): RouteOrigin | null {
  if (!raw || typeof raw !== 'object') return null;
  const { lat, lng } = raw as { lat?: unknown; lng?: unknown };
  const la = typeof lat === 'number' ? lat : Number(lat);
  const ln = typeof lng === 'number' ? lng : Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
  if (Math.abs(la) > 90 || Math.abs(ln) > 180) return null;
  return { lat: roundCoord(la), lng: roundCoord(ln) };
}

/** access token 을 검증하고 승인 회원이면 그 토큰으로 동작하는 클라이언트를 돌려줍니다 */
async function approvedClient(request: Request): Promise<SupabaseClient | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
  if (!url.startsWith('http') || anon.length < 20) return null;

  const header = request.headers.get('authorization') ?? '';
  const token = header.replace(/^Bearer\s+/i, '').trim();
  if (!token) return null;

  const client = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;

  const { data: profile } = await client
    .from('profiles')
    .select('status')
    .eq('id', data.user.id)
    .maybeSingle();
  if (!profile || (profile as { status?: string }).status !== 'approved') return null;

  return client;
}

export async function POST(request: Request) {
  const client = await approvedClient(request);
  if (!client) return fallback('unauthorized', 401);

  let payload: unknown = null;
  try {
    payload = await request.json();
  } catch {
    return fallback('bad-request', 400);
  }

  const body = (payload ?? {}) as { origin?: unknown; questIds?: unknown };
  const origin = parseOrigin(body.origin);
  const rawIds = Array.isArray(body.questIds) ? body.questIds : [];
  const questIds = [...new Set(rawIds.filter((id): id is string => typeof id === 'string' && id.length > 0))];
  if (!origin || questIds.length === 0) return fallback('bad-request', 400);

  if (!hasKakaoKey()) return fallback('no-key');

  // 서버에서 좌표를 DB 에서 읽습니다 (클라이언트가 임의 좌표를 넣지 못하게)
  const { data, error } = await client.from('quests').select('id, lat, lng').in('id', questIds);
  if (error) return fallback('provider');
  const coords = new Map<string, { lat: number; lng: number }>();
  for (const row of (data ?? []) as Array<{ id: string; lat: number | null; lng: number | null }>) {
    if (typeof row.lat === 'number' && typeof row.lng === 'number') {
      coords.set(row.id, { lat: row.lat, lng: row.lng });
    }
  }

  const targets = questIds
    .filter((id) => coords.has(id))
    .map((id) => ({ questId: id, ...coords.get(id)! }));
  if (targets.length === 0) return fallback('bad-request', 400);

  // 30곳이 넘으면 30개씩 나눠 호출합니다 (보통은 클라이언트가 30곳까지만 보냅니다)
  const routes: Array<{ questId: string; distanceM: number; durationS: number }> = [];
  let providerFailed = false;
  for (let i = 0; i < targets.length && i < MAX_BATCH * 2; i += MAX_BATCH) {
    const chunk = targets.slice(i, i + MAX_BATCH);
    const result = await requestMotoBatch(origin, chunk);
    if (!result) {
      providerFailed = true;
      break;
    }
    for (const [questId, value] of result) {
      routes.push({ questId, distanceM: value.distanceM, durationS: value.durationS });
    }
  }

  if (routes.length === 0) return fallback(providerFailed ? 'provider' : 'no-route');

  return NextResponse.json({ ok: true, routes }, { headers: NO_STORE });
}
