-- ============================================================================
--  Team Yuja · RIDE QUEST · v1.2.0 마이그레이션 (2026-12-06)
--  대상: schema.sql + migration_v2.sql (+ ride-quest-fix-patch.sql v1.1.x) 실행한 DB
--  실행: Supabase Dashboard → SQL Editor → New query → 전체 붙여넣기 → Run
--  여러 번 실행해도 안전합니다. 기존 회원/퀘스트/제출/포인트 데이터는 지우지 않습니다.
--
--  v1.2.0 에서 추가되는 것
--   2번  지역·테마 필터        → quests.region / sub_region / theme / location_name
--   1번  인증샷 갤러리·좋아요  → submission_likes, submissions.like_count, get_quest_gallery, toggle_submission_like
--   5번  반려 후 바로 재제출    → reject_submission 알림 링크에 ?resubmit=1
--   7번  라이벌 추격 알림      → rivals, rival_alerts, toggle_rival, get_rivals, check_rival_chase(자동 트리거)
--   9번  닉네임 칭호 장착      → profiles.equipped_title, get_available_titles, set_equipped_title
--   14번 @닉네임 태그·대댓글  → post_comments.parent_id, 멘션/답글 알림
--   17번 부관리자(스태프)      → user_role 'staff', is_staff(), 검수 전용 권한
--   20번 시즌 결산 CSV        → get_season_summary
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. ENUM 확장 (스태프 · 멘션 · 라이벌 알림)
--    ※ 새 enum 값은 이 스크립트 안에서 직접 쓰지 않습니다.
--      (같은 트랜잭션에서 새 값을 사용하면 PostgreSQL 이 거부합니다)
-- ---------------------------------------------------------------------------
alter type public.user_role add value if not exists 'staff';
alter type public.notification_type add value if not exists 'mention';
alter type public.notification_type add value if not exists 'rival_chase';

-- ---------------------------------------------------------------------------
-- 1. 컬럼 추가 — 지역·테마·장소 / 칭호 / 인증샷 좋아요 / 대댓글
-- ---------------------------------------------------------------------------
alter table public.quests add column if not exists region        text;
alter table public.quests add column if not exists sub_region    text;
alter table public.quests add column if not exists theme         text;
alter table public.quests add column if not exists location_name text;

create index if not exists quests_region_idx on public.quests (region, sub_region);
create index if not exists quests_theme_idx  on public.quests (theme);

alter table public.profiles add column if not exists equipped_title text;
alter table public.profiles drop constraint if exists profiles_equipped_title_len;
alter table public.profiles add  constraint profiles_equipped_title_len
  check (equipped_title is null or char_length(btrim(equipped_title)) between 1 and 20);

alter table public.submissions add column if not exists like_count integer not null default 0;

alter table public.post_comments add column if not exists parent_id uuid
  references public.post_comments (id) on delete cascade;
create index if not exists post_comments_parent_idx on public.post_comments (parent_id);

comment on column public.quests.region is '지역 대분류: 부산 / 울산 / 대구 / 경남 / 경북 / 전국/기타';
comment on column public.quests.sub_region is '시군구: 양산시, 해운대구 등';
comment on column public.quests.theme is '테마: 명소·전망 / 맛집·먹거리 / 카페 / 체험·사찰 / 라이딩';
comment on column public.quests.location_name is '지도 검색용 장소 (예: 양산시 통도사)';
comment on column public.profiles.equipped_title is '닉네임 옆에 표시할 칭호 (업적 제목 또는 기본 칭호)';

-- ---------------------------------------------------------------------------
-- 2. 부관리자(스태프) 판별 헬퍼
--    스태프 = 사진 검수함만 사용. 가입 승인·포인트·콘텐츠·업적·설정은 관리자 전용.
-- ---------------------------------------------------------------------------
create or replace function public.is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role::text in ('staff', 'admin', 'super_admin')
      and p.status = 'approved'
  )
$$;

create or replace function public.is_content_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('admin', 'super_admin')
      and p.status = 'approved'
  )
$$;

