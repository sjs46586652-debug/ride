-- ============================================================================
--  RIDE QUEST · Supabase schema
--  오토바이 동호회 스탬프투어 웹앱 · PostgreSQL / RLS / RPC / Storage
--  Supabase Dashboard → SQL Editor 에서 이 파일 전체를 한 번 실행하세요.
--  (여러 번 실행해도 안전하도록 작성했습니다.)
-- ============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 0. ENUM 타입
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('member', 'staff', 'admin', 'super_admin');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.user_status as enum ('pending', 'approved', 'rejected', 'suspended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.quest_type as enum ('visit', 'special_photo', 'completion', 'cumulative', 'event');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.quest_status as enum ('upcoming', 'active', 'completed', 'ended');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.submission_status as enum ('pending', 'approved', 'rejected', 'revoked');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.point_log_type as enum ('earn', 'revoke', 'adjust');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_type as enum (
    'submission_approved', 'submission_rejected', 'submission_revoked',
    'member_approved', 'member_rejected', 'quest_completed',
    'achievement', 'notice', 'system', 'mention', 'rival_chase'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------------

-- 1.1 profiles (auth.users 1:1)
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  nickname      text not null check (char_length(btrim(nickname)) between 2 and 20),
  bike_model    text,
  avatar_url    text,
  role          public.user_role   not null default 'member',
  status        public.user_status not null default 'pending',
  points        integer not null default 0 check (points >= 0),
  equipped_title text,
  reject_reason text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists profiles_status_idx on public.profiles (status);
create index if not exists profiles_points_idx on public.profiles (points desc);

-- 1.2 seasons
create table if not exists public.seasons (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  start_date  date not null,
  end_date    date not null,
  is_current  boolean not null default false,
  cover_url   text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint seasons_period_check check (end_date >= start_date)
);
create unique index if not exists seasons_only_one_current
  on public.seasons ((is_current)) where is_current;

-- 1.3 stamps (도감 스탬프)
create table if not exists public.stamps (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  description text,
  icon        text not null default '🏍️',
  rarity      text not null default 'common' check (rarity in ('common', 'rare', 'epic', 'legendary')),
  season_id   uuid references public.seasons (id) on delete set null,
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now()
);

-- 1.4 quests
create table if not exists public.quests (
  id             uuid primary key default gen_random_uuid(),
  season_id      uuid references public.seasons (id) on delete set null,
  title          text not null,
  description    text,
  type           public.quest_type   not null default 'visit',
  status         public.quest_status not null default 'upcoming',
  points         integer not null default 100 check (points between 0 and 100000),
  stamp_id       uuid references public.stamps (id) on delete set null,
  max_submissions integer not null default 1 check (max_submissions between 1 and 100),
  target_count   integer check (target_count is null or target_count > 0),
  is_public      boolean not null default true,
  cover_url      text,
  region         text,
  sub_region     text,
  theme          text,
  location_name  text,
  sort_order     integer not null default 0,
  starts_at      timestamptz,
  ends_at        timestamptz,
  created_by     uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists quests_status_idx on public.quests (status, type);
create index if not exists quests_season_idx on public.quests (season_id);

-- 1.5 submissions (사진 인증 제출)
create table if not exists public.submissions (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  quest_id      uuid not null references public.quests (id) on delete cascade,
  image_path    text not null,
  memo          text,
  status        public.submission_status not null default 'pending',
  reject_reason text,
  like_count    integer not null default 0,
  reviewed_by   uuid references public.profiles (id) on delete set null,
  reviewed_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists submissions_user_idx on public.submissions (user_id, created_at desc);
create index if not exists submissions_status_idx on public.submissions (status, created_at desc);

-- 같은 퀘스트에 '대기/승인' 제출물은 하나만 (중복 보상 원천 차단)
create unique index if not exists submissions_one_active_per_quest
  on public.submissions (user_id, quest_id) where status in ('pending', 'approved');

-- 1.6 user_stamps (획득한 스탬프 · 중복 획득 불가)
create table if not exists public.user_stamps (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  stamp_id      uuid not null references public.stamps (id) on delete cascade,
  quest_id      uuid references public.quests (id) on delete set null,
  submission_id uuid references public.submissions (id) on delete set null,
  acquired_at   timestamptz not null default now(),
  unique (user_id, stamp_id)
);
create index if not exists user_stamps_user_idx on public.user_stamps (user_id, acquired_at desc);

-- 1.7 achievements / user_achievements
create table if not exists public.achievements (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique,
  title          text not null,
  description    text,
  icon           text not null default '🏅',
  condition_type text not null default 'stamps' check (condition_type in ('stamps', 'points', 'quests')),
  threshold      integer not null default 1 check (threshold > 0),
  points_reward  integer not null default 0 check (points_reward >= 0),
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now()
);

create table if not exists public.user_achievements (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references public.profiles (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id) on delete cascade,
  awarded_at     timestamptz not null default now(),
  unique (user_id, achievement_id)
);

-- 1.8 point_logs
create table if not exists public.point_logs (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles (id) on delete cascade,
  type          public.point_log_type not null,
  amount        integer not null,
  balance_after integer,
  reason        text,
  quest_id      uuid references public.quests (id) on delete set null,
  submission_id uuid references public.submissions (id) on delete set null,
  season_id     uuid references public.seasons (id) on delete set null,
  created_by    uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists point_logs_user_idx on public.point_logs (user_id, created_at desc);
create index if not exists point_logs_season_idx on public.point_logs (season_id);

-- 중복 지급/중복 회수 차단 (DB 레벨 최종 방어선)
create unique index if not exists point_logs_one_earn_per_submission
  on public.point_logs (submission_id) where type = 'earn' and submission_id is not null;
create unique index if not exists point_logs_one_revoke_per_submission
  on public.point_logs (submission_id) where type = 'revoke' and submission_id is not null;
create unique index if not exists point_logs_one_auto_per_quest
  on public.point_logs (user_id, quest_id) where type = 'earn' and submission_id is null and quest_id is not null;

-- 1.9 notices
create table if not exists public.notices (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  content    text not null,
  is_pinned  boolean not null default false,
  author_id  uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists notices_pinned_idx on public.notices (is_pinned desc, created_at desc);

-- 1.10 admin_logs
create table if not exists public.admin_logs (
  id                    uuid primary key default gen_random_uuid(),
  actor_id              uuid references public.profiles (id) on delete set null,
  action                text not null,
  target_user_id        uuid references public.profiles (id) on delete set null,
  target_submission_id  uuid references public.submissions (id) on delete set null,
  detail                jsonb not null default '{}'::jsonb,
  created_at            timestamptz not null default now()
);
create index if not exists admin_logs_created_idx on public.admin_logs (created_at desc);

-- 1.11 notifications
create table if not exists public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       public.notification_type not null default 'system',
  title      text not null,
  body       text,
  link       text,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, read_at, created_at desc);

-- ---------------------------------------------------------------------------
-- 2. 공통 함수 / 트리거
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_seasons_updated on public.seasons;
create trigger trg_seasons_updated before update on public.seasons
  for each row execute function public.set_updated_at();

drop trigger if exists trg_quests_updated on public.quests;
create trigger trg_quests_updated before update on public.quests
  for each row execute function public.set_updated_at();

drop trigger if exists trg_submissions_updated on public.submissions;
create trigger trg_submissions_updated before update on public.submissions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_notices_updated on public.notices;
create trigger trg_notices_updated before update on public.notices
  for each row execute function public.set_updated_at();

-- 2.1 권한 판별 헬퍼 (SECURITY DEFINER → profiles RLS 재귀 없음)
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select p.role::text from public.profiles p where p.id = auth.uid()), 'guest')
$$;

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'super_admin')
      and p.status = 'approved'
  )
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role = 'super_admin'
      and p.status = 'approved'
  )
