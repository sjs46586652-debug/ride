import { NextResponse } from 'next/server';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { hasKakaoKey, requestMotoOne, type RouteOrigin } from '@/lib/kakaoRoute';
import { roundCoord } from '@/lib/geo';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * POST /api/route/moto/one  (v1.4.0)
 *
 *   body { origin: {lat,lng}, questId: string }
 *   res  { ok: true, distanceM, durationS }
 *        { ok: false, fallback: 'straight', reason }
 *
 * 상세 화면 진입 1회, 즐겨찾기 근접 알림 1회에만 씁니다 (카카오 쿼터 절약).
 * KAKAO_REST_API_KEY 가 없으면 호출 없이 직선 폴백을 돌려줍니다.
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

  const body = (payload ?? {}) as { origin?: unknown; questId?: unknown };
  const origin = parseOrigin(body.origin);
  const questId = typeof body.questId === 'string' ? body.questId : '';
  if (!origin || !questId) return fallback('bad-request', 400);

  if (!hasKakaoKey()) return fallback('no-key');

  const { data, error } = await client.from('quests').select('lat, lng').eq('id', questId).maybeSingle();
  if (error) return fallback('provider');
  const row = data as { lat?: number | null; lng?: number | null } | null;
  if (!row || typeof row.lat !== 'number' || typeof row.lng !== 'number') {
    return fallback('bad-request', 400);
  }

  const route = await requestMotoOne(origin, { lat: row.lat, lng: row.lng });
  if (!route) return fallback('provider');

  return NextResponse.json(
    { ok: true, distanceM: route.distanceM, durationS: route.durationS },
    { headers: NO_STORE }
  );
}