revoke all on function public.is_staff() from public, anon;
revoke all on function public.is_content_admin() from public, anon;
grant execute on function public.is_staff() to authenticated;
grant execute on function public.is_content_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. 인증샷 좋아요 (1번)
-- ---------------------------------------------------------------------------
create table if not exists public.submission_likes (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  created_at    timestamptz not null default now(),
  unique (submission_id, user_id)
);
create index if not exists submission_likes_sub_idx
  on public.submission_likes (submission_id, created_at desc);

create or replace function public.sync_submission_like_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.submissions
       set like_count = like_count + 1
     where id = new.submission_id;
  elsif tg_op = 'DELETE' then
    update public.submissions
       set like_count = greatest(0, like_count - 1)
     where id = old.submission_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_submission_like_count on public.submission_likes;
create trigger trg_submission_like_count
  after insert or delete on public.submission_likes
  for each row execute function public.sync_submission_like_count();

-- 3.1 퀘스트 인증샷 갤러리 (승인된 인증샷 · 공개 프로필만 · 좋아요 수/내 좋아요 포함)
create or replace function public.get_quest_gallery(
  p_quest_id uuid,
  p_limit    integer default 30
) returns table (
  submission_id  uuid,
  user_id        uuid,
  nickname       text,
  avatar_url     text,
  equipped_title text,
  image_path     text,
  memo           text,
  submitted_at   timestamptz,
  like_count     integer,
  liked_by_me    boolean,
  is_mine        boolean
) language plpgsql stable security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_admin boolean := (public.is_admin() or public.is_staff());
  v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if v_uid is null or not (public.is_approved() or v_admin) then
    raise exception '승인된 회원만 인증샷 갤러리를 볼 수 있습니다.' using errcode = '42501';
  end if;

  return query
  select s.id,
         s.user_id,
         p.nickname,
         p.avatar_url,
         p.equipped_title,
         s.image_path,
         s.memo,
         coalesce(s.reviewed_at, s.created_at),
         s.like_count,
         exists (select 1 from public.submission_likes sl
                  where sl.submission_id = s.id and sl.user_id = v_uid),
         (s.user_id = v_uid)
  from public.submissions s
  join public.profiles p on p.id = s.user_id
  where s.quest_id = p_quest_id
    and s.status = 'approved'
    and (coalesce(p.is_profile_public, true) or s.user_id = v_uid or v_admin)
  order by s.like_count desc, coalesce(s.reviewed_at, s.created_at) desc
  limit v_limit;
end $$;

-- 3.2 좋아요 토글
create or replace function public.toggle_submission_like(p_submission_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid     uuid := auth.uid();
  v_sub     public.submissions;
  v_public  boolean;
  v_liked   boolean;
  v_count   integer;
begin
  if v_uid is null or not public.is_approved() then
    raise exception '승인된 회원만 좋아요를 누를 수 있습니다.' using errcode = '42501';
  end if;

  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then
    raise exception '인증샷을 찾을 수 없습니다.';
  end if;
  if v_sub.status <> 'approved' then
    raise exception '승인된 인증샷에만 좋아요를 누를 수 있습니다.';
  end if;
  if v_sub.user_id = v_uid then
    raise exception '내 인증샷에는 좋아요를 누를 수 없습니다.';
  end if;

  select coalesce(is_profile_public, true) into v_public
  from public.profiles where id = v_sub.user_id;
  if not coalesce(v_public, true) then
    raise exception '비공개 프로필 회원의 인증샷에는 좋아요를 누를 수 없습니다.';
  end if;

  if exists (select 1 from public.submission_likes
             where submission_id = p_submission_id and user_id = v_uid) then
    delete from public.submission_likes
     where submission_id = p_submission_id and user_id = v_uid;
    v_liked := false;
  else
    insert into public.submission_likes (submission_id, user_id)
    values (p_submission_id, v_uid)
    on conflict (submission_id, user_id) do nothing;
    v_liked := true;
  end if;

  select like_count into v_count from public.submissions where id = p_submission_id;

  return jsonb_build_object('success', true, 'submission_id', p_submission_id,
                            'liked', v_liked, 'like_count', coalesce(v_count, 0));
end $$;

-- ---------------------------------------------------------------------------
-- 4. 라이벌 지정 · 추격 알림 (7번)
-- ---------------------------------------------------------------------------
create table if not exists public.rivals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  rival_id   uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, rival_id),
  constraint rivals_not_self check (user_id <> rival_id)
);

