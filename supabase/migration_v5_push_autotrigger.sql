-- ============================================================
-- migration_v5_push_autotrigger.sql
-- Team Yuja · push_outbox 자동 발송 트리거 (pg_net)
-- 2026-12-07
-- ------------------------------------------------------------
-- 알림이 push_outbox 에 쌓이는 순간 Vercel 푸시 발송 API
--   POST https://teamyuja.vercel.app/api/push/send
-- 를 DB 안에서 비동기로 호출합니다.
-- 알림 INSERT(회원가입·검수·댓글 등)는 절대 실패하지 않도록
-- 예외를 모두 삼킵니다. (EXCEPTION WHEN OTHERS THEN ...)
-- ============================================================

create extension if not exists pg_net;

-- 1) 트리거 함수 -------------------------------------------------
create or replace function public.push_outbox_autosend()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'net'
as $fn$
declare
  v_url    text := coalesce(nullif(current_setting('app.push_endpoint', true), ''),
                            'https://teamyuja.vercel.app/api/push/send');
  v_secret text := nullif(current_setting('app.push_dispatch_secret', true), '');
  v_req    bigint;
begin
  -- pg_net 은 큐에 넣기만 하고 곧바로 돌아옵니다(비동기).
  -- 커밋된 뒤 워커가 실제 HTTP POST 를 보냅니다.
  select net.http_post(
           url                  := v_url,
           body                 := jsonb_build_object(
                                     'trigger', 'push_outbox_after_insert',
                                     'outbox_id', new.id,
                                     'notification_id', new.notification_id),
           headers              := case
                                     when v_secret is null
                                       then jsonb_build_object('Content-Type', 'application/json')
                                     else jsonb_build_object('Content-Type', 'application/json',
                                                             'x-push-secret', v_secret)
                                   end,
           timeout_milliseconds := 5000
         )
    into v_req;
  return new;
exception
  when others then
    -- 푸시 호출이 실패해도 회원가입·검수·댓글 트랜잭션은 그대로 진행합니다.
    return new;
end;
$fn$;

comment on function public.push_outbox_autosend() is
  'push_outbox INSERT 시 net.http_post 로 /api/push/send 를 자동 호출 (예외 무시)';

-- 2) 트리거 ------------------------------------------------------
drop trigger if exists trg_push_outbox_autosend on public.push_outbox;
create trigger trg_push_outbox_autosend
after insert on public.push_outbox
for each row
execute function public.push_outbox_autosend();

-- 참고.
-- · Vercel 에 PUSH_DISPATCH_SECRET 을 걸었다면 아래처럼 DB 설정을 넣어 주세요.
--     alter database postgres set app.push_dispatch_secret = '<secret>';
--   (설정을 바꾸지 않으면 x-push-secret 헤더 없이 호출합니다.)
-- · 응답 확인: select * from net._http_response order by id desc limit 10;
-- · 발송 결과: select status, count(*) from public.push_outbox group by status;
