-- ============================================================================
-- migration_v7_equipped_title.sql
-- v1.3.6 · 장착한 칭호(profiles.equipped_title)가 '다른 회원에게도' 보이도록 통일
--
-- 배경
--   * 칭호 저장은 이미 profiles.equipped_title 에 되고 있었고(get_ranking_v2,
--     get_member_profile, get_quest_gallery, get_quest_tips 는 컬럼을 돌려줌),
--     옛 경로인 get_ranking(v1)·get_rivals 는 equipped_title 을 빼고 돌려줘서
--     랭킹 대체 경로(앱 홈 / v2 실패 시 fallback)에서는 남의 칭호가 사라졌습니다.
--   * 이 마이그레이션은 모든 랭킹·라이벌 조회가 equipped_title 을 함께 돌려주도록
--     맞추고, 프로필 컬럼/제약/권한을 다시 한 번 보장합니다.
--
-- 적용: Supabase Management API (project ykxavzxqcvutjtuyerh) 로 그대로 실행
-- ============================================================================

-- 0) 컬럼·제약 보장 (이미 있으면 그대로)
alter table public.profiles add column if not exists equipped_title text;

alter table public.profiles drop constraint if exists profiles_equipped_title_len;
alter table public.profiles add constraint profiles_equipped_title_len
  check (equipped_title is null or char_length(btrim(equipped_title)) between 1 and 20);

comment on column public.profiles.equipped_title is
  '닉네임 옆에 표시할 칭호 (업적 제목 또는 기본 칭호). 모든 회원에게 공개됩니다.';

-- 다른 회원이 읽을 수 있도록 컬럼 권한 보장 (RLS 는 profiles_select 정책이 담당)
grant select (equipped_title) on public.profiles to authenticated;

-- 1) get_ranking (v1 · 레거시 경로) — equipped_title 추가
--    returns table 의 컬럼이 바뀌므로 create or replace 로는 안 되고 drop 후 생성합니다.
drop function if exists public.get_ranking(uuid);

create function public.get_ranking(p_season_id uuid default null)
returns table (
  rank_no     bigint,
  user_id     uuid,
  nickname    text,
  avatar_url  text,
  bike_model  text,
  points      bigint,
  stamp_count bigint,
  quest_count bigint,
  equipped_title text
)
language plpgsql
stable
security definer
set search_path = public
as $$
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
      p.equipped_title,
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
    b.id, b.nickname, b.avatar_url, b.bike_model, b.pts, b.stamp_cnt, b.quest_cnt,
    b.equipped_title
  from base b
  order by b.pts desc, b.stamp_cnt desc, b.created_at asc
  limit 200;
end $$;

revoke all on function public.get_ranking(uuid) from public, anon;
grant execute on function public.get_ranking(uuid) to authenticated;

-- 2) get_rivals — equipped_title 추가 (라이벌 목록에서도 칭호 표시)
drop function if exists public.get_rivals();

create function public.get_rivals()
returns table (
  rival_id    uuid,
  nickname    text,
  avatar_url  text,
  points      bigint,
  rank_no     bigint,
  gap_points  bigint,
  equipped_title text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_approved() then
    raise exception '승인된 회원만 라이벌 목록을 볼 수 있습니다.' using errcode = '42501';
  end if;

  return query
  with ranked as (
    select p.id, p.nickname, p.avatar_url, p.equipped_title, p.points::bigint as pts,
           rank() over (order by p.points desc,
                        (select count(*) from public.user_stamps us where us.user_id = p.id) desc) as rk
    from public.profiles p
    where p.status = 'approved'
  ), mine as (
    select r.rk, r.pts from ranked r where r.id = v_uid
  )
  select r.id, r.nickname, r.avatar_url, r.pts, r.rk,
         case when m.rk is null then null::bigint else (r.pts - m.pts) end,
         r.equipped_title
  from ranked r
  join public.rivals rv on rv.rival_id = r.id and rv.user_id = v_uid
  left join mine m on true
  order by r.rk asc;
end $$;

revoke all on function public.get_rivals() from public, anon;
grant execute on function public.get_rivals() to authenticated;

-- 3) 확인용
--    select proname, pg_get_function_result(oid) from pg_proc
--     where proname in ('get_ranking','get_rivals','get_ranking_v2');