create table if not exists public.rival_alerts (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  rival_id   uuid references public.profiles (id) on delete set null,
  kind       text not null default 'chase',
  alert_date date not null default current_date,
  created_at timestamptz not null default now(),
  unique (user_id, rival_id, kind, alert_date)
);

create or replace function public.toggle_rival(p_rival_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_found boolean;
begin
  if v_uid is null or not public.is_approved() then
    raise exception '승인된 회원만 라이벌을 지정할 수 있습니다.' using errcode = '42501';
  end if;
  if p_rival_id is null or p_rival_id = v_uid then
    raise exception '본인은 라이벌로 지정할 수 없습니다.';
  end if;
  if not exists (select 1 from public.profiles where id = p_rival_id and status = 'approved') then
    raise exception '라이벌로 지정할 회원을 찾을 수 없습니다.';
  end if;

  select exists (select 1 from public.rivals
                 where user_id = v_uid and rival_id = p_rival_id) into v_found;

  if v_found then
    delete from public.rivals where user_id = v_uid and rival_id = p_rival_id;
  else
    insert into public.rivals (user_id, rival_id) values (v_uid, p_rival_id)
    on conflict (user_id, rival_id) do nothing;
  end if;

  return jsonb_build_object('success', true, 'rival_id', p_rival_id, 'is_rival', not v_found);
end $$;

create or replace function public.get_rivals()
returns table (
  rival_id    uuid,
  nickname    text,
  avatar_url  text,
  points      bigint,
  rank_no     bigint,
  gap_points  bigint
) language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_approved() then
    raise exception '승인된 회원만 라이벌 목록을 볼 수 있습니다.' using errcode = '42501';
  end if;

  return query
  with ranked as (
    select p.id, p.nickname, p.avatar_url, p.points::bigint as pts,
           rank() over (order by p.points desc, (select count(*) from public.user_stamps us where us.user_id = p.id) desc) as rk
    from public.profiles p
    where p.status = 'approved'
  ), mine as (
    select r.rk, r.pts from ranked r where r.id = v_uid
  )
  select r.id, r.nickname, r.avatar_url, r.pts, r.rk,
         case when m.rk is null then null::bigint else (r.pts - m.pts) end
  from ranked r
  join public.rivals rv on rv.rival_id = r.id and rv.user_id = v_uid
  left join mine m on true
  order by r.rk asc;
end $$;

-- 4.1 추격 알림 생성 (포인트가 바뀔 때마다 profiles 트리거가 호출)
create or replace function public.check_rival_chase(p_user_id uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare
  r            record;
  v_me         record;
  v_above      record;
  v_gap        bigint;
  v_alert      integer := 0;
  v_nick       text;
begin
  if p_user_id is null then
    return 0;
  end if;

  -- 내 순위/바로 위 순위 (승인 회원 · 포인트 → 스탬프 → 가입일 순)
  select * into v_me from (
    select p.id, p.nickname, p.points::bigint as pts,
           row_number() over (order by p.points desc,
                              (select count(*) from public.user_stamps us where us.user_id = p.id) desc,
                              p.created_at asc) as rk
    from public.profiles p where p.status = 'approved'
  ) t where t.id = p_user_id;

  if found then
    select * into v_above from (
      select p.id, p.nickname, p.points::bigint as pts,
             row_number() over (order by p.points desc,
                                (select count(*) from public.user_stamps us where us.user_id = p.id) desc,
                                p.created_at asc) as rk
      from public.profiles p where p.status = 'approved'
    ) t where t.rk = v_me.rk - 1;

    if found then
      v_gap := greatest(0, v_above.pts - v_me.pts);
      -- 10P 이내면 추격 찬스 (하루 한 번만)
      if v_gap <= 10 then
        insert into public.rival_alerts (user_id, rival_id, kind)
        values (p_user_id, v_above.id, 'chase')
        on conflict (user_id, rival_id, kind, alert_date) do nothing;

        if found then
          insert into public.notifications (user_id, type, title, body, link)
          values (p_user_id, 'rival_chase', '추격 찬스! 바로 위 라이벌과 ' || v_gap || 'P 차 🏍️',
                  v_above.nickname || ' 님과 ' || v_gap || 'P 차이입니다. 사진 인증 한 건이면 역전할 수 있어요!',
                  '/ranking');
          v_alert := v_alert + 1;
        end if;
      end if;
    end if;
  end if;

  -- 나를 라이벌로 지정한 회원에게 내 점수 변동 알림
  select nickname into v_nick from public.profiles where id = p_user_id;

  for r in
    select rv.user_id, w.points::bigint as my_pts, p.points::bigint as rival_pts, p.nickname as rival_nick
    from public.rivals rv
    join public.profiles w on w.id = rv.user_id
    join public.profiles p on p.id = rv.rival_id
    where rv.rival_id = p_user_id
      and w.status = 'approved'
  loop
    v_gap := abs(r.my_pts - r.rival_pts);
    if v_gap <= 10 then
      insert into public.rival_alerts (user_id, rival_id, kind)
      values (r.user_id, p_user_id,
              case when r.rival_pts > r.my_pts then 'overtaken' else 'chase' end)
      on conflict (user_id, rival_id, kind, alert_date) do nothing;

      if found then
        insert into public.notifications (user_id, type, title, body, link)
        values (r.user_id, 'rival_chase', '라이벌 소식 🏁',
                case when r.rival_pts > r.my_pts
                     then r.rival_nick || ' 님이 ' || v_gap || 'P 앞서갔습니다. 한 건으로 따라잡을 수 있어요!'
                     else r.rival_nick || ' 님과 ' || v_gap || 'P 차이입니다. 지금 한 번 더 달려볼까요?'
                end,
                '/ranking');
        v_alert := v_alert + 1;
      end if;
    end if;
  end loop;

  return v_alert;
exception when others then
  -- 알림 실패가 포인트 지급 자체를 막지 않도록
  return v_alert;
end $$;

create or replace function public.trg_check_rival_chase()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.points is distinct from old.points then
    perform public.check_rival_chase(new.id);
  end if;
  return new;
end $$;

drop trigger if exists trg_profiles_rival_chase on public.profiles;
create trigger trg_profiles_rival_chase
  after update of points on public.profiles
  for each row execute function public.trg_check_rival_chase();

-- ---------------------------------------------------------------------------
-- 5. 닉네임 칭호 (9번)
-- ---------------------------------------------------------------------------
create or replace function public.default_titles()
returns text[] language sql immutable as $$
  select array['낭만라이더', '유유자적', '바람의 라이더', '새벽의 질주자', '길 위의 철학자', '초보탈출', '주말전사', '묵묵한 라이더'];
$$;

create or replace function public.get_available_titles()
returns table (title text, source text, icon text, awarded_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  return query
  select t.title, 'default'::text, '🏷️'::text, null::timestamptz
  from unnest(public.default_titles()) as t(title)
  union all
  select a.title, 'achievement'::text, a.icon, ua.awarded_at
  from public.user_achievements ua
  join public.achievements a on a.id = ua.achievement_id
  where ua.user_id = v_uid and a.is_active
  order by 2 desc, 1 asc;
end $$;

create or replace function public.set_equipped_title(p_title text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid   uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_ok    boolean := false;
begin
  if v_uid is null or not public.is_approved() then
    raise exception '승인된 회원만 칭호를 장착할 수 있습니다.' using errcode = '42501';
  end if;

  if v_title = '' then
    update public.profiles set equipped_title = null, updated_at = now() where id = v_uid;
    return jsonb_build_object('success', true, 'equipped_title', null);
  end if;

  if char_length(v_title) > 20 then
    raise exception '칭호는 20자 이내로 선택해 주세요.';
  end if;

  if v_title = any (public.default_titles()) then
    v_ok := true;
  else
    select exists (
      select 1 from public.user_achievements ua
      join public.achievements a on a.id = ua.achievement_id
      where ua.user_id = v_uid and a.title = v_title
    ) into v_ok;
  end if;

  if not v_ok then
    raise exception '아직 획득하지 못한 칭호입니다. 업적을 달성하거나 기본 칭호 중에서 골라 주세요.';
  end if;

  update public.profiles set equipped_title = v_title, updated_at = now() where id = v_uid;

  return jsonb_build_object('success', true, 'equipped_title', v_title);
end $$;

-- ---------------------------------------------------------------------------
-- 6. 반려 후 바로 재제출 (5번) — 반려 알림 링크에 ?resubmit=1 추가
-- ---------------------------------------------------------------------------
create or replace function public.reject_submission(p_submission_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_sub   public.submissions;
  v_quest public.quests;
  v_actor uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_staff() then
    raise exception '운영진만 반려할 수 있습니다.' using errcode = '42501';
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
          coalesce(v_quest.title, '퀘스트') || ' · 사유: ' || v_reason
            || ' · 사진만 바꿔 바로 다시 제출할 수 있습니다.',
          '/quests/' || v_sub.quest_id || '?resubmit=1');

  insert into public.admin_logs (actor_id, action, target_user_id, target_submission_id, detail)
  values (v_actor, 'reject_submission', v_sub.user_id, v_sub.id,
          jsonb_build_object('reason', v_reason, 'quest', v_quest.title));

  return jsonb_build_object('success', true, 'submission_id', v_sub.id, 'reason', v_reason);
end $$;

-- ---------------------------------------------------------------------------
-- 7. 승인 — 스태프도 사진 검수(승인) 가능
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
  if not public.is_staff() then
    raise exception '운영진만 승인할 수 있습니다.' using errcode = '42501';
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
-- 8. 역할 변경 — 회원 ↔ 스태프 ↔ 관리자
--    · 관리자(admin)도 스태프 지정/해제 가능
--    · 관리자·최고 관리자 역할 지정은 최고 관리자만
-- ---------------------------------------------------------------------------
create or replace function public.set_member_role(p_user_id uuid, p_role text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_is_super boolean := public.is_super_admin();
begin
  if not (public.is_admin() or v_is_super) then
    raise exception '관리자만 역할을 변경할 수 있습니다.' using errcode = '42501';
  end if;
  if p_role not in ('member', 'staff', 'admin', 'super_admin') then
    raise exception '올바르지 않은 역할입니다: %', p_role;
  end if;
  if p_role in ('admin', 'super_admin') and not v_is_super then
    raise exception '관리자 역할 지정은 최고 관리자만 할 수 있습니다.' using errcode = '42501';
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

  return jsonb_build_object('success', true, 'role', p_role);
end $$;

-- ---------------------------------------------------------------------------
-- 9. 랭킹 v2 — 칭호 · 라이벌 · 바로 위와의 격차 추가
--    (컬럼이 늘어나므로 함수를 지우고 다시 만듭니다. 앱은 이름으로 읽기 때문에 호환)
-- ---------------------------------------------------------------------------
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
  gap_to_above   bigint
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
      )::bigint as quest_cnt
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
         else greatest(0::bigint, r.prev_pts - r.pts) end
  from ranked r
  left join public.monthly_rankings mr
    on mr.user_id = r.id and mr.year_month = v_prev_month
  order by r.pts desc, r.stamp_cnt desc, r.created_at asc
  limit 500;
end $$;

-- ---------------------------------------------------------------------------
-- 10. 회원 프로필 — 칭호 포함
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
      'achievement_count', jsonb_array_length(v_achievements)
    ),
    'achievements', v_achievements,
    'completed_missions', coalesce(v_missions, '[]'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------------
-- 11. 댓글 · 대댓글 · @닉네임 멘션 알림 (14번)
-- ---------------------------------------------------------------------------
create or replace function public.notify_post_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner      uuid;
  v_actor      text;
  v_prev       text;
  v_parent_uid uuid;
  v_parent_nick text;
  v_name       text;
  v_uid        uuid;
begin
  select ap.user_id, coalesce(p.nickname, '라이더')
    into v_owner, v_actor
  from public.activity_posts ap
  left join public.profiles p on p.id = new.user_id
  where ap.id = new.post_id;

  v_prev := left(new.content, 60);

  -- 1) 글 작성자에게 알림 (본인 댓글이면 생략)
  if v_owner is not null and v_owner <> new.user_id then
    insert into public.notifications (user_id, type, title, body, link)
    values (v_owner, 'post_comment', '새 댓글이 달렸습니다 💬',
            v_actor || ' 님: ' || v_prev,
            '/feed#post-' || new.post_id);
  end if;

  -- 2) 답글(대댓글)이면 원 댓글 작성자에게 알림
  if new.parent_id is not null then
    select pc.user_id, coalesce(pr.nickname, '라이더')
      into v_parent_uid, v_parent_nick
    from public.post_comments pc
    left join public.profiles pr on pr.id = pc.user_id
    where pc.id = new.parent_id;

    if v_parent_uid is not null
       and v_parent_uid <> new.user_id
       and v_parent_uid <> coalesce(v_owner, new.user_id) then
      insert into public.notifications (user_id, type, title, body, link)
      values (v_parent_uid, 'post_comment', '답글이 달렸습니다 ↩️',
              v_actor || ' 님이 회원님의 댓글에 답했습니다: ' || v_prev,
              '/feed#post-' || new.post_id);
    end if;
  end if;

  -- 3) @닉네임 멘션 알림
  for v_name in
    select distinct (regexp_matches(new.content, '@([가-힣A-Za-z0-9_]{2,20})', 'g'))[1]
  loop
    select p.id into v_uid
    from public.profiles p
    where p.nickname = v_name and p.status = 'approved'
    limit 1;

    if v_uid is not null
       and v_uid <> new.user_id
       and v_uid <> coalesce(v_owner, new.user_id)
       and v_uid <> coalesce(v_parent_uid, new.user_id) then
      insert into public.notifications (user_id, type, title, body, link)
      values (v_uid, 'mention', '@' || v_name || ' 님이 회원님을 언급했습니다',
              v_actor || ' 님: ' || v_prev,
              '/feed#post-' || new.post_id);
    end if;
  end loop;

  return new;
end $$;

drop trigger if exists trg_post_comment_notify on public.post_comments;
create trigger trg_post_comment_notify after insert on public.post_comments
  for each row execute function public.notify_post_comment();

-- ---------------------------------------------------------------------------
-- 12. 시즌 결산 (20번) — 관리자 CSV 내려받기용 집계
-- ---------------------------------------------------------------------------
create or replace function public.get_season_summary(p_season_id uuid default null)
returns table (
  rank_no       bigint,
  username      text,
  nickname      text,
  equipped_title text,
  bike_model    text,
  points        bigint,
  quest_count   bigint,
  stamp_count   bigint,
  joined_at     timestamptz,
  status        text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_admin() or public.is_super_admin()) then
    raise exception '관리자만 시즌 결산을 내려받을 수 있습니다.' using errcode = '42501';
  end if;

  return query
  with base as (
    select p.id, p.username, p.nickname, p.equipped_title, p.bike_model,
           p.created_at, p.status::text as status,
           case when p_season_id is null then p.points::bigint
                else coalesce((select sum(pl.amount) from public.point_logs pl
                                where pl.user_id = p.id and pl.season_id = p_season_id), 0)::bigint
           end as pts,
           (select count(*) from public.submissions s
             join public.quests q on q.id = s.quest_id
             where s.user_id = p.id and s.status = 'approved'
               and (p_season_id is null or q.season_id = p_season_id))::bigint as quest_cnt,
           (select count(*) from public.user_stamps us
             join public.stamps st on st.id = us.stamp_id
             where us.user_id = p.id
               and (p_season_id is null or st.season_id = p_season_id))::bigint as stamp_cnt
    from public.profiles p
    where p.status = 'approved'
  )
  select (rank() over (order by b.pts desc, b.stamp_cnt desc, b.created_at asc))::bigint,
         b.username, b.nickname, b.equipped_title, b.bike_model, b.pts,
         b.quest_cnt, b.stamp_cnt, b.created_at, b.status
  from base b
  order by b.pts desc, b.stamp_cnt desc, b.created_at asc;
end $$;

-- ---------------------------------------------------------------------------
-- 13. RLS — 스태프 검수 권한 · 인증샷 공개 정책 · 라이벌
-- ---------------------------------------------------------------------------
drop policy if exists submissions_select on public.submissions;
create policy submissions_select on public.submissions for select to authenticated
using (
  user_id = auth.uid()
  or public.is_admin()
  or public.is_staff()
  or (
    status = 'approved'
    and public.is_approved()
    and exists (
      select 1 from public.profiles p
      where p.id = submissions.user_id and coalesce(p.is_profile_public, true)
    )
  )
);

alter table public.submission_likes enable row level security;
alter table public.rivals          enable row level security;
alter table public.rival_alerts    enable row level security;

drop policy if exists submission_likes_select on public.submission_likes;
create policy submission_likes_select on public.submission_likes for select to authenticated
using (public.is_approved() or public.is_admin() or public.is_staff());

drop policy if exists submission_likes_insert_own on public.submission_likes;
create policy submission_likes_insert_own on public.submission_likes for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_approved()
  and exists (
    select 1 from public.submissions s
    join public.profiles p on p.id = s.user_id
    where s.id = submission_id
      and s.status = 'approved'
      and s.user_id <> auth.uid()
      and coalesce(p.is_profile_public, true)
  )
);

