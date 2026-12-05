import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export async function POST(request: Request) {
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '';
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';

    if (!serviceRoleKey) {
      return NextResponse.json(
        { error: 'Vercel 환경변수에 SUPABASE_SERVICE_ROLE_KEY 를 먼저 추가해 주세요.' },
        { status: 500 }
      );
    }

    const authHeader = request.headers.get('authorization') ?? '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const {
      data: { user: caller },
      error: callerError,
    } = await userClient.auth.getUser(token);
    if (callerError || !caller) {
      return NextResponse.json({ error: '인증 정보를 확인할 수 없습니다.' }, { status: 401 });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, status')
      .eq('id', caller.id)
      .maybeSingle();

    if (
      !callerProfile ||
      callerProfile.status !== 'approved' ||
      (callerProfile.role !== 'admin' && callerProfile.role !== 'super_admin')
    ) {
      return NextResponse.json({ error: '관리자만 비밀번호를 초기화할 수 있습니다.' }, { status: 403 });
    }

    const body = (await request.json()) as { userId?: string; newPassword?: string };
    const userId = (body.userId ?? '').trim();
    const newPassword = body.newPassword ?? '';

    if (!userId || newPassword.length < 6) {
      return NextResponse.json({ error: '새 비밀번호는 6자 이상이어야 합니다.' }, { status: 400 });
    }

    const { error: updateError } = await adminClient.auth.admin.updateUserById(userId, {
      password: newPassword,
    });
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : '비밀번호 변경 중 오류가 발생했습니다.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
