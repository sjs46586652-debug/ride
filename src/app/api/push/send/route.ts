import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Expo 푸시 발송 라우트 (v1.3.0 · 11번)
 *
 *   POST /api/push/send      → 대기 중인 알림 큐를 Expo Push API 로 내보냅니다.
 *   GET  /api/push/send      → 상태 확인(큐에 남은 개수만 알려 줍니다)
 *
 * 필요한 Vercel 환경변수
 *   - NEXT_PUBLIC_SUPABASE_URL      (이미 있음)
 *   - SUPABASE_SERVICE_ROLE_KEY     (Supabase → Project Settings → API → service_role)
 *   - PUSH_DISPATCH_SECRET          (선택 · 있으면 ?key= 또는 x-push-secret 헤더 필요)
 *
 * 서비스 롤 키가 없으면 아무 것도 보내지 않고 { skipped } 만 돌려줍니다.
 * 알림 큐(push_outbox)는 알림이 생길 때 DB 트리거가 자동으로 쌓기 때문에
 * 앱이 잠깐 꺼져 있어도 다음 호출 때 밀린 알림이 나갑니다.
 */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

interface ClaimedRow {
  outbox_id: string;
  notification_id: string;
  user_id: string;
  title: string;
  body: string | null;
  link: string | null;
  tokens: string[] | null;
}

function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url.startsWith('http') || key.length < 20) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-application-name': 'ride-quest-push' } },
  });
}

function authorized(request: Request): boolean {
  const secret = process.env.PUSH_DISPATCH_SECRET ?? '';
  if (!secret) return true;
  const header = request.headers.get('x-push-secret') ?? '';
  const query = new URL(request.url).searchParams.get('key') ?? '';
  return header === secret || query === secret;
}

function absoluteLink(link: string | null): string | null {
  if (!link) return null;
  if (/^https?:\/\//i.test(link)) return link;
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ride-ride18.vercel.app';
  return `${base.replace(/\/$/, '')}${link.startsWith('/') ? '' : '/'}${link}`;
}

async function fetchExpoTokens(): Promise<boolean> {
  try {
    const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ ids: [] }),
      cache: 'no-store',
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function sendToExpo(messages: Array<Record<string, unknown>>): Promise<{ ok: boolean; error?: string }> {
  if (messages.length === 0) return { ok: true };
  try {
    const response = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'accept-encoding': 'gzip, deflate',
        'content-type': 'application/json',
      },
      body: JSON.stringify(messages),
      cache: 'no-store',
    });
    if (!response.ok) {
      const text = await response.text();
      return { ok: false, error: `Expo Push ${response.status}: ${text.slice(0, 200)}` };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Expo Push 요청 실패' };
  }
}

export async function GET() {
  const supabase = adminClient();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      skipped: 'no-service-role-key',
      message: 'SUPABASE_SERVICE_ROLE_KEY 가 없어 푸시를 보내지 않습니다. 큐에는 그대로 쌓입니다.',
    });
  }
  // 대기 중인 큐 개수만 확인 (발송은 하지 않음)
  const { count, error } = await supabase
    .from('push_outbox')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending');

  return NextResponse.json({ ok: !error, pending: count ?? 0, error: error?.message ?? null });
}

export async function POST(request: Request) {
  if (!authorized(request)) {
    return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  }

  const supabase = adminClient();
  if (!supabase) {
    return NextResponse.json({
      ok: true,
      skipped: 'no-service-role-key',
      message: 'SUPABASE_SERVICE_ROLE_KEY 가 없어 푸시를 보내지 않습니다. 큐에는 그대로 쌓입니다.',
    });
  }

  // Expo 푸시 서버가 잠깐 닿지 않는 경우에는 큐를 건드리지 않고 빠져나갑니다.
  const reachable = await fetchExpoTokens();
  if (!reachable) {
    return NextResponse.json({ ok: false, skipped: 'expo-unreachable' }, { status: 200 });
  }

  const { data, error } = await supabase.rpc('claim_push_outbox', { p_limit: 40 });
  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  const rows = (data ?? []) as ClaimedRow[];
  if (rows.length === 0) return NextResponse.json({ ok: true, sent: 0, claimed: 0 });

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    const tokens = (row.tokens ?? []).filter((token) => typeof token === 'string' && token.length > 8);
    if (tokens.length === 0) {
      await supabase.rpc('finish_push_outbox', {
        p_id: row.outbox_id,
        p_status: 'skipped',
        p_error: 'no push token',
      });
      skipped += 1;
      continue;
    }

    const messages = tokens.map((token) => ({
      to: token,
      title: row.title,
      body: row.body ?? '',
      sound: 'default',
      priority: 'high',
      channelId: 'default',
      ...(absoluteLink(row.link) ? { data: { url: absoluteLink(row.link) } } : {}),
    }));

    const result = await sendToExpo(messages);
    if (result.ok) {
      await supabase.rpc('finish_push_outbox', { p_id: row.outbox_id, p_status: 'sent', p_error: null });
      sent += 1;
    } else {
      await supabase.rpc('finish_push_outbox', {
        p_id: row.outbox_id,
        p_status: 'failed',
        p_error: result.error ?? 'unknown',
      });
      failed += 1;
    }
  }

  return NextResponse.json({ ok: true, claimed: rows.length, sent, skipped, failed });
}