$$;

create or replace function public.is_approved()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.status = 'approved'
  )
$$;

-- 퀘스트 제출 가능 여부 (진행 중 + 기간 내 + 제출 한도)
create or replace function public.quest_accepts_submission(p_quest_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.quests q
    where q.id = p_quest_id
      and q.status = 'active'
      and (q.starts_at is null or q.starts_at <= now())
      and (q.ends_at   is null or q.ends_at   >= now())
      and (
        select count(*) from public.submissions s
        where s.user_id = auth.uid()
          and s.quest_id = q.id
          and s.status in ('pending', 'approved')
      ) < q.max_submissions
  )
$$;

-- 아이디 중복 확인 (회원가입 전, anon 호출 가능)
create or replace function public.is_username_available(p_username text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (
    select 1 from public.profiles p where p.username = lower(btrim(p_username))
  )
$$;

-- 2.2 프로필 민감 컬럼 보호 (role/status/points 는 RPC 로만 변경)
create or replace function public.guard_profile_sensitive_columns()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role
      or new.status is distinct from old.status
      or new.points is distinct from old.points) then
    if not public.is_admin()
       and coalesce(current_setting('ridequest.system', true), 'off') <> 'on' then
      raise exception '권한/상태/포인트는 관리자만 변경할 수 있습니다.'
        using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_guard on public.profiles;
create trigger trg_profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_sensitive_columns();

-- 2.3 auth.users → profiles 자동 생성
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_username text;
  v_nickname text;
  v_bike     text;
