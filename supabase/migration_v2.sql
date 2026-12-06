-- ============================================================================
--  RIDE QUEST · v2 마이그레이션 (기능 확장 6종)
--  · schema.sql 을 먼저 실행한 뒤, 이 파일 전체를 SQL Editor 에서 한 번 실행하세요.
--  · 기존 회원/퀘스트/포인트 데이터는 삭제·초기화하지 않습니다.
--  · 여러 번 실행해도 안전하도록 작성했습니다. (if not exists / on conflict)
--
--  추가되는 것
--   1) profiles        : 프로필 공개 여부(is_profile_public)
--   2) achievements    : 등급(tier)·이미지·분류·활성화 + 기본 업적 8종 seed
--   3) grant_achievements : 서버 검증 · 중복 방지 · 알림 + 활동 피드 자동 기록
--   4) monthly_rankings : 월간 랭킹 스냅샷 (역대 기록 보존)
--   5) hall_of_fame(+logs) : 명예의 전당 · 수정/삭제 이력
--   6) activity_posts / post_likes / post_comments / content_reports : 소셜
--   7) get_ranking_v2 / get_achievement_progress / get_member_profile RPC
--   8) RLS · GRANT · Storage(feed-images) · Realtime
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. profiles 확장 — 개인정보 공개 범위
-- ---------------------------------------------------------------------------
alter table public.profiles
  add column if not exists is_profile_public boolean not null default true;

comment on column public.profiles.is_profile_public is
  'false 이면 다른 회원에게 프로필 상세(포인트·랭킹·업적 등)를 공개하지 않습니다.';

-- 회원이 직접 수정할 수 있는 컬럼 목록에 공개 여부를 추가
grant update (nickname, bike_model, avatar_url, is_profile_public)
  on public.profiles to authenticated;

-- ---------------------------------------------------------------------------
-- 2. achievements 확장 — 등급 · 이미지 · 분류 · 활성화
-- ---------------------------------------------------------------------------
alter table public.achievements add column if not exists tier       text not null default 'bronze';
alter table public.achievements add column if not exists image_url  text;
alter table public.achievements add column if not exists category   text not null default 'quest';
alter table public.achievements add column if not exists is_active  boolean not null default true;
alter table public.achievements add column if not exists updated_at timestamptz not null default now();

alter table public.achievements drop constraint if exists achievements_tier_check;
alter table public.achievements add  constraint achievements_tier_check
  check (tier in ('bronze', 'silver', 'gold', 'platinum', 'legend'));

alter table public.achievements drop constraint if exists achievements_category_check;
alter table public.achievements add  constraint achievements_category_check
  check (category in ('quest', 'stamp', 'point', 'social', 'event', 'special'));

-- 새 조건 유형(연속 활동 주, 이벤트 퀘스트) 추가 — 기존 값은 그대로 유지
alter table public.achievements drop constraint if exists achievements_condition_type_check;
alter table public.achievements add  constraint achievements_condition_type_check
  check (condition_type in ('stamps', 'points', 'quests', 'streak', 'event'));

drop trigger if exists trg_achievements_updated on public.achievements;
create trigger trg_achievements_updated before update on public.achievements
  for each row execute function public.set_updated_at();

create index if not exists achievements_active_idx
  on public.achievements (is_active, sort_order);

-- 기본 업적 8종 (code 기준 upsert — 기존 코드가 있으면 내용만 갱신)
insert into public.achievements
  (code, title, description, icon, condition_type, threshold, points_reward, sort_order, tier, category, is_active)
values
  ('first_start',   '첫 시동',       '첫 번째 퀘스트를 완료했습니다.',              '🔑', 'quests', 1,      0,   110, 'bronze', 'quest', true),
  ('rookie_rider',  '초보 라이더',   '퀘스트 5개를 완료했습니다.',                  '🏍️', 'quests', 5,      0,   120, 'bronze', 'quest', true),
  ('skilled_rider', '숙련 라이더',   '퀘스트 20개를 완료했습니다.',                 '🛠️', 'quests', 20,     0,   130, 'silver', 'quest', true),
  ('quest_hunter',  '퀘스트 헌터',   '퀘스트 50개를 완료했습니다.',                 '🎯', 'quests', 50,     0,   140, 'gold',   'quest', true),
  ('steady_rider',  '꾸준한 라이더', '4주 연속으로 라이딩 활동을 이어갔습니다.',    '📅', 'streak', 4,      0,   150, 'silver', 'quest', true),
  ('collector',     '수집광',        '스탬프·배지를 10개 획득했습니다.',            '🎖️', 'stamps', 10,     0,   160, 'gold',   'stamp', true),
  ('legend_rider',  '전설의 라이더', '누적 10,000포인트를 달성했습니다.',           '👑', 'points', 10000,  0,   170, 'legend', 'point', true),
  ('challenger',    '도전 정신',     '특별 이벤트 퀘스트를 완료했습니다.',          '🎪', 'event',  1,      0,   180, 'gold',   'event', true)
on conflict (code) do update
  set title          = excluded.title,
      description    = excluded.description,
      icon           = excluded.icon,
      condition_type = excluded.condition_type,
      points_reward  = excluded.points_reward,
      threshold      = excluded.threshold,
      sort_order     = excluded.sort_order,
      tier           = excluded.tier,
      category       = excluded.category,
      is_active      = excluded.is_active,
      updated_at     = now();