drop policy if exists submission_likes_delete_own on public.submission_likes;
create policy submission_likes_delete_own on public.submission_likes for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists rivals_select_own on public.rivals;
create policy rivals_select_own on public.rivals for select to authenticated
using (user_id = auth.uid() or public.is_admin());

drop policy if exists rivals_insert_own on public.rivals;
create policy rivals_insert_own on public.rivals for insert to authenticated
with check (user_id = auth.uid() and public.is_approved());

drop policy if exists rivals_delete_own on public.rivals;
create policy rivals_delete_own on public.rivals for delete to authenticated
using (user_id = auth.uid() or public.is_admin());

-- rival_alerts 는 서버(트리거)만 쓰고 회원에게 노출하지 않습니다 (정책 없음).

-- 13.1 Storage — 스태프 검수 + 승인된 인증샷 갤러리 열람
drop policy if exists quest_proofs_select on storage.objects;
create policy quest_proofs_select on storage.objects for select to authenticated
using (
  bucket_id = 'quest-proofs'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.is_admin()
    or public.is_staff()
    or (
      public.is_approved()
      and exists (
        select 1 from public.submissions s
        join public.profiles p on p.id = s.user_id
        where s.image_path = storage.objects.name
          and s.status = 'approved'
          and coalesce(p.is_profile_public, true)
      )
    )
  )
);