begin
  v_username := lower(btrim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if v_username = '' or v_username !~ '^[a-z0-9_]{3,20}$' then
    v_username := 'rider_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  v_nickname := btrim(coalesce(new.raw_user_meta_data ->> 'nickname', ''));
  if char_length(v_nickname) < 2 then
    v_nickname := v_username;
  end if;

  v_bike := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'bike_model', '')), '');

  insert into public.profiles (id, username, nickname, bike_model, role, status)
  values (new.id, v_username, left(v_nickname, 20), v_bike, 'member', 'pending')
  on conflict (id) do nothing;

  insert into public.notifications (user_id, type, title, body, link)
  select p.id, 'system', '새 회원 가입 신청',
         v_nickname || ' 님이 가입 승인을 기다리고 있습니다.', '/admin'
  from public.profiles p
  where p.role in ('admin', 'super_admin');

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 3. RLS
-- ---------------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.seasons           enable row level security;
alter table public.stamps            enable row level security;
alter table public.quests            enable row level security;
alter table public.submissions       enable row level security;
alter table public.user_stamps       enable row level security;
alter table public.achievements      enable row level security;
alter table public.user_achievements enable row level security;
alter table public.point_logs        enable row level security;
alter table public.notices           enable row level security;
alter table public.admin_logs        enable row level security;
alter table public.notifications     enable row level security;

-- 3.1 profiles --------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
using (
  id = auth.uid()
  or public.is_admin()
  or (public.is_approved() and status = 'approved')
);

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles for insert to authenticated
with check (
  id = auth.uid()
  and role = 'member'
  and status = 'pending'
  and points = 0
);

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- 회원은 nickname / bike_model / avatar_url 만 수정 가능 (컬럼 권한으로 강제)
revoke update on public.profiles from authenticated;
grant  update (nickname, bike_model, avatar_url) on public.profiles to authenticated;

-- 3.2 seasons ---------------------------------------------------------
drop policy if exists seasons_select on public.seasons;
create policy seasons_select on public.seasons for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists seasons_admin_all on public.seasons;
create policy seasons_admin_all on public.seasons for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 3.3 stamps ----------------------------------------------------------
drop policy if exists stamps_select on public.stamps;
create policy stamps_select on public.stamps for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists stamps_admin_all on public.stamps;
create policy stamps_admin_all on public.stamps for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 3.4 quests ----------------------------------------------------------
drop policy if exists quests_select on public.quests;
create policy quests_select on public.quests for select to authenticated
using ((public.is_approved() and is_public) or public.is_admin());

drop policy if exists quests_admin_all on public.quests;
create policy quests_admin_all on public.quests for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 3.5 submissions -----------------------------------------------------
drop policy if exists submissions_select on public.submissions;
create policy submissions_select on public.submissions for select to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists submissions_insert on public.submissions;
create policy submissions_insert on public.submissions for insert to authenticated
with check (
  user_id = auth.uid()
  and status = 'pending'
  and public.is_approved()
  and public.quest_accepts_submission(quest_id)
);

drop policy if exists submissions_delete_own_pending on public.submissions;
create policy submissions_delete_own_pending on public.submissions for delete to authenticated
using (user_id = auth.uid() and status = 'pending');

-- 3.6 user_stamps -----------------------------------------------------
drop policy if exists user_stamps_select on public.user_stamps;
create policy user_stamps_select on public.user_stamps for select to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 3.7 achievements ----------------------------------------------------
drop policy if exists achievements_select on public.achievements;
create policy achievements_select on public.achievements for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists achievements_admin_all on public.achievements;
create policy achievements_admin_all on public.achievements for all to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists user_achievements_select on public.user_achievements;
create policy user_achievements_select on public.user_achievements for select to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 3.8 point_logs ------------------------------------------------------
drop policy if exists point_logs_select on public.point_logs;
create policy point_logs_select on public.point_logs for select to authenticated
using (user_id = auth.uid() or public.is_admin());

-- 3.9 notices ---------------------------------------------------------
drop policy if exists notices_select on public.notices;
create policy notices_select on public.notices for select to authenticated
using (public.is_approved() or public.is_admin());

drop policy if exists notices_admin_all on public.notices;
create policy notices_admin_all on public.notices for all to authenticated
using (public.is_admin()) with check (public.is_admin());

-- 3.10 admin_logs -----------------------------------------------------
drop policy if exists admin_logs_select on public.admin_logs;
create policy admin_logs_select on public.admin_logs for select to authenticated
using (public.is_admin());

-- 3.11 notifications --------------------------------------------------
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
using (user_id = auth.uid() or public.is_admin());

