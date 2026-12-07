-- ============================================================
-- migration_v5b_push_retry_cron.sql
-- Team Yuja · 밀린 푸시 재발송 안전망 (pg_cron)
-- 2026-12-07
-- ------------------------------------------------------------
-- 트리거가 부른 /api/push/send 가 순간 장애(Vercel 콜드스타트 등)로
-- 실패하면 push_outbox 에 'pending' 이 남습니다.
-- 10분마다 한 번, 1분 넘게 pending 으로 남은 알림이 있을 때만
-- 같은 엔드포인트를 다시 호출해 밀린 알림을 내보냅니다.
-- (대기 알림이 없으면 HTTP 호출 자체를 하지 않습니다.)
-- ============================================================

create extension if not exists pg_cron;

select cron.unschedule('push-outbox-retry')
 where exists (select 1 from cron.job where jobname = 'push-outbox-retry');

select cron.schedule(
  'push-outbox-retry',
  '*/10 * * * *',
  $job$
    select net.http_post(
             url                  := 'https://teamyuja.vercel.app/api/push/send',
             body                 := jsonb_build_object('source', 'pg_cron_retry'),
             timeout_milliseconds := 5000
           )
     where exists (
       select 1 from public.push_outbox
        where status = 'pending'
          and created_at < now() - interval '1 minute'
     );

    delete from net._http_response where created < now() - interval '3 days';
  $job$
);

-- 확인: select jobid, jobname, schedule, active from cron.job;
--       select * from cron.job_run_details order by start_time desc limit 5;
