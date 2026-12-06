-- ============================================================================
--  Team Yuja · RIDE QUEST · v1.3.0 마이그레이션 (2026-12-06)
--  대상: schema.sql + migration_v2.sql + migration_v3.sql (+ ride-quest-fix-patch.sql) 실행한 DB
--  실행: Supabase Dashboard → SQL Editor → New query → 전체 붙여넣기 → Run
--  여러 번 실행해도 안전합니다. 기존 회원/퀘스트/제출/포인트 데이터는 지우지 않습니다.
--
--  v1.3.0 에서 추가되는 것
--   11번 폰 상단 푸시 알림   → push_tokens, push_outbox, upsert_push_token, claim_push_outbox, finish_push_outbox
--   12번 라이더 한줄 팁      → quest_tips, get_quest_tips, add_quest_tip, delete_quest_tip
--   14번 연속 인증 스트릭    → rider_streak, get_my_streak, get_member_profile(streak), get_ranking_v2(streak_weeks)
--   15번 인증 카드           → (앱 화면 · DB 변경 없음)
--   19번 이용 가이드         → (앱 화면 · DB 변경 없음)
--   20번 1:1 버그 제보·건의함 → feedback_reports, submit_feedback, reply_feedback
--
--  ※ notification_type ENUM 은 v1.3.0 에서 늘리지 않습니다.
--     (같은 스크립트에서 새 ENUM 값을 쓰면 PostgreSQL 이 거부할 수 있어 'system' 을 사용)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. 푸시 토큰 (11번)
--    회원 1명 : 기기 여러 대 가능. 같은 기기(토큰)를 다른 계정이 쓰면 마지막 로그인 계정으로 이동.
-- ---------------------------------------------------------------------------
create table if not exists public.push_tokens (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  token      text not null,
  platform   text not null default 'android' check (platform in ('android', 'ios', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists push_tokens_token_key on public.push_tokens (token);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

drop policy if exists push_tokens_select_own on public.push_tokens;
create policy push_tokens_select_own on public.push_tokens for select to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists push_tokens_delete_own on public.push_tokens;
create policy push_tokens_delete_own on public.push_tokens for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 등록·갱신은 아래 RPC 로만 (토큰을 다른 회원에게 붙이지 못하도록)
create or replace function public.upsert_push_token(p_token text, p_platform text default 'android')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_platform text := lower(coalesce(nullif(btrim(p_platform), ''), 'android'));
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if not public.is_approved() then
    raise exception '승인된 회원만 알림을 받을 수 있습니다.' using errcode = '42501';
  end if;
  if p_token is null or char_length(btrim(p_token)) < 10 then
    raise exception '푸시 토큰이 올바르지 않습니다.';
  end if;
  if v_platform not in ('android', 'ios', 'web') then
    v_platform := 'android';
  end if;

  insert into public.push_tokens (user_id, token, platform)
  values (v_uid, btrim(p_token), v_platform)
  on conflict (token) do update
     set user_id    = excluded.user_id,
         platform   = excluded.platform,
         updated_at = now();

  return jsonb_build_object('success', true, 'platform', v_platform);
end $$;

create or replace function public.delete_push_token(p_token text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  delete from public.push_tokens
   where token = btrim(coalesce(p_token, ''))
     and (user_id = v_uid or public.is_admin());
  return jsonb_build_object('success', true);
end $$;

-- ---------------------------------------------------------------------------
-- 2. 푸시 발송 큐 (11번)
--    알림(notifications)이 생기면 자동으로 큐에 쌓이고, 웹 서버 라우트
--    (/api/push/send)가 Expo Push API 로 내보냅니다.
--    SUPABASE_SERVICE_ROLE_KEY 가 없으면 아무 것도 보내지 않고 큐만 남습니다(안전).
-- ---------------------------------------------------------------------------
create table if not exists public.push_outbox (
  id              uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'skipped', 'failed')),
  attempts        integer not null default 0,
  last_error      text,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz,
  unique (notification_id)
);
create index if not exists push_outbox_status_idx on public.push_outbox (status, created_at);

-- 큐는 서버(서비스 롤)만 읽고 씁니다. 회원에게 노출하지 않습니다.
alter table public.push_outbox enable row level security;

create or replace function public.enqueue_push_notification()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.push_outbox (notification_id, user_id)
  values (new.id, new.user_id)
  on conflict (notification_id) do nothing;
  return new;
end $$;

drop trigger if exists trg_notifications_push on public.notifications;
create trigger trg_notifications_push
  after insert on public.notifications
  for each row execute function public.enqueue_push_notification();

-- 대기 중인 큐를 원자적으로 집어 옵니다 (서비스 롤 전용)
create or replace function public.claim_push_outbox(p_limit integer default 20)
returns table (
  outbox_id       uuid,
  notification_id uuid,
  user_id         uuid,
  title           text,
  body            text,
  link            text,
  tokens          text[]
) language plpgsql security definer set search_path = public as $$
begin
  return query
  with claimed as (
    update public.push_outbox o
       set status = 'sending', attempts = o.attempts + 1
     where o.id in (
       select o2.id
         from public.push_outbox o2
        where o2.status = 'pending'
        order by o2.created_at
        limit greatest(1, least(coalesce(p_limit, 20), 100))
        for update skip locked
     )
     returning o.*
  )
  select c.id,
         c.notification_id,
         c.user_id,
         n.title,
         n.body,
         n.link,
         coalesce(
           (select array_agg(t.token) from public.push_tokens t where t.user_id = c.user_id),
           '{}'::text[]
         )
    from claimed c
    join public.notifications n on n.id = c.notification_id;
end $$;

create or replace function public.finish_push_outbox(p_id uuid, p_status text, p_error text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_status text := lower(coalesce(p_status, 'failed'));
begin
  if v_status not in ('sent', 'skipped', 'failed', 'pending') then
    v_status := 'failed';
  end if;

  update public.push_outbox
     set status     = v_status,
         last_error = left(p_error, 500),
         sent_at    = case when v_status in ('sent', 'skipped') then now() else sent_at end
   where id = p_id;

  return jsonb_build_object('success', true, 'status', v_status);
end $$;

-- 오래된 큐 정리 (30일 지난 발송 완료분)
create or replace function public.cleanup_push_outbox(p_days integer default 30)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer := 0;
begin
  delete from public.push_outbox
   where status in ('sent', 'skipped', 'failed')
     and created_at < now() - make_interval(days => greatest(1, coalesce(p_days, 30)));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- 3. 라이더 한줄 팁 (12번)
-- ---------------------------------------------------------------------------
create table if not exists public.quest_tips (
  id         uuid primary key default gen_random_uuid(),
  quest_id   uuid not null references public.quests (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  tip_type   text not null default 'general' check (tip_type in ('parking', 'holiday', 'route', 'general')),
  content    text not null check (char_length(btrim(content)) between 2 and 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists quest_tips_quest_idx on public.quest_tips (quest_id, created_at desc);
create index if not exists quest_tips_user_idx on public.quest_tips (user_id, created_at desc);

alter table public.quest_tips enable row level security;

drop policy if exists quest_tips_select on public.quest_tips;
create policy quest_tips_select on public.quest_tips for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists quest_tips_delete on public.quest_tips;
create policy quest_tips_delete on public.quest_tips for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 작성은 RPC 로만 (도배 방지: 같은 퀘스트에 회원당 5개까지)
create or replace function public.add_quest_tip(p_quest_id uuid, p_tip_type text, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_type     text := lower(coalesce(nullif(btrim(p_tip_type), ''), 'general'));
  v_content  text := btrim(coalesce(p_content, ''));
  v_mine     integer;
  v_tip_id   uuid;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if not public.is_approved() then
    raise exception '승인된 회원만 팁을 남길 수 있습니다.' using errcode = '42501';
  end if;
  if v_type not in ('parking', 'holiday', 'route', 'general') then
    v_type := 'general';
  end if;
  if char_length(v_content) < 2 then
    raise exception '팁 내용을 2자 이상 적어 주세요.';
  end if;
  if char_length(v_content) > 200 then
    v_content := left(v_content, 200);
  end if;
  if not exists (select 1 from public.quests q where q.id = p_quest_id) then
    raise exception '퀘스트를 찾을 수 없습니다.';
  end if;

  select count(*)::int into v_mine
    from public.quest_tips t
   where t.quest_id = p_quest_id and t.user_id = v_uid;

  if v_mine >= 5 then
    raise exception '이 퀘스트에는 팁을 5개까지 남길 수 있습니다. 기존 팁을 지우고 다시 남겨 주세요.';
  end if;

  insert into public.quest_tips (quest_id, user_id, tip_type, content)
  values (p_quest_id, v_uid, v_type, v_content)
  returning id into v_tip_id;

  return jsonb_build_object('success', true, 'tip_id', v_tip_id);
end $$;

create or replace function public.delete_quest_tip(p_tip_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  delete from public.quest_tips
   where id = p_tip_id
     and (user_id = v_uid or public.is_admin());

  if not found then
    raise exception '삭제할 팁을 찾을 수 없습니다. (본인 또는 관리자만 삭제할 수 있습니다)';
  end if;
  return jsonb_build_object('success', true);
end $$;

create or replace function public.get_quest_tips(p_quest_id uuid, p_limit integer default 50)
returns table (
  id           uuid,
  quest_id     uuid,
  user_id      uuid,
  tip_type     text,
  content      text,
  created_at   timestamptz,
  nickname     text,
  avatar_url   text,
  equipped_title text,
  is_mine      boolean
) language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if not (public.is_approved() or public.is_admin()) then
    raise exception '승인된 회원만 팁을 볼 수 있습니다.' using errcode = '42501';
  end if;

  return query
  select t.id, t.quest_id, t.user_id, t.tip_type, t.content, t.created_at,
         p.nickname, p.avatar_url, p.equipped_title,
         (v_uid is not null and t.user_id = v_uid)
    from public.quest_tips t
    join public.profiles p on p.id = t.user_id
   where t.quest_id = p_quest_id
   order by t.created_at desc
   limit greatest(1, least(coalesce(p_limit, 50), 100));
end $$;

-- ---------------------------------------------------------------------------
-- 4. 연속 인증 스트릭 (14번) — 승인된 제출 기준
--    · 주간: 이번 주(월~일, 한국시간)에 인증이 없으면 지난주부터 셉니다.
--    · 월간: 이번 달에 인증이 없으면 지난달부터 셉니다.
-- ---------------------------------------------------------------------------
create or replace function public.rider_streak(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_week_now    date := date_trunc('week', (now() at time zone 'Asia/Seoul'))::date;
  v_week_cursor date;
  v_week_streak integer := 0;
  v_month_now   date := date_trunc('month', (now() at time zone 'Asia/Seoul'))::date;
  v_month_cursor date;
  v_month_streak integer := 0;
  v_weeks       date[];
  v_months      date[];
  v_last        timestamptz;
  v_this_week   integer;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'week_streak', 0, 'month_streak', 0,
      'this_week_count', 0, 'this_month_count', 0,
      'last_approved_at', null
    );
  end if;

  select array_agg(d order by d desc) into v_weeks
    from (
      select distinct date_trunc('week', (coalesce(s.reviewed_at, s.created_at) at time zone 'Asia/Seoul'))::date as d
        from public.submissions s
       where s.user_id = p_user_id and s.status = 'approved'
    ) w;

  select array_agg(d order by d desc) into v_months
    from (
      select distinct date_trunc('month', (coalesce(s.reviewed_at, s.created_at) at time zone 'Asia/Seoul'))::date as d
        from public.submissions s
       where s.user_id = p_user_id and s.status = 'approved'
    ) m;

  select max(coalesce(s.reviewed_at, s.created_at)) into v_last
    from public.submissions s
   where s.user_id = p_user_id and s.status = 'approved';

  select count(*)::int into v_this_week
    from public.submissions s
   where s.user_id = p_user_id and s.status = 'approved'
     and date_trunc('week', (coalesce(s.reviewed_at, s.created_at) at time zone 'Asia/Seoul'))::date = v_week_now;

  if v_weeks is not null then
    v_week_cursor := v_week_now;
    if not (v_week_cursor = any(v_weeks)) then
      v_week_cursor := (v_week_cursor - interval '1 week')::date;
    end if;
    while v_week_cursor = any(v_weeks) loop
      v_week_streak := v_week_streak + 1;
      v_week_cursor := (v_week_cursor - interval '1 week')::date;
    end loop;
  end if;

  if v_months is not null then
    v_month_cursor := v_month_now;
    if not (v_month_cursor = any(v_months)) then
      v_month_cursor := (v_month_cursor - interval '1 month')::date;
    end if;
    while v_month_cursor = any(v_months) loop
      v_month_streak := v_month_streak + 1;
      v_month_cursor := (v_month_cursor - interval '1 month')::date;
    end loop;
  end if;

  return jsonb_build_object(
    'week_streak', v_week_streak,
    'month_streak', v_month_streak,
    'this_week_count', v_this_week,
    'this_month_count', (
      select count(*)::int from public.submissions s
       where s.user_id = p_user_id and s.status = 'approved'
         and date_trunc('month', (coalesce(s.reviewed_at, s.created_at) at time zone 'Asia/Seoul'))::date = v_month_now
    ),
    'last_approved_at', v_last
  );
end $$;

create or replace function public.get_my_streak()
returns jsonb language sql stable security definer set search_path = public as $$
  select public.rider_streak(auth.uid())
$$;

-- 4.1 회원 프로필 RPC — stats 에 스트릭 추가 (컬럼이 늘어나므로 새로 만듭니다)
create or replace function public.get_member_profile(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_profile      public.profiles;
  v_is_self      boolean;
  v_admin        boolean := public.is_admin();
  v_visible      boolean;
  v_rank         integer;
  v_stamp_count  integer;
  v_quest_count  integer;
  v_achievements jsonb;
  v_missions     jsonb;
  v_streak       jsonb;
begin
  if not (public.is_approved() or v_admin) then
    raise exception '승인된 회원만 프로필을 볼 수 있습니다.' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_user_id;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  v_is_self := (p_user_id = auth.uid());
  v_visible := coalesce(v_profile.is_profile_public, true) or v_is_self or v_admin;

  if not v_visible then
    return jsonb_build_object(
      'is_public', false,
      'is_self', v_is_self,
      'profile', jsonb_build_object(
        'id', v_profile.id,
        'nickname', v_profile.nickname,
        'avatar_url', v_profile.avatar_url,
        'equipped_title', v_profile.equipped_title
      ),
      'completed_missions', '[]'::jsonb
    );
  end if;

  select r.rank_no into v_rank
  from public.get_ranking_v2(null) r
  where r.user_id = p_user_id
  limit 1;

  select count(*)::int into v_stamp_count
  from public.user_stamps where user_id = p_user_id;

  select count(*)::int into v_quest_count
  from public.submissions where user_id = p_user_id and status = 'approved';

  select coalesce(jsonb_agg(jsonb_build_object(
           'code', a.code, 'title', a.title, 'icon', a.icon, 'tier', a.tier,
           'image_url', a.image_url, 'awarded_at', ua.awarded_at) order by ua.awarded_at desc), '[]'::jsonb)
    into v_achievements
  from public.user_achievements ua
  join public.achievements a on a.id = ua.achievement_id
  where ua.user_id = p_user_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'submission_id', s.id,
           'quest_id',     s.quest_id,
           'quest_title',  s.quest_title,
           'points_earned', case when s.log_count > 0 then s.log_amount else coalesce(s.quest_points, 0) end,
           'completed_at', s.completed_at) order by s.completed_at desc), '[]'::jsonb)
    into v_missions
  from (
    select sub.id,
           sub.quest_id,
           q.title as quest_title,
           q.points as quest_points,
           coalesce(sub.reviewed_at, sub.created_at) as completed_at,
           pl.log_count,
           pl.log_amount
      from public.submissions sub
      join public.quests q on q.id = sub.quest_id
      left join lateral (
        select count(*)::int as log_count,
               coalesce(sum(l.amount), 0)::int as log_amount
          from public.point_logs l
         where l.submission_id = sub.id
           and l.type in ('earn', 'adjust')
      ) pl on true
     where sub.user_id = p_user_id
       and sub.status = 'approved'
     order by coalesce(sub.reviewed_at, sub.created_at) desc
     limit 50
  ) s;

  v_streak := public.rider_streak(p_user_id);

  return jsonb_build_object(
    'is_public', true,
    'is_self', v_is_self,
    'profile', jsonb_build_object(
      'id', v_profile.id,
      'nickname', v_profile.nickname,
      'avatar_url', v_profile.avatar_url,
      'bike_model', v_profile.bike_model,
      'role', v_profile.role,
      'created_at', v_profile.created_at,
      'points', v_profile.points,
      'equipped_title', v_profile.equipped_title
    ),
    'stats', jsonb_build_object(
      'rank_no', v_rank,
      'stamp_count', v_stamp_count,
      'quest_count', v_quest_count,
      'achievement_count', jsonb_array_length(v_achievements),
      'week_streak', coalesce((v_streak ->> 'week_streak')::int, 0),
      'month_streak', coalesce((v_streak ->> 'month_streak')::int, 0),
      'this_week_count', coalesce((v_streak ->> 'this_week_count')::int, 0),
      'last_approved_at', v_streak ->> 'last_approved_at'
    ),
    'achievements', v_achievements,
    'completed_missions', coalesce(v_missions, '[]'::jsonb),
    'streak', v_streak
  );
end $$;

-- 4.2 랭킹 v2 — streak_weeks 컬럼 추가 (이름으로 읽으므로 기존 앱과 호환)
drop function if exists public.get_ranking_v2(uuid);

create or replace function public.get_ranking_v2(p_season_id uuid default null)
returns table (
  rank_no        bigint,
  dense_rank_no  bigint,
  user_id        uuid,
  nickname       text,
  avatar_url     text,
  bike_model     text,
  points         bigint,
  monthly_points bigint,
  stamp_count    bigint,
  quest_count    bigint,
  prev_rank      integer,
  rank_delta     integer,
  is_new_entry   boolean,
  profile_public boolean,
  equipped_title text,
  is_rival       boolean,
  gap_to_above   bigint,
  streak_weeks   integer
) language plpgsql security definer set search_path = public as $$
declare
  v_prev_month text := to_char(now() - interval '1 month', 'YYYY-MM');
  v_month_start timestamptz := date_trunc('month', now());
  v_uid uuid := auth.uid();
begin
  if not (public.is_approved() or public.is_admin() or public.is_staff()) then
    raise exception '승인된 회원만 랭킹을 볼 수 있습니다.' using errcode = '42501';
  end if;

  begin
    perform public.ensure_last_month_snapshot();
  exception when others then
    null;
  end;

  return query
  with base as (
    select
      p.id,
      p.nickname,
      p.avatar_url,
      p.bike_model,
      p.created_at,
      p.is_profile_public,
      p.equipped_title,
      case
        when p_season_id is null then p.points::bigint
        else coalesce((
          select sum(pl.amount) from public.point_logs pl
          where pl.user_id = p.id and pl.season_id = p_season_id
        ), 0)::bigint
      end as pts,
      coalesce((
        select sum(pl.amount) from public.point_logs pl
        where pl.user_id = p.id and pl.created_at >= v_month_start
      ), 0)::bigint as mpts,
      (
        select count(*) from public.user_stamps us
        join public.stamps st on st.id = us.stamp_id
        where us.user_id = p.id
          and (p_season_id is null or st.season_id = p_season_id)
      )::bigint as stamp_cnt,
      (
        select count(*) from public.submissions s
        join public.quests q on q.id = s.quest_id
        where s.user_id = p.id and s.status = 'approved'
          and (p_season_id is null or q.season_id = p_season_id)
      )::bigint as quest_cnt,
      coalesce((public.rider_streak(p.id) ->> 'week_streak')::int, 0) as week_streak
    from public.profiles p
    where p.status = 'approved'
  ), ranked as (
    select b.*,
           rank()       over (order by b.pts desc, b.stamp_cnt desc) as rk,
           dense_rank() over (order by b.pts desc, b.stamp_cnt desc) as drk,
           lag(b.pts)   over (order by b.pts desc, b.stamp_cnt desc, b.created_at asc) as prev_pts
    from base b
  )
  select
    r.rk,
    r.drk,
    r.id,
    r.nickname,
    r.avatar_url,
    r.bike_model,
    r.pts,
    r.mpts,
    r.stamp_cnt,
    r.quest_cnt,
    case when p_season_id is null then mr.rank_no else null::integer end,
    case when p_season_id is null and mr.rank_no is not null
         then (mr.rank_no - r.rk)::int else null::integer end,
    case when p_season_id is null then (mr.rank_no is null) else false end,
    r.is_profile_public,
    r.equipped_title,
    (v_uid is not null and exists (
      select 1 from public.rivals rv where rv.user_id = v_uid and rv.rival_id = r.id
    )),
    case when r.prev_pts is null then null::bigint
         else greatest(0::bigint, r.prev_pts - r.pts) end,
    r.week_streak
  from ranked r
  left join public.monthly_rankings mr
    on mr.user_id = r.id and mr.year_month = v_prev_month
  order by r.pts desc, r.stamp_cnt desc, r.created_at asc
  limit 500;
end $$;

-- ---------------------------------------------------------------------------
-- 5. 1:1 버그 제보 · 건의함 (20번)
-- ---------------------------------------------------------------------------
create table if not exists public.feedback_reports (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles (id) on delete cascade,
  category     text not null default 'etc' check (category in ('bug', 'feature', 'etc')),
  title        text not null check (char_length(btrim(title)) between 2 and 100),
  content      text not null check (char_length(btrim(content)) between 5 and 2000),
  app_version  text,
  platform     text,
  status       text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
  admin_reply  text,
  replied_by   uuid references public.profiles (id) on delete set null,
  replied_at   timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists feedback_reports_user_idx on public.feedback_reports (user_id, created_at desc);
create index if not exists feedback_reports_status_idx on public.feedback_reports (status, created_at desc);

alter table public.feedback_reports enable row level security;

drop policy if exists feedback_reports_select on public.feedback_reports;
create policy feedback_reports_select on public.feedback_reports for select to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists feedback_reports_delete_own on public.feedback_reports;
create policy feedback_reports_delete_own on public.feedback_reports for delete to authenticated
using ((user_id = auth.uid() and status = 'open') or public.is_admin());

create or replace function public.submit_feedback(
  p_category  text,
  p_title     text,
  p_content   text,
  p_app_version text default null,
  p_platform  text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_category text := lower(coalesce(nullif(btrim(p_category), ''), 'etc'));
  v_title    text := btrim(coalesce(p_title, ''));
  v_content  text := btrim(coalesce(p_content, ''));
  v_id       uuid;
  v_nickname text;
  v_admin    record;
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if not public.is_approved() then
    raise exception '승인된 회원만 제보할 수 있습니다.' using errcode = '42501';
  end if;
  if v_category not in ('bug', 'feature', 'etc') then
    v_category := 'etc';
  end if;
  if char_length(v_title) < 2 then
    raise exception '제목을 2자 이상 적어 주세요.';
  end if;
  if char_length(v_content) < 5 then
    raise exception '내용을 5자 이상 적어 주세요.';
  end if;

  -- 같은 회원이 1분에 3건 넘게 올리지 못하게 (도배 방지)
  if (
    select count(*) from public.feedback_reports f
     where f.user_id = v_uid and f.created_at > now() - interval '1 minute'
  ) >= 3 then
    raise exception '잠시 후 다시 보내 주세요. (1분에 3건까지)';
  end if;

  insert into public.feedback_reports (user_id, category, title, content, app_version, platform)
  values (v_uid, v_category, left(v_title, 100), left(v_content, 2000),
          left(coalesce(nullif(btrim(p_app_version), ''), 'unknown'), 40),
          left(coalesce(nullif(btrim(p_platform), ''), 'unknown'), 20))
  returning id into v_id;

  select nickname into v_nickname from public.profiles where id = v_uid;

  for v_admin in
    select id from public.profiles
     where role in ('admin', 'super_admin') and status = 'approved'
  loop
    insert into public.notifications (user_id, type, title, body, link)
    values (v_admin.id, 'system', '건의함에 새 제보가 도착했습니다',
            coalesce(v_nickname, '회원') || ' · ' || v_title, '/admin');
  end loop;

  return jsonb_build_object('success', true, 'feedback_id', v_id);
end $$;

create or replace function public.reply_feedback(
  p_feedback_id uuid,
  p_status      text default null,
  p_reply       text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid      uuid := auth.uid();
  v_row      public.feedback_reports;
  v_status   text := nullif(lower(btrim(coalesce(p_status, ''))), '');
  v_reply    text := nullif(btrim(coalesce(p_reply, '')), '');
begin
  if not public.is_admin() then
    raise exception '관리자만 제보에 답변할 수 있습니다.' using errcode = '42501';
  end if;

  select * into v_row from public.feedback_reports where id = p_feedback_id for update;
  if not found then
    raise exception '제보를 찾을 수 없습니다.';
  end if;

  if v_status is not null and v_status not in ('open', 'in_progress', 'resolved') then
    raise exception '상태 값이 올바르지 않습니다. (open / in_progress / resolved)';
  end if;

  update public.feedback_reports
     set status      = coalesce(v_status, status),
         admin_reply = coalesce(v_reply, admin_reply),
         replied_by  = case when v_reply is not null then v_uid else replied_by end,
         replied_at  = case when v_reply is not null then now() else replied_at end,
         updated_at  = now()
   where id = p_feedback_id;

  if v_reply is not null then
    insert into public.notifications (user_id, type, title, body, link)
    values (v_row.user_id, 'system', '건의함에 운영진 답변이 등록되었습니다',
            left(v_reply, 200), '/mypage#feedback');
  end if;

  return jsonb_build_object(
    'success', true,
    'status', coalesce(v_status, v_row.status),
    'replied', v_reply is not null
  );
end $$;

-- ---------------------------------------------------------------------------
-- 6. 실행 권한
-- ---------------------------------------------------------------------------
revoke all on function public.upsert_push_token(text, text)      from public, anon;
revoke all on function public.delete_push_token(text)            from public, anon;
revoke all on function public.claim_push_outbox(integer)         from public, anon, authenticated;
revoke all on function public.finish_push_outbox(uuid, text, text) from public, anon, authenticated;
revoke all on function public.cleanup_push_outbox(integer)       from public, anon, authenticated;
revoke all on function public.get_quest_tips(uuid, integer)      from public, anon;
revoke all on function public.add_quest_tip(uuid, text, text)    from public, anon;
revoke all on function public.delete_quest_tip(uuid)             from public, anon;
revoke all on function public.rider_streak(uuid)                 from public, anon;
revoke all on function public.get_my_streak()                    from public, anon;
revoke all on function public.get_member_profile(uuid)           from public, anon;
revoke all on function public.get_ranking_v2(uuid)               from public, anon;
revoke all on function public.submit_feedback(text, text, text, text, text) from public, anon;
revoke all on function public.reply_feedback(uuid, text, text)   from public, anon;

grant execute on function public.upsert_push_token(text, text)      to authenticated;
grant execute on function public.delete_push_token(text)            to authenticated;
grant execute on function public.get_quest_tips(uuid, integer)      to authenticated;
grant execute on function public.add_quest_tip(uuid, text, text)    to authenticated;
grant execute on function public.delete_quest_tip(uuid)             to authenticated;
grant execute on function public.rider_streak(uuid)                 to authenticated;
grant execute on function public.get_my_streak()                    to authenticated;
grant execute on function public.get_member_profile(uuid)           to authenticated;
grant execute on function public.get_ranking_v2(uuid)               to authenticated;
grant execute on function public.submit_feedback(text, text, text, text, text) to authenticated;
grant execute on function public.reply_feedback(uuid, text, text)   to authenticated;

grant select, delete on public.push_tokens     to authenticated;
grant select, delete on public.quest_tips      to authenticated;
grant select         on public.feedback_reports to authenticated;

-- 인증 카드 공개 이미지 생성(웹)이 읽는 뷰 없음 — 화면에서 직접 조회합니다.

-- ---------------------------------------------------------------------------
-- 7. PostgREST 스키마 캐시 새로고침
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 확인용 (실행 후 눈으로 확인)
-- ---------------------------------------------------------------------------
-- select public.rider_streak(auth.uid());
-- select public.get_my_streak();
-- select * from public.get_quest_tips('<퀘스트 uuid>') limit 5;
-- select * from public.get_ranking_v2(null) limit 3;
-- select * from public.push_tokens limit 5;
-- select * from public.feedback_reports order by created_at desc limit 5;