-- ---------------------------------------------------------------------------
-- 4. STORAGE (사진 인증 버킷 / 프로필 사진 버킷)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('quest-proofs', 'quest-proofs', false, 8388608,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = 8388608,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 2097152,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists quest_proofs_select on storage.objects;
create policy quest_proofs_select on storage.objects for select to authenticated
using (
  bucket_id = 'quest-proofs'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);

drop policy if exists quest_proofs_insert on storage.objects;
create policy quest_proofs_insert on storage.objects for insert to authenticated
with check (
  bucket_id = 'quest-proofs'
  and public.is_approved()
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists quest_proofs_delete on storage.objects;
create policy quest_proofs_delete on storage.objects for delete to authenticated
using (
  bucket_id = 'quest-proofs'
  and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin())
);

drop policy if exists avatars_public_read on storage.objects;
create policy avatars_public_read on storage.objects for select
using (bucket_id = 'avatars');

drop policy if exists avatars_insert_own on storage.objects;
create policy avatars_insert_own on storage.objects for insert to authenticated
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists avatars_update_own on storage.objects;
create policy avatars_update_own on storage.objects for update to authenticated
using (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'avatars'
  and (storage.foldername(name))[1] = auth.uid()::text
);

-- ---------------------------------------------------------------------------
-- 5. 업적 / 자동 퀘스트 지급
-- ---------------------------------------------------------------------------
create or replace function public.grant_achievements(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r         record;
  v_value   integer;
  v_count   integer := 0;
begin
  perform set_config('ridequest.system', 'on', true);

  for r in
    select a.* from public.achievements a
    where not exists (
      select 1 from public.user_achievements ua
      where ua.user_id = p_user_id and ua.achievement_id = a.id
    )
    order by a.sort_order, a.threshold
  loop
    if r.condition_type = 'stamps' then
      select count(*) into v_value from public.user_stamps where user_id = p_user_id;
    elsif r.condition_type = 'points' then
      select points into v_value from public.profiles where id = p_user_id;
    else
      select count(*) into v_value from public.submissions
       where user_id = p_user_id and status = 'approved';
    end if;

    if coalesce(v_value, 0) >= r.threshold then
      insert into public.user_achievements (user_id, achievement_id)
      values (p_user_id, r.id)
      on conflict (user_id, achievement_id) do nothing;

      if found then
        -- 업적은 배지만 지급합니다 (포인트 지급 없음)
        insert into public.notifications (user_id, type, title, body, link)
        values (p_user_id, 'achievement', '업적 달성 ' || r.icon,
                r.title || ' 업적을 달성했습니다.', '/achievements');

        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end $$;

-- completion(스탬프 완성) / cumulative(누적 방문) 퀘스트 자동 달성
create or replace function public.grant_auto_quests(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r         record;
  v_value   integer;
  v_target  integer;
  v_balance integer;
  v_count   integer := 0;
begin
  perform set_config('ridequest.system', 'on', true);

  for r in
    select q.* from public.quests q
    where q.status = 'active'
      and q.type in ('completion', 'cumulative')
      and not exists (
        select 1 from public.point_logs pl
        where pl.user_id = p_user_id and pl.quest_id = q.id
      )
    order by q.sort_order
  loop
    if r.type = 'cumulative' then
      v_target := coalesce(r.target_count, 1);
      select count(*) into v_value
      from public.submissions s
      join public.quests q2 on q2.id = s.quest_id
      where s.user_id = p_user_id
        and s.status = 'approved'
        and (r.season_id is null or q2.season_id = r.season_id);
    else
      select count(*) into v_value
      from public.user_stamps us
      join public.stamps st on st.id = us.stamp_id
      where us.user_id = p_user_id
        and (r.season_id is null or st.season_id = r.season_id);

      select count(*) into v_target
      from public.stamps st
      where (r.season_id is null or st.season_id = r.season_id);
    end if;

    if coalesce(v_target, 0) > 0 and coalesce(v_value, 0) >= v_target then
      select points into v_balance from public.profiles where id = p_user_id;

      insert into public.point_logs (user_id, type, amount, balance_after, reason, quest_id, season_id)
      values (p_user_id, 'earn', coalesce(r.points, 0), v_balance,
              '자동 달성: ' || r.title, r.id, r.season_id)
      on conflict do nothing;

      if found then
        if coalesce(r.points, 0) > 0 then
          update public.profiles
             set points = points + r.points
           where id = p_user_id
          returning points into v_balance;

          update public.point_logs
             set balance_after = v_balance
           where user_id = p_user_id and quest_id = r.id
             and type = 'earn' and submission_id is null;
        end if;

        insert into public.notifications (user_id, type, title, body, link)
        values (p_user_id, 'quest_completed', '퀘스트 자동 달성 🏁',
                r.title || ' 퀘스트를 달성했습니다.', '/quests/' || r.id);

        v_count := v_count + 1;
      end if;
    end if;
  end loop;

  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- 6. 관리자 RPC · 사진 검수 (원자적 처리)
-- ---------------------------------------------------------------------------

-- 6.1 승인: 포인트 + 스탬프 지급, 이력/알림 기록 (중복 지급 불가)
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

-- 6.2 반려: 사유 필수, 포인트/스탬프 변화 없음
create or replace function public.reject_submission(p_submission_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub   public.submissions;
  v_quest public.quests;
  v_actor uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then
    raise exception '관리자만 반려할 수 있습니다.' using errcode = '42501';
  end if;
  if char_length(v_reason) < 2 then
    raise exception '반려 사유를 2자 이상 입력해 주세요.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id for update;
  if not found then
    raise exception '제출물을 찾을 수 없습니다.';
  end if;
  if v_sub.status <> 'pending' then
    raise exception '이미 처리된 제출물입니다. (현재 상태: %)', v_sub.status;
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;

  update public.submissions
     set status = 'rejected',
         reject_reason = v_reason,
         reviewed_by = v_actor,
         reviewed_at = now()
   where id = v_sub.id;

  insert into public.notifications (user_id, type, title, body, link)
  values (v_sub.user_id, 'submission_rejected', '사진 인증이 반려되었습니다',
          coalesce(v_quest.title, '퀘스트') || ' · 사유: ' || v_reason, '/quests/' || v_sub.quest_id);

  insert into public.admin_logs (actor_id, action, target_user_id, target_submission_id, detail)
  values (v_actor, 'reject_submission', v_sub.user_id, v_sub.id,
          jsonb_build_object('reason', v_reason, 'quest', v_quest.title));

  return jsonb_build_object('success', true, 'submission_id', v_sub.id, 'reason', v_reason);
end $$;

-- 6.3 승인 취소: 지급된 포인트·스탬프 정확히 회수 + 이력
create or replace function public.revoke_submission(p_submission_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub     public.submissions;
  v_quest   public.quests;
  v_earned  integer := 0;
  v_balance integer := 0;
  v_stamp   integer := 0;
  v_actor   uuid := auth.uid();
  v_reason  text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then
    raise exception '관리자만 승인을 취소할 수 있습니다.' using errcode = '42501';
  end if;

  -- role/status/points 보호 트리거를 통과시키는 내부 플래그
  perform set_config('ridequest.system', 'on', true);

  select * into v_sub from public.submissions where id = p_submission_id for update;
  if not found then
    raise exception '제출물을 찾을 수 없습니다.';
  end if;

  -- 이미 취소된 건: 오류 대신 결과를 돌려줍니다(화면에서 "이미 취소됨" 안내)
  if v_sub.status = 'revoked' then
    select points into v_balance from public.profiles where id = v_sub.user_id;
    return jsonb_build_object(
      'success', true,
      'already_revoked', true,
      'submission_id', v_sub.id,
      'points_revoked', 0,
      'balance', coalesce(v_balance, 0)
    );
  end if;

  if v_sub.status <> 'approved' then
    raise exception '승인된 제출물만 취소할 수 있습니다. (현재 상태: %)', v_sub.status;
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;

  -- 회수할 포인트 = 이 제출물로 실제 지급된 포인트(지급 + 점수 조정)의 합
  select coalesce(sum(amount), 0)::int into v_earned
  from public.point_logs
  where submission_id = v_sub.id and type in ('earn', 'adjust');

  update public.submissions
     set status = 'revoked',
         reject_reason = nullif(v_reason, ''),
         reviewed_by = v_actor,
         reviewed_at = now()
   where id = v_sub.id;

  -- 이 제출물로 받은 스탬프만 제거
  delete from public.user_stamps where submission_id = v_sub.id;
  get diagnostics v_stamp = row_count;

  if v_earned > 0 then
    update public.profiles
       set points = greatest(0, points - v_earned)
     where id = v_sub.user_id
    returning points into v_balance;

    insert into public.point_logs
      (user_id, type, amount, balance_after, reason, quest_id, submission_id, season_id, created_by)
    values
      (v_sub.user_id, 'revoke', -v_earned, v_balance,
       '승인 취소: ' || coalesce(v_quest.title, '퀘스트')
         || case when v_reason <> '' then ' · ' || v_reason else '' end,
       v_sub.quest_id, v_sub.id, v_quest.season_id, v_actor)
    on conflict do nothing;
  else
    select points into v_balance from public.profiles where id = v_sub.user_id;
  end if;

  insert into public.notifications (user_id, type, title, body, link)
  values (v_sub.user_id, 'submission_revoked', '승인이 취소되었습니다',
          coalesce(v_quest.title, '퀘스트') || ' · 회수 포인트: ' || v_earned || 'P'
            || case when v_reason <> '' then ' · 사유: ' || v_reason else '' end,
          '/mypage');

  insert into public.admin_logs (actor_id, action, target_user_id, target_submission_id, detail)
  values (v_actor, 'revoke_submission', v_sub.user_id, v_sub.id,
          jsonb_build_object('points_revoked', v_earned, 'reason', v_reason,
                             'quest', v_quest.title, 'stamps_removed', v_stamp));

  return jsonb_build_object(
    'success', true,
    'already_revoked', false,
    'submission_id', v_sub.id,
    'points_revoked', v_earned,
    'stamps_removed', v_stamp,
    'balance', coalesce(v_balance, 0)
  );
end $$;

-- 6.5 배포된 퀘스트의 점수 수정 + 승인 회원 포인트 일괄 조정(관리자)
create or replace function public.update_quest_points(
  p_quest_id  uuid,
  p_new_points integer,
  p_reason    text default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_quest   public.quests;
  v_old     integer := 0;
  v_delta   integer := 0;
  v_actor   uuid := auth.uid();
  v_reason  text := btrim(coalesce(p_reason, ''));
  r         record;
  v_balance integer := 0;
  v_applied integer := 0;
  v_members integer := 0;
  v_total   integer := 0;
begin
  if not public.is_admin() then
    raise exception '관리자만 퀘스트 점수를 수정할 수 있습니다.' using errcode = '42501';
  end if;
  if p_new_points is null or p_new_points < 0 or p_new_points > 100000 then
    raise exception '퀘스트 점수는 0 ~ 100000 사이로 입력해 주세요.';
  end if;

  perform set_config('ridequest.system', 'on', true);

  select * into v_quest from public.quests where id = p_quest_id for update;
  if not found then
    raise exception '퀘스트를 찾을 수 없습니다.';
  end if;

  v_old := coalesce(v_quest.points, 0);
  if v_old = p_new_points then
    return jsonb_build_object(
      'success', true, 'changed', false,
      'quest_id', v_quest.id, 'old_points', v_old, 'new_points', p_new_points,
      'delta', 0, 'members', 0, 'total_applied', 0);
  end if;

  v_delta := p_new_points - v_old;

  update public.quests set points = p_new_points where id = v_quest.id;

  -- 이 퀘스트로 승인받은 회원 전원의 포인트를 차액만큼 조정
  for r in
    select s.user_id, s.id as submission_id
    from public.submissions s
    where s.quest_id = v_quest.id
      and s.status = 'approved'
    order by s.created_at
  loop
    select points into v_balance from public.profiles where id = r.user_id for update;
    v_balance := coalesce(v_balance, 0);
    v_applied := greatest(0, v_balance + v_delta) - v_balance;

    if v_applied <> 0 then
      update public.profiles
         set points = v_balance + v_applied
       where id = r.user_id
      returning points into v_balance;

      insert into public.point_logs
        (user_id, type, amount, balance_after, reason, quest_id, submission_id, season_id, created_by)
      values
        (r.user_id, 'adjust', v_applied, v_balance,
         '퀘스트 점수 변경: ' || v_quest.title || ' (' || v_old || '→' || p_new_points || 'P)'
           || case when v_reason <> '' then ' · ' || v_reason else '' end,
         v_quest.id, r.submission_id, v_quest.season_id, v_actor);

      insert into public.notifications (user_id, type, title, body, link)
      values (r.user_id, 'system', '퀘스트 점수가 변경되었습니다',
              v_quest.title || ' 점수가 ' || v_old || 'P → ' || p_new_points || 'P 로 조정되어 '
                || '회원님 포인트가 ' || case when v_applied > 0 then '+' else '' end
                || v_applied || 'P 변동되었습니다.',
              '/quests/' || v_quest.id);

      v_members := v_members + 1;
      v_total   := v_total + v_applied;
    end if;
  end loop;

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'update_quest_points', null,
          jsonb_build_object(
            'quest_id', v_quest.id, 'quest', v_quest.title,
            'old_points', v_old, 'new_points', p_new_points, 'delta', v_delta,
            'affected_members', v_members, 'total_applied', v_total,
            'reason', v_reason));

  return jsonb_build_object(
    'success', true, 'changed', true,
    'quest_id', v_quest.id, 'quest', v_quest.title,
    'old_points', v_old, 'new_points', p_new_points, 'delta', v_delta,
    'members', v_members, 'total_applied', v_total);
end $$;

-- 6.4 반려된 제출물 재제출 (본인만, 반려 상태에서만)
create or replace function public.resubmit_submission(p_submission_id uuid, p_image_path text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub   public.submissions;
  v_quest public.quests;
begin
  if not public.is_approved() then
    raise exception '승인된 회원만 제출할 수 있습니다.' using errcode = '42501';
  end if;
  if coalesce(btrim(p_image_path), '') = '' then
    raise exception '사진 경로가 필요합니다.';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id for update;
  if not found then
    raise exception '제출물을 찾을 수 없습니다.';
  end if;
  if v_sub.user_id <> auth.uid() then
    raise exception '본인의 제출물만 재제출할 수 있습니다.' using errcode = '42501';
  end if;
  if v_sub.status <> 'rejected' then
    raise exception '반려된 제출물만 재제출할 수 있습니다.';
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;
  if v_quest.status <> 'active' then
    raise exception '진행 중인 퀘스트가 아니어서 재제출할 수 없습니다.';
  end if;

  update public.submissions
     set image_path = p_image_path,
         status = 'pending',
         reject_reason = null,
         reviewed_by = null,
         reviewed_at = null
   where id = v_sub.id;

  return jsonb_build_object('success', true, 'submission_id', v_sub.id);
end $$;

-- 6.5 회원 가입 승인 / 거절 / 상태·역할 변경
create or replace function public.approve_member(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_actor   uuid := auth.uid();
begin
  if not public.is_admin() then
    raise exception '관리자만 승인할 수 있습니다.' using errcode = '42501';
  end if;

  perform set_config('ridequest.system', 'on', true);

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  update public.profiles
     set status = 'approved', reject_reason = null
   where id = p_user_id
  returning * into v_profile;

  insert into public.notifications (user_id, type, title, body, link)
  values (p_user_id, 'member_approved', '가입이 승인되었습니다 🏍️',
          '이제 RIDE QUEST의 모든 퀘스트에 참여할 수 있습니다.', '/');

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'approve_member', p_user_id,
          jsonb_build_object('nickname', v_profile.nickname));

  return jsonb_build_object('success', true, 'user_id', p_user_id);
end $$;

create or replace function public.reject_member(p_user_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_profile public.profiles;
  v_actor   uuid := auth.uid();
  v_reason  text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then
    raise exception '관리자만 거절할 수 있습니다.' using errcode = '42501';
  end if;
  if char_length(v_reason) < 2 then
    raise exception '거절 사유를 2자 이상 입력해 주세요.';
  end if;

  perform set_config('ridequest.system', 'on', true);

  select * into v_profile from public.profiles where id = p_user_id for update;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  update public.profiles
     set status = 'rejected', reject_reason = v_reason
   where id = p_user_id
  returning * into v_profile;

  insert into public.notifications (user_id, type, title, body, link)
  values (p_user_id, 'member_rejected', '가입 신청이 거절되었습니다',
          '사유: ' || v_reason, '/auth');

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'reject_member', p_user_id,
          jsonb_build_object('nickname', v_profile.nickname, 'reason', v_reason));

  return jsonb_build_object('success', true, 'user_id', p_user_id);
end $$;

create or replace function public.set_member_status(p_user_id uuid, p_status text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_admin() then
    raise exception '관리자만 변경할 수 있습니다.' using errcode = '42501';
  end if;
  if p_status not in ('pending', 'approved', 'rejected', 'suspended') then
    raise exception '올바르지 않은 상태값입니다: %', p_status;
  end if;
  if p_user_id = v_actor then
    raise exception '본인 상태는 변경할 수 없습니다.';
  end if;

  perform set_config('ridequest.system', 'on', true);

  update public.profiles set status = p_status::public.user_status where id = p_user_id;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'set_member_status', p_user_id, jsonb_build_object('status', p_status));

  return jsonb_build_object('success', true);
end $$;

create or replace function public.set_member_role(p_user_id uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
begin
  if not public.is_super_admin() then
    raise exception '최고 관리자만 역할을 변경할 수 있습니다.' using errcode = '42501';
  end if;
  if p_role not in ('member', 'admin', 'super_admin') then
    raise exception '올바르지 않은 역할입니다: %', p_role;
  end if;
  if p_user_id = v_actor then
    raise exception '본인 역할은 변경할 수 없습니다.';
  end if;

  perform set_config('ridequest.system', 'on', true);

  update public.profiles set role = p_role::public.user_role where id = p_user_id;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  insert into public.admin_logs (actor_id, action, target_user_id, detail)
  values (v_actor, 'set_member_role', p_user_id, jsonb_build_object('role', p_role));

  return jsonb_build_object('success', true);
end $$;

-- 6.6 알림 읽음 처리
create or replace function public.mark_notifications_read(p_ids uuid[] default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_count integer;
begin
  update public.notifications
     set read_at = now()
   where user_id = auth.uid()
     and read_at is null
     and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- 6.7 랭킹 (전체 누적 / 시즌별)
create or replace function public.get_ranking(p_season_id uuid default null)
returns table (
  rank_no     bigint,
  user_id     uuid,
  nickname    text,
  avatar_url  text,
  bike_model  text,
  points      bigint,
  stamp_count bigint,
  quest_count bigint
) language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_approved() or public.is_admin()) then
    raise exception '승인된 회원만 랭킹을 볼 수 있습니다.' using errcode = '42501';
  end if;

  return query
  with base as (
    select
      p.id,
      p.nickname,
      p.avatar_url,
      p.bike_model,
      p.created_at,
      case
        when p_season_id is null then p.points::bigint
        else coalesce((
          select sum(pl.amount) from public.point_logs pl
          where pl.user_id = p.id and pl.season_id = p_season_id
        ), 0)::bigint
      end as pts,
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
  )
  select
    row_number() over (order by b.pts desc, b.stamp_cnt desc, b.created_at asc),
    b.id, b.nickname, b.avatar_url, b.bike_model, b.pts, b.stamp_cnt, b.quest_cnt
  from base b
  order by b.pts desc, b.stamp_cnt desc, b.created_at asc
  limit 200;
end $$;

-- ---------------------------------------------------------------------------
-- 7. 실행 권한
-- ---------------------------------------------------------------------------
revoke all on function public.grant_achievements(uuid) from public, anon;
revoke all on function public.grant_auto_quests(uuid) from public, anon;
revoke all on function public.approve_submission(uuid) from public, anon;
revoke all on function public.reject_submission(uuid, text) from public, anon;
revoke all on function public.revoke_submission(uuid, text) from public, anon;
revoke all on function public.resubmit_submission(uuid, text) from public, anon;
revoke all on function public.approve_member(uuid) from public, anon;
revoke all on function public.reject_member(uuid, text) from public, anon;
revoke all on function public.set_member_status(uuid, text) from public, anon;
revoke all on function public.set_member_role(uuid, text) from public, anon;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
revoke all on function public.get_ranking(uuid) from public, anon;
revoke all on function public.quest_accepts_submission(uuid) from public, anon;
revoke all on function public.current_role_name() from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.is_super_admin() from public, anon;
revoke all on function public.is_approved() from public, anon;

grant execute on function public.grant_achievements(uuid)      to authenticated;
grant execute on function public.grant_auto_quests(uuid)       to authenticated;
grant execute on function public.approve_submission(uuid)      to authenticated;
grant execute on function public.reject_submission(uuid, text) to authenticated;
grant execute on function public.revoke_submission(uuid, text) to authenticated;
grant execute on function public.update_quest_points(uuid, integer, text) to authenticated;
grant execute on function public.resubmit_submission(uuid, text) to authenticated;
grant execute on function public.approve_member(uuid)          to authenticated;
grant execute on function public.reject_member(uuid, text)     to authenticated;
grant execute on function public.set_member_status(uuid, text) to authenticated;
grant execute on function public.set_member_role(uuid, text)   to authenticated;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;
grant execute on function public.get_ranking(uuid)             to authenticated;
grant execute on function public.quest_accepts_submission(uuid) to authenticated;

-- RLS 정책이 호출하는 판별 함수 (정책은 요청자 권한으로 실행되므로 EXECUTE 필수)
grant execute on function public.is_admin()        to authenticated;
grant execute on function public.is_super_admin()  to authenticated;
grant execute on function public.is_approved()     to authenticated;
grant execute on function public.current_role_name() to authenticated;

-- 로그인 전 회원가입 화면에서도 아이디 중복 확인 가능
grant execute on function public.is_username_available(text) to anon, authenticated;

-- 테이블 접근 권한 (RLS 정책으로 행 단위 제어)
grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.profiles to authenticated;
grant update (nickname, bike_model, avatar_url) on public.profiles to authenticated;
grant select, insert, update, delete on
  public.seasons,
  public.quests,
  public.stamps,
  public.user_stamps,
  public.achievements,
  public.user_achievements,
  public.submissions,
  public.point_logs,
  public.notices,
  public.admin_logs,
  public.notifications
to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Realtime (관리자 검수함 실시간 갱신)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.submissions;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.notifications;
    exception when duplicate_object then null;
    end;
  end if;
end $$;

-- ============================================================================
-- 끝. 다음 단계:
--   1) supabase/seed.sql (선택) 실행 → 샘플 시즌/스탬프/퀘스트
--   2) 본인 계정으로 가입 후 아래 SQL 로 최고 관리자 지정
--      update public.profiles set role = 'super_admin', status = 'approved'
--       where username = '본인아이디';
-- ============================================================================