-- ---------------------------------------------------------------------------
-- 3. 알림 유형 확장 (좋아요 · 댓글 · 월간 랭킹 확정)
--    ※ 새 값은 "이 스크립트 안에서" 직접 insert 하지 않습니다.
--      (enum 값 추가와 같은 트랜잭션에서 그 값을 쓰면 PostgreSQL 이 거부합니다)
-- ---------------------------------------------------------------------------
alter type public.notification_type add value if not exists 'post_like';
alter type public.notification_type add value if not exists 'post_comment';
alter type public.notification_type add value if not exists 'ranking_finalized';

-- ---------------------------------------------------------------------------
-- 4. monthly_rankings — 월간 랭킹 스냅샷
-- ---------------------------------------------------------------------------
create table if not exists public.monthly_rankings (
  id             uuid primary key default gen_random_uuid(),
  year_month     text not null check (year_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  rank_no        integer not null check (rank_no > 0),
  points         integer not null default 0,   -- 집계 시점의 누적 포인트
  monthly_points integer not null default 0,   -- 해당 월에 획득한 포인트
  stamp_count    integer not null default 0,   -- 해당 월에 획득한 스탬프
  quest_count    integer not null default 0,   -- 해당 월에 승인된 퀘스트
  created_at     timestamptz not null default now(),
  unique (year_month, user_id)
);
create index if not exists monthly_rankings_period_idx
  on public.monthly_rankings (year_month, rank_no);
create index if not exists monthly_rankings_user_idx
  on public.monthly_rankings (user_id, year_month desc);

-- ---------------------------------------------------------------------------
-- 5. hall_of_fame / hall_of_fame_logs — 명예의 전당 + 이력
-- ---------------------------------------------------------------------------
create table if not exists public.hall_of_fame (
  id                uuid primary key default gen_random_uuid(),
  category          text not null default 'monthly'
                    check (category in ('monthly', 'event', 'achievement', 'special')),
  period_label      text not null,               -- '2026-11' 또는 이벤트명
  title             text not null,               -- 화면에 보이는 제목
  user_id           uuid references public.profiles (id) on delete set null,
  nickname_snapshot text not null,               -- 탈퇴 후에도 남는 이름
  avatar_snapshot   text,                        -- 탈퇴 후에도 남는 프로필 사진
  rank_no           integer not null default 1 check (rank_no > 0),
  points            integer not null default 0,
  badge             text,
  achievement_code  text,
  memo              text,
  is_visible        boolean not null default true,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index if not exists hall_of_fame_entry_unique
  on public.hall_of_fame (category, period_label, rank_no, user_id);
create index if not exists hall_of_fame_period_idx
  on public.hall_of_fame (category, period_label desc, rank_no);
create index if not exists hall_of_fame_user_idx
  on public.hall_of_fame (user_id);

create table if not exists public.hall_of_fame_logs (
  id         uuid primary key default gen_random_uuid(),
  hall_id    uuid references public.hall_of_fame (id) on delete set null,
  action     text not null check (action in ('create', 'update', 'delete')),
  actor_id   uuid references public.profiles (id) on delete set null,
  snapshot   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists hall_of_fame_logs_hall_idx
  on public.hall_of_fame_logs (hall_id, created_at desc);

drop trigger if exists trg_hall_of_fame_updated on public.hall_of_fame;
create trigger trg_hall_of_fame_updated before update on public.hall_of_fame
  for each row execute function public.set_updated_at();

-- 수정/삭제 이력 자동 보존 (누가 바꿨는지 + 변경 전/후 스냅샷)
create or replace function public.log_hall_of_fame_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_action   text;
  v_hall_id  uuid;
  v_snapshot jsonb;
  v_actor    uuid;
begin
  -- 자동 집계(ridequest.system=on)로 생긴 기록은 '시스템'으로 남기고,
  -- 관리자가 화면에서 직접 고친 기록만 실제 관리자 id 를 남깁니다.
  if coalesce(current_setting('ridequest.system', true), 'off') = 'on' then
    v_actor := null;
  else
    v_actor := auth.uid();
  end if;

  if tg_op = 'INSERT' then
    v_action  := 'create';
    v_hall_id := new.id;
    v_snapshot := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_action  := 'update';
    v_hall_id := new.id;
    v_snapshot := jsonb_build_object('before', to_jsonb(old), 'after', to_jsonb(new));
  else
    v_action  := 'delete';
    -- 행이 이미 삭제된 뒤에는 FK 를 걸 수 없으므로 hall_id 는 비우고,
    -- 삭제된 기록 원본은 snapshot(jsonb) 안에 그대로 보존합니다.
    v_hall_id := null;
    v_snapshot := to_jsonb(old);
  end if;

  insert into public.hall_of_fame_logs (hall_id, action, actor_id, snapshot)
  values (v_hall_id, v_action, v_actor, v_snapshot);

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end $$;

drop trigger if exists trg_hall_of_fame_log on public.hall_of_fame;
create trigger trg_hall_of_fame_log after insert or update or delete on public.hall_of_fame
  for each row execute function public.log_hall_of_fame_change();

-- ---------------------------------------------------------------------------
-- 6. 소셜 — 활동 피드 / 좋아요 / 댓글 / 신고
-- ---------------------------------------------------------------------------
create table if not exists public.activity_posts (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  type           text not null default 'manual'
                 check (type in ('manual', 'quest_approved', 'achievement', 'ranking', 'stamp')),
  title          text not null,
  body           text,
  image_url      text,
  badge          text,
  quest_id       uuid references public.quests (id) on delete set null,
  achievement_id uuid references public.achievements (id) on delete set null,
  metadata       jsonb not null default '{}'::jsonb,
  is_auto        boolean not null default false,
  is_hidden      boolean not null default false,
  hidden_reason  text,
  like_count     integer not null default 0 check (like_count >= 0),
  comment_count  integer not null default 0 check (comment_count >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists activity_posts_feed_idx
  on public.activity_posts (created_at desc) where is_hidden = false;
create index if not exists activity_posts_user_idx
  on public.activity_posts (user_id, created_at desc);

drop trigger if exists trg_activity_posts_updated on public.activity_posts;
create trigger trg_activity_posts_updated before update on public.activity_posts
  for each row execute function public.set_updated_at();

create table if not exists public.post_likes (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.activity_posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes (user_id, created_at desc);

create table if not exists public.post_comments (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.activity_posts (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  content    text not null check (char_length(btrim(content)) between 1 and 500),
  parent_id  uuid references public.post_comments (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx
  on public.post_comments (post_id, created_at asc);
create index if not exists post_comments_parent_idx on public.post_comments (parent_id);

create table if not exists public.content_reports (
  id           uuid primary key default gen_random_uuid(),
  reporter_id  uuid references public.profiles (id) on delete set null,
  target_type  text not null check (target_type in ('post', 'comment')),
  target_id    uuid not null,
  post_id      uuid references public.activity_posts (id) on delete set null,
  reason       text not null check (char_length(btrim(reason)) >= 2),
  detail       text,
  status       text not null default 'pending'
               check (status in ('pending', 'reviewed', 'actioned', 'dismissed')),
  action_taken text,
  handled_by   uuid references public.profiles (id) on delete set null,
  handled_at   timestamptz,
  created_at   timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index if not exists content_reports_status_idx
  on public.content_reports (status, created_at desc);

-- 6.1 좋아요/댓글 개수 동기화 ------------------------------------------------
create or replace function public.sync_post_like_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.activity_posts
       set like_count = like_count + 1
     where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update public.activity_posts
       set like_count = greatest(0, like_count - 1)
     where id = old.post_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_post_like_count on public.post_likes;
create trigger trg_post_like_count after insert or delete on public.post_likes
  for each row execute function public.sync_post_like_count();

create or replace function public.sync_post_comment_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.activity_posts
       set comment_count = comment_count + 1
     where id = new.post_id;
  elsif tg_op = 'DELETE' then
    update public.activity_posts
       set comment_count = greatest(0, comment_count - 1)
     where id = old.post_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_post_comment_count on public.post_comments;
create trigger trg_post_comment_count after insert or delete on public.post_comments
  for each row execute function public.sync_post_comment_count();

-- 6.2 좋아요 알림 (내 글에 다른 회원이 좋아요 → 글 작성자에게 알림) -------------
create or replace function public.notify_post_like()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner  uuid;
  v_actor  text;
begin
  select ap.user_id, coalesce(p.nickname, '라이더')
    into v_owner, v_actor
  from public.activity_posts ap
  left join public.profiles p on p.id = new.user_id
  where ap.id = new.post_id;

  if v_owner is null or v_owner = new.user_id then
    return new;
  end if;

  insert into public.notifications (user_id, type, title, body, link)
  values (v_owner, 'post_like', '좋아요가 달렸습니다 ❤️',
          v_actor || ' 님이 회원님의 활동에 좋아요를 눌렀습니다.',
          '/feed#post-' || new.post_id);

  return new;
end $$;

drop trigger if exists trg_post_like_notify on public.post_likes;
create trigger trg_post_like_notify after insert on public.post_likes
  for each row execute function public.notify_post_like();

-- 6.3 댓글 알림 -------------------------------------------------------------
create or replace function public.notify_post_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner  uuid;
  v_actor  text;
  v_prev   text;
begin
  select ap.user_id, coalesce(p.nickname, '라이더')
    into v_owner, v_actor
  from public.activity_posts ap
  left join public.profiles p on p.id = new.user_id
  where ap.id = new.post_id;

  if v_owner is null or v_owner = new.user_id then
    return new;
  end if;

  v_prev := left(new.content, 60);

  insert into public.notifications (user_id, type, title, body, link)
  values (v_owner, 'post_comment', '새 댓글이 달렸습니다 💬',
          v_actor || ' 님: ' || v_prev,
          '/feed#post-' || new.post_id);

  return new;
end $$;

drop trigger if exists trg_post_comment_notify on public.post_comments;
create trigger trg_post_comment_notify after insert on public.post_comments
  for each row execute function public.notify_post_comment();

-- ---------------------------------------------------------------------------
-- 7. 업적 조건 계산 헬퍼
-- ---------------------------------------------------------------------------
-- 연속 활동 주 수 (포인트 적립 또는 인증 승인이 있었던 주 기준, 최장 연속)
create or replace function public.rider_streak_weeks(p_user_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  with raw as (
    select created_at as d from public.point_logs
     where user_id = p_user_id and amount > 0
    union all
    select created_at as d from public.submissions
     where user_id = p_user_id and status = 'approved'
  ), weeks as (
    select distinct date_trunc('week', d)::date as wk from raw
  ), numbered as (
    select wk, wk - (row_number() over (order by wk))::int * 7 as grp from weeks
  ), runs as (
    select count(*)::int as cnt from numbered group by grp
  )
  select coalesce(max(cnt), 0)::int from runs;
$$;

-- 업적 조건별 현재 값 (서버 검증용 단일 창구)
create or replace function public.rider_condition_value(p_user_id uuid, p_condition text)
returns integer language sql stable security definer set search_path = public as $$
  select case p_condition
    when 'stamps' then (select count(*)::int from public.user_stamps where user_id = p_user_id)
    when 'quests' then (select count(*)::int from public.submissions
                         where user_id = p_user_id and status = 'approved')
    when 'points' then coalesce((select points from public.profiles where id = p_user_id), 0)
    when 'streak' then public.rider_streak_weeks(p_user_id)
    when 'event'  then (
      select count(*)::int
      from public.submissions s
      join public.quests q on q.id = s.quest_id
      where s.user_id = p_user_id and s.status = 'approved' and q.type = 'event'
    )
    else 0
  end;
$$;

-- ---------------------------------------------------------------------------
-- 8. grant_achievements 고도화 — 서버 검증 · 중복 방지 · 알림 · 피드
-- ---------------------------------------------------------------------------
create or replace function public.grant_achievements(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r         record;
  v_value   integer;
  v_count   integer := 0;
  v_body    text;
begin
  perform set_config('ridequest.system', 'on', true);

  for r in
    select a.* from public.achievements a
    where a.is_active
      and not exists (
        select 1 from public.user_achievements ua
        where ua.user_id = p_user_id and ua.achievement_id = a.id
      )
    order by a.sort_order, a.threshold
  loop
    v_value := public.rider_condition_value(p_user_id, r.condition_type);

    if coalesce(v_value, 0) >= r.threshold then
      insert into public.user_achievements (user_id, achievement_id)
      values (p_user_id, r.id)
      on conflict (user_id, achievement_id) do nothing;

      if found then
        -- 업적은 배지·기록만 지급합니다. 포인트(profiles.points / point_logs)는 변동 없음.
        v_body := coalesce(r.description, r.title || ' 업적을 달성했습니다.');

        insert into public.notifications (user_id, type, title, body, link)
        values (p_user_id, 'achievement', '업적 달성 ' || r.icon,
                r.title || ' · ' || v_body, '/achievements');

        -- 활동 피드 자동 기록
        insert into public.activity_posts
          (user_id, type, title, body, image_url, badge, achievement_id, is_auto, metadata)
        values
          (p_user_id, 'achievement',
           r.title || ' 업적 달성',
           v_body,
           nullif(r.image_url, ''),
           r.icon,
           r.id,
           true,
           jsonb_build_object('achievement_code', r.code, 'tier', r.tier, 'category', r.category));

        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end $$;

-- 기존 회원 백필: 마이그레이션 이전에 이미 조건을 충족한 회원에게 업적을 한 번 지급
-- (user_achievements 유니크 제약으로 중복 지급되지 않으며, 재실행해도 안전합니다)
do $$
declare
  r record;
begin
  for r in select id from public.profiles where status = 'approved' loop
    perform public.grant_achievements(r.id);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 9. approve_submission 확장 — 승인 시 활동 피드 자동 기록
--    (기존 포인트/스탬프/알림/로그 로직은 그대로 유지)
-- ---------------------------------------------------------------------------
create or replace function public.approve_submission(p_submission_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub          public.submissions;
  v_quest        public.quests;
  v_points       integer := 0;
  v_balance      integer := 0;
  v_stamp_new    boolean := false;
  v_stamp_id     uuid;
  v_actor        uuid := auth.uid();
  v_feed_body    text;
begin
  if not public.is_admin() then
    raise exception '관리자만 승인할 수 있습니다.' using errcode = '42501';
  end if;

  perform set_config('ridequest.system', 'on', true);

  select * into v_sub from public.submissions where id = p_submission_id for update;
  if not found then
    raise exception '제출물을 찾을 수 없습니다.';
  end if;
  if v_sub.status <> 'pending' then
    raise exception '이미 처리된 제출물입니다. (현재 상태: %)', v_sub.status;
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;
  if not found then
    raise exception '퀘스트를 찾을 수 없습니다.';
  end if;

  v_points := coalesce(v_quest.points, 0);

  update public.submissions
     set status = 'approved',
         reject_reason = null,
         reviewed_by = v_actor,
         reviewed_at = now()
   where id = v_sub.id;

  if v_quest.stamp_id is not null then
    insert into public.user_stamps (user_id, stamp_id, quest_id, submission_id)
    values (v_sub.user_id, v_quest.stamp_id, v_quest.id, v_sub.id)
    on conflict (user_id, stamp_id) do nothing;
    v_stamp_new := found;
    v_stamp_id := v_quest.stamp_id;
  end if;

  -- 같은 제출물에 대한 포인트는 단 한 번만 (이중 지급 방지)
  if v_points > 0
     and not exists (
       select 1 from public.point_logs pl
       where pl.submission_id = v_sub.id and pl.type = 'earn'
     ) then
    update public.profiles
       set points = points + v_points
     where id = v_sub.user_id
    returning points into v_balance;

    insert into public.point_logs
      (user_id, type, amount, balance_after, reason, quest_id, submission_id, season_id, created_by)
    values
      (v_sub.user_id, 'earn', v_points, v_balance,
       '퀘스트 승인: ' || v_quest.title, v_quest.id, v_sub.id, v_quest.season_id, v_actor);
  else
    select points into v_balance from public.profiles where id = v_sub.user_id;
  end if;

  insert into public.notifications (user_id, type, title, body, link)
  values (
    v_sub.user_id,
    'submission_approved',
    '퀘스트 승인 완료 🎉',
    v_quest.title || ' 퀘스트가 승인되어 ' || v_points || 'P가 적립되었습니다.'
      || case when v_stamp_new then ' 스탬프도 획득했습니다.' else '' end,
    '/quests/' || v_quest.id
  );

  -- 활동 피드 자동 기록
  v_feed_body := v_quest.title || ' 퀘스트를 완료했습니다.'
                 || case when v_points > 0 then ' (+' || v_points || 'P)' else '' end;
  insert into public.activity_posts
    (user_id, type, title, body, image_url, badge, quest_id, is_auto, metadata)
  values
    (v_sub.user_id, 'quest_approved',
     v_quest.title || ' 완료',
     v_feed_body,
     case when v_quest.cover_url like 'http%' then v_quest.cover_url else null end,
     '🏁',
     v_quest.id,
     true,
     jsonb_build_object('quest_type', v_quest.type, 'points', v_points,
                        'stamp_awarded', v_stamp_new, 'season_id', v_quest.season_id));

  insert into public.admin_logs (actor_id, action, target_user_id, target_submission_id, detail)
  values (v_actor, 'approve_submission', v_sub.user_id, v_sub.id,
          jsonb_build_object('quest', v_quest.title, 'points', v_points,
                             'stamp_id', v_stamp_id, 'stamp_new', v_stamp_new));

  perform public.grant_auto_quests(v_sub.user_id);
  perform public.grant_achievements(v_sub.user_id);

  return jsonb_build_object(
    'success', true,
    'submission_id', v_sub.id,
    'points_awarded', v_points,
    'stamp_awarded', v_stamp_new,
    'balance', v_balance
  );
end $$;

-- ---------------------------------------------------------------------------
-- 10. 월간 스냅샷 집계
-- ---------------------------------------------------------------------------
-- 10.1 내부 집계 본체 (권한 검사 없음 — 아래 래퍼/자동 집계에서만 호출)
create or replace function public.apply_monthly_snapshot(p_year_month text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_start date;
  v_end   date;
  v_rows  integer := 0;
  v_top   record;
  v_top3  jsonb;
begin
  if p_year_month !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception '연월 형식이 올바르지 않습니다. 예: 2026-11';
  end if;

  v_start := (p_year_month || '-01')::date;
  v_end   := (v_start + interval '1 month')::date;

  if v_start > date_trunc('month', now())::date then
    raise exception '아직 시작되지 않은 달은 집계할 수 없습니다.';
  end if;

  perform set_config('ridequest.system', 'on', true);

  -- 1) 참여자(그 달에 포인트/스탬프/퀘스트가 있는 회원) 월간 순위
  insert into public.monthly_rankings
    (year_month, user_id, rank_no, points, monthly_points, stamp_count, quest_count, created_at)
  select p_year_month, x.id, x.rk, x.total_points, x.mpts, x.stamp_cnt, x.quest_cnt, now()
  from (
    select y.*,
           (rank() over (order by y.mpts desc, y.stamp_cnt desc, y.created_at asc))::int as rk
    from (
      select p.id,
             p.points as total_points,
             p.created_at,
             coalesce((
               select sum(pl.amount) from public.point_logs pl
               where pl.user_id = p.id
                 and pl.created_at >= v_start and pl.created_at < v_end
             ), 0)::int as mpts,
             (
               select count(*) from public.user_stamps us
               where us.user_id = p.id
                 and us.acquired_at >= v_start and us.acquired_at < v_end
             )::int as stamp_cnt,
             (
               select count(*) from public.submissions s
               where s.user_id = p.id and s.status = 'approved'
                 and coalesce(s.reviewed_at, s.created_at) >= v_start
                 and coalesce(s.reviewed_at, s.created_at) < v_end
             )::int as quest_cnt
      from public.profiles p
      where p.status = 'approved'
    ) y
    where y.mpts > 0 or y.stamp_cnt > 0 or y.quest_cnt > 0
  ) x
  on conflict (year_month, user_id) do update
     set rank_no        = excluded.rank_no,
         points         = excluded.points,
         monthly_points = excluded.monthly_points,
         stamp_count    = excluded.stamp_count,
         quest_count    = excluded.quest_count,
         created_at     = now();
  get diagnostics v_rows = row_count;

  -- 2) 명예의 전당 — 월간 1~3위 (자동 집계분만 새로 만들고, 손으로 고친 기록은 보존)
  delete from public.hall_of_fame
   where category = 'monthly'
     and period_label = p_year_month
     and memo = '자동 집계';

  insert into public.hall_of_fame
    (category, period_label, title, user_id, nickname_snapshot, avatar_snapshot,
     rank_no, points, badge, memo, created_by)
  select 'monthly', p_year_month,
         to_char(v_start, 'YYYY') || '년 ' || to_char(v_start, 'MM') || '월 랭킹',
         mr.user_id, p.nickname, p.avatar_url, mr.rank_no, mr.monthly_points,
         case when mr.rank_no = 1 then '🏆' when mr.rank_no = 2 then '🥈' else '🥉' end,
         '자동 집계', null
  from public.monthly_rankings mr
  join public.profiles p on p.id = mr.user_id
  where mr.year_month = p_year_month and mr.rank_no <= 3
  on conflict (category, period_label, rank_no, user_id) do update
     set title             = excluded.title,
         nickname_snapshot = excluded.nickname_snapshot,
         avatar_snapshot   = excluded.avatar_snapshot,
         points            = excluded.points,
         badge             = excluded.badge,
         is_visible        = true,
         updated_at        = now();

  -- 3) 월간 랭킹 확정 알림 (같은 달에 두 번 보내지 않음)
  for v_top in
    select mr.user_id, mr.rank_no, mr.monthly_points
    from public.monthly_rankings mr
    where mr.year_month = p_year_month and mr.rank_no <= 3
    order by mr.rank_no
  loop
    if not exists (
      select 1 from public.notifications n
      where n.user_id = v_top.user_id
        and n.type = 'ranking_finalized'
        and n.body like '%' || p_year_month || '%'
    ) then
      insert into public.notifications (user_id, type, title, body, link)
      values (v_top.user_id, 'ranking_finalized', '월간 랭킹 확정 🏁',
              p_year_month || ' 월간 랭킹 ' || v_top.rank_no || '위 · '
                || v_top.monthly_points || 'P 획득!',
              '/hall-of-fame');
    end if;
  end loop;

  select coalesce(jsonb_agg(jsonb_build_object(
           'rank_no', mr.rank_no, 'user_id', mr.user_id,
           'nickname', p.nickname, 'points', mr.monthly_points) order by mr.rank_no), '[]'::jsonb)
    into v_top3
  from public.monthly_rankings mr
  join public.profiles p on p.id = mr.user_id
  where mr.year_month = p_year_month and mr.rank_no <= 3;

  return jsonb_build_object(
    'success', true,
    'year_month', p_year_month,
    'ranked_users', v_rows,
    'top3', v_top3
  );
end $$;

-- 10.2 관리자용 수동 집계 RPC (관리자 콘솔 버튼)
create or replace function public.snapshot_monthly_ranking(p_year_month text)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then
    raise exception '관리자만 랭킹을 집계할 수 있습니다.' using errcode = '42501';
  end if;
  return public.apply_monthly_snapshot(p_year_month);
end $$;

-- 10.3 지난달 자동 집계 (아직 집계가 없을 때 한 번만 실행)
create or replace function public.ensure_last_month_snapshot()
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_prev text := to_char(now() - interval '1 month', 'YYYY-MM');
begin
  if exists (select 1 from public.monthly_rankings where year_month = v_prev limit 1) then
    return jsonb_build_object('success', true, 'year_month', v_prev, 'skipped', true);
  end if;
  return public.apply_monthly_snapshot(v_prev);
end $$;

-- ---------------------------------------------------------------------------
-- 11. get_ranking_v2 — 누적/이번달/지난달 변동/공동 순위
-- ---------------------------------------------------------------------------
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
  profile_public boolean
) language plpgsql security definer set search_path = public as $$
declare
  v_prev_month text := to_char(now() - interval '1 month', 'YYYY-MM');
  v_month_start timestamptz := date_trunc('month', now());
begin
  if not (public.is_approved() or public.is_admin()) then
    raise exception '승인된 회원만 랭킹을 볼 수 있습니다.' using errcode = '42501';
  end if;

  -- 지난달 집계가 없으면 이 기회에 한 번 만들어 둡니다 (월간 변동 표시용)
  begin
    perform public.ensure_last_month_snapshot();
  exception when others then
    null;  -- 집계 실패가 랭킹 조회를 막지 않도록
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
      )::bigint as quest_cnt
    from public.profiles p
    where p.status = 'approved'
  ), ranked as (
    select b.*,
           rank()       over (order by b.pts desc, b.stamp_cnt desc) as rk,
           dense_rank() over (order by b.pts desc, b.stamp_cnt desc) as drk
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
    r.is_profile_public
  from ranked r
  left join public.monthly_rankings mr
    on mr.user_id = r.id and mr.year_month = v_prev_month
  order by r.pts desc, r.stamp_cnt desc, r.created_at asc
  limit 500;
end $$;

-- ---------------------------------------------------------------------------
-- 12. get_achievement_progress — 업적별 진행률
-- ---------------------------------------------------------------------------
create or replace function public.get_achievement_progress(p_user_id uuid default null)
returns table (
  achievement_id uuid,
  code           text,
  current_value  integer,
  threshold      integer,
  achieved_at    timestamptz
) language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := coalesce(p_user_id, auth.uid());
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if v_uid <> auth.uid() and not public.is_admin() then
    raise exception '본인 업적만 조회할 수 있습니다.' using errcode = '42501';
  end if;

  return query
  select a.id,
         a.code,
         public.rider_condition_value(v_uid, a.condition_type) as current_value,
         a.threshold,
         ua.awarded_at
  from public.achievements a
  left join public.user_achievements ua
    on ua.achievement_id = a.id and ua.user_id = v_uid
  where a.is_active
  order by a.sort_order, a.threshold;
end $$;

-- ---------------------------------------------------------------------------
-- 13. get_member_profile — 회원 프로필(공개 범위 존중)
-- ---------------------------------------------------------------------------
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
        'avatar_url', v_profile.avatar_url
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

  -- 완료한 미션 · 획득 점수 — 승인된 제출만, 최신순 50건.
  -- 점수는 그 제출물에 실제로 쌓인 earn/adjust 로그 합계, 로그가 없으면 퀘스트 기본 점수.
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
      'points', v_profile.points
    ),
    'stats', jsonb_build_object(
      'rank_no', v_rank,
      'stamp_count', v_stamp_count,
      'quest_count', v_quest_count,
      'achievement_count', jsonb_array_length(v_achievements)
    ),
    'achievements', v_achievements,
    'completed_missions', coalesce(v_missions, '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- 14. 신고 처리 RPC (관리자)
-- ---------------------------------------------------------------------------
create or replace function public.handle_content_report(
  p_report_id      uuid,
  p_status         text,
  p_action         text default null,
  p_delete_target  boolean default false
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_report public.content_reports;
  v_actor  uuid := auth.uid();
  v_reason text := btrim(coalesce(p_action, ''));
begin
  if not public.is_admin() then
    raise exception '관리자만 신고를 처리할 수 있습니다.' using errcode = '42501';
  end if;
  if p_status not in ('reviewed', 'actioned', 'dismissed') then
    raise exception '올바르지 않은 처리 상태입니다: %', p_status;
  end if;

  select * into v_report from public.content_reports where id = p_report_id for update;
  if not found then
    raise exception '신고를 찾을 수 없습니다.';
  end if;

  update public.content_reports
     set status = p_status,
         action_taken = nullif(v_reason, ''),
         handled_by = v_actor,
         handled_at = now()
   where id = p_report_id;

  if p_delete_target then
    if v_report.target_type = 'post' then
      delete from public.activity_posts where id = v_report.target_id;
    else
      delete from public.post_comments where id = v_report.target_id;
    end if;
  elsif v_report.target_type = 'post' and p_status = 'actioned' then
    update public.activity_posts
       set is_hidden = true,
           hidden_reason = coalesce(nullif(v_reason, ''), '신고 처리')
     where id = v_report.target_id;
  end if;

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'handle_content_report', v_report.reporter_id,
          jsonb_build_object('report_id', v_report.id, 'target_type', v_report.target_type,
                             'target_id', v_report.target_id, 'status', p_status,
                             'action', v_reason, 'deleted', p_delete_target));

  if v_report.reporter_id is not null then
    insert into public.notifications (user_id, type, title, body, link)
    values (v_report.reporter_id, 'system', '신고가 처리되었습니다',
            '접수하신 신고를 확인해 조치했습니다. 이용해 주셔서 감사합니다.', '/feed');
  end if;

  return jsonb_build_object('success', true, 'report_id', p_report_id, 'status', p_status);
end $$;

-- ---------------------------------------------------------------------------
-- 15. RLS
-- ---------------------------------------------------------------------------
alter table public.monthly_rankings  enable row level security;
alter table public.hall_of_fame       enable row level security;
alter table public.hall_of_fame_logs  enable row level security;
alter table public.activity_posts     enable row level security;
alter table public.post_likes         enable row level security;
alter table public.post_comments      enable row level security;
alter table public.content_reports    enable row level security;

-- 15.1 monthly_rankings ------------------------------------------------------
drop policy if exists monthly_rankings_select on public.monthly_rankings;
create policy monthly_rankings_select on public.monthly_rankings for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists monthly_rankings_admin_all on public.monthly_rankings;
create policy monthly_rankings_admin_all on public.monthly_rankings for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 15.2 hall_of_fame ----------------------------------------------------------
drop policy if exists hall_of_fame_select on public.hall_of_fame;
create policy hall_of_fame_select on public.hall_of_fame for select to authenticated
using (public.is_admin() or (public.is_approved() and is_visible));

drop policy if exists hall_of_fame_admin_all on public.hall_of_fame;
create policy hall_of_fame_admin_all on public.hall_of_fame for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists hall_of_fame_logs_select on public.hall_of_fame_logs;
create policy hall_of_fame_logs_select on public.hall_of_fame_logs for select to authenticated
using (public.is_admin());

-- 15.3 activity_posts --------------------------------------------------------
drop policy if exists activity_posts_select on public.activity_posts;
create policy activity_posts_select on public.activity_posts for select to authenticated
using (
  (public.is_approved() or public.is_admin())
  and (is_hidden = false or user_id = auth.uid() or public.is_admin())
);

drop policy if exists activity_posts_insert_own on public.activity_posts;
create policy activity_posts_insert_own on public.activity_posts for insert to authenticated
with check (
  user_id = auth.uid()
  and is_auto = false
  and is_hidden = false
  and public.is_approved()
);

drop policy if exists activity_posts_delete on public.activity_posts;
create policy activity_posts_delete on public.activity_posts for delete to authenticated
using ((user_id = auth.uid() and is_auto = false) or public.is_admin());

drop policy if exists activity_posts_admin_update on public.activity_posts;
create policy activity_posts_admin_update on public.activity_posts for update to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 15.4 post_likes ------------------------------------------------------------
drop policy if exists post_likes_select on public.post_likes;
create policy post_likes_select on public.post_likes for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists post_likes_insert_own on public.post_likes;
create policy post_likes_insert_own on public.post_likes for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_approved()
  and exists (
    select 1 from public.activity_posts ap
    where ap.id = post_id and ap.is_hidden = false
  )
);

drop policy if exists post_likes_delete_own on public.post_likes;
create policy post_likes_delete_own on public.post_likes for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 15.5 post_comments ---------------------------------------------------------
drop policy if exists post_comments_select on public.post_comments;
create policy post_comments_select on public.post_comments for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists post_comments_insert_own on public.post_comments;
create policy post_comments_insert_own on public.post_comments for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_approved()
  and exists (
    select 1 from public.activity_posts ap
    where ap.id = post_id and ap.is_hidden = false
  )
);

drop policy if exists post_comments_delete on public.post_comments;
create policy post_comments_delete on public.post_comments for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 15.6 content_reports -------------------------------------------------------
drop policy if exists content_reports_insert_own on public.content_reports;
create policy content_reports_insert_own on public.content_reports for insert to authenticated
with check (
  reporter_id = auth.uid()
  and public.is_approved()
  and status = 'pending'
  and handled_by is null
  and action_taken is null
);

drop policy if exists content_reports_select on public.content_reports;
create policy content_reports_select on public.content_reports for select to authenticated
using (reporter_id = auth.uid() or public.is_admin());

drop policy if exists content_reports_admin_update on public.content_reports;
create policy content_reports_admin_update on public.content_reports for update to authenticated
using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------------------
-- 16. Storage — 활동 피드 사진 버킷 (공개 읽기 / 본인 폴더만 쓰기)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feed-images', 'feed-images', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists feed_images_public_read on storage.objects;
create policy feed_images_public_read on storage.objects for select
using (bucket_id = 'feed-images');

drop policy if exists feed_images_insert_own on storage.objects;
create policy feed_images_insert_own on storage.objects for insert to authenticated
with check (
  bucket_id = 'feed-images'
  and public.is_approved()
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists feed_images_delete_own on storage.objects;
create policy feed_images_delete_own on storage.objects for delete to authenticated
using (
  bucket_id = 'feed-images'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);

-- ---------------------------------------------------------------------------
-- 17. 실행 권한
-- ---------------------------------------------------------------------------
revoke all on function public.apply_monthly_snapshot(text)   from public, anon, authenticated;
revoke all on function public.rider_streak_weeks(uuid)       from public, anon, authenticated;
revoke all on function public.rider_condition_value(uuid, text) from public, anon, authenticated;
revoke all on function public.snapshot_monthly_ranking(text) from public, anon;
revoke all on function public.ensure_last_month_snapshot()   from public, anon;
revoke all on function public.get_ranking_v2(uuid)           from public, anon;
revoke all on function public.get_achievement_progress(uuid)  from public, anon;
revoke all on function public.get_member_profile(uuid)       from public, anon;
revoke all on function public.handle_content_report(uuid, text, text, boolean) from public, anon;

grant execute on function public.snapshot_monthly_ranking(text) to authenticated;
grant execute on function public.ensure_last_month_snapshot()   to authenticated;
grant execute on function public.get_ranking_v2(uuid)           to authenticated;
grant execute on function public.get_achievement_progress(uuid) to authenticated;
grant execute on function public.get_member_profile(uuid)       to authenticated;
grant execute on function public.handle_content_report(uuid, text, text, boolean) to authenticated;

-- 테이블 접근 권한 (행 단위 제어는 RLS)
grant select, insert, update, delete on
  public.activity_posts,
  public.post_likes,
  public.post_comments,
  public.content_reports
to authenticated;

grant select, insert, update, delete on
  public.monthly_rankings,
  public.hall_of_fame,
  public.hall_of_fame_logs
to authenticated;

-- ---------------------------------------------------------------------------
-- 18. Realtime — 활동 피드/좋아요/댓글 실시간 갱신 (선택)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.activity_posts;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.post_likes;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.post_comments;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ============================================================================
-- 끝. 실행 후 확인:
--   select code, title, tier, category from public.achievements order by sort_order;
--   select public.get_ranking_v2();
-- ============================================================================