-- ---------------------------------------------------------------------------
-- 14. 실행 권한
-- ---------------------------------------------------------------------------
revoke all on function public.get_quest_gallery(uuid, integer) from public, anon;
revoke all on function public.toggle_submission_like(uuid) from public, anon;
revoke all on function public.toggle_rival(uuid) from public, anon;
revoke all on function public.get_rivals() from public, anon;
revoke all on function public.check_rival_chase(uuid) from public, anon, authenticated;
revoke all on function public.get_available_titles() from public, anon;
revoke all on function public.set_equipped_title(text) from public, anon;
revoke all on function public.get_season_summary(uuid) from public, anon;
revoke all on function public.set_member_role(uuid, text) from public, anon;
revoke all on function public.approve_submission(uuid) from public, anon;
revoke all on function public.reject_submission(uuid, text) from public, anon;
revoke all on function public.get_ranking_v2(uuid) from public, anon;

grant execute on function public.get_quest_gallery(uuid, integer) to authenticated;
grant execute on function public.toggle_submission_like(uuid)       to authenticated;
grant execute on function public.toggle_rival(uuid)                to authenticated;
grant execute on function public.get_rivals()                      to authenticated;
grant execute on function public.get_available_titles()            to authenticated;
grant execute on function public.set_equipped_title(text)          to authenticated;
grant execute on function public.get_season_summary(uuid)          to authenticated;
grant execute on function public.set_member_role(uuid, text)       to authenticated;
grant execute on function public.approve_submission(uuid)          to authenticated;
grant execute on function public.reject_submission(uuid, text)     to authenticated;
grant execute on function public.get_ranking_v2(uuid)              to authenticated;
grant execute on function public.default_titles()                  to authenticated;

grant select, insert, delete on public.submission_likes to authenticated;
grant select, insert, delete on public.rivals          to authenticated;

-- ---------------------------------------------------------------------------
-- 15. PostgREST 스키마 캐시 새로고침
-- ---------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- 확인용 (실행 후 눈으로 확인)
-- ---------------------------------------------------------------------------
-- select region, count(*) from public.quests group by 1 order by 2 desc;
-- select * from public.get_ranking_v2(null) limit 5;
-- select public.get_available_titles();
