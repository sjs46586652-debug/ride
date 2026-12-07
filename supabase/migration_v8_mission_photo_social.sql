-- ---------------------------------------------------------------------------
-- v1.3.7 · 다른 회원 프로필의 완료 미션 사진 + 좋아요 + 댓글
--
--   지금까지 회원 프로필의 "완료한 미션 · 획득 점수" 는 제목·완료일시·포인트만
--   보여 줘서, 어떤 사진으로 인증했는지 볼 수 없었습니다.
--   이 패치부터는
--     · get_member_profile 이 각 미션의 인증 사진 경로(image_path)·메모·
--       좋아요 수·댓글 수·내가 좋아요를 눌렀는지(liked_by_me)를 함께 돌려줍니다.
--     · 좋아요는 기존 submission_likes / toggle_submission_like 를 그대로 씁니다
--       (퀘스트 상세의 인증샷 갤러리 좋아요와 같은 카운트로 공유됩니다).
--     · 댓글은 새 submission_comments 테이블에 남기고, 댓글이 달리면
--       사진 주인에게 알림(notifications)이 갑니다.
--
--   실행: Supabase SQL Editor 또는 Management API (재실행해도 안전)
-- ---------------------------------------------------------------------------

-- 1) 인증 사진별 댓글 -------------------------------------------------------
create table if not exists public.submission_comments (
  id            uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions (id) on delete cascade,
  user_id       uuid not null references public.profiles (id) on delete cascade,
  content       text not null check (char_length(btrim(content)) between 1 and 500),
  parent_id     uuid references public.submission_comments (id) on delete cascade,
  created_at    timestamptz not null default now()
);

create index if not exists submission_comments_sub_idx
  on public.submission_comments (submission_id, created_at asc);
create index if not exists submission_comments_parent_idx
  on public.submission_comments (parent_id);

-- 2) submissions.comment_count 동기화 --------------------------------------
alter table public.submissions
  add column if not exists comment_count integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.submissions'::regclass
      and conname = 'submissions_comment_count_check'
  ) then
    alter table public.submissions
      add constraint submissions_comment_count_check check (comment_count >= 0);
  end if;
end $$;

create or replace function public.sync_submission_comment_count()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.submissions
       set comment_count = comment_count + 1
     where id = new.submission_id;
  elsif tg_op = 'DELETE' then
    update public.submissions
       set comment_count = greatest(0, comment_count - 1)
     where id = old.submission_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_submission_comment_count on public.submission_comments;
create trigger trg_submission_comment_count
  after insert or delete on public.submission_comments
  for each row execute function public.sync_submission_comment_count();

-- 예전에 남아 있던 댓글이 있으면 개수를 다시 맞춥니다.
update public.submissions s
   set comment_count = coalesce(c.cnt, 0)
  from (
    select submission_id, count(*)::int as cnt
      from public.submission_comments
     group by submission_id
  ) c
 where c.submission_id = s.id
   and s.comment_count <> c.cnt;

-- 3) 댓글 알림 — 사진 주인에게 ----------------------------------------------
--    회원이 직접 단 댓글과 답글 모두 사진 주인에게 알립니다.
create or replace function public.notify_submission_comment()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner  uuid;
  v_actor  text;
  v_quest  text;
  v_prev   text;
  v_is_reply boolean := new.parent_id is not null;
begin
  select s.user_id, coalesce(p.nickname, '라이더'), coalesce(q.title, '퀘스트')
    into v_owner, v_actor, v_quest
  from public.submissions s
  left join public.profiles p on p.id = new.user_id
  left join public.quests q on q.id = s.quest_id
  where s.id = new.submission_id;

  if v_owner is null or v_owner = new.user_id then
    return new;
  end if;

  v_prev := left(btrim(new.content), 60);

  insert into public.notifications (user_id, type, title, body, link)
  values (
    v_owner,
    'post_comment',
    case when v_is_reply then '인증 사진에 답글이 달렸습니다 ↩️'
         else '인증 사진에 댓글이 달렸습니다 💬' end,
    v_actor || ' 님 · ' || v_quest || ': ' || v_prev,
    '/members/' || v_owner::text || '?mission=' || new.submission_id::text
  );

  return new;
end $$;

drop trigger if exists trg_submission_comment_notify on public.submission_comments;
create trigger trg_submission_comment_notify
  after insert on public.submission_comments
  for each row execute function public.notify_submission_comment();

-- 4) RLS ------------------------------------------------------------------
alter table public.submission_comments enable row level security;

drop policy if exists submission_comments_select on public.submission_comments;
create policy submission_comments_select on public.submission_comments for select to authenticated
using (
  (public.is_approved() or public.is_admin() or public.is_staff())
  and exists (
    select 1
      from public.submissions s
      join public.profiles p on p.id = s.user_id
     where s.id = submission_comments.submission_id
       and s.status = 'approved'
       and (
         coalesce(p.is_profile_public, true)
         or s.user_id = auth.uid()
         or public.is_admin()
         or public.is_staff()
       )
  )
);

drop policy if exists submission_comments_insert_own on public.submission_comments;
create policy submission_comments_insert_own on public.submission_comments for insert to authenticated
with check (
  user_id = auth.uid()
  and public.is_approved()
  and exists (
    select 1
      from public.submissions s
      join public.profiles p on p.id = s.user_id
     where s.id = submission_id
       and s.status = 'approved'
       and (
         coalesce(p.is_profile_public, true)
         or s.user_id = auth.uid()
         or public.is_admin()
         or public.is_staff()
       )
  )
);

drop policy if exists submission_comments_delete_own on public.submission_comments;
create policy submission_comments_delete_own on public.submission_comments for delete to authenticated
using (user_id = auth.uid() or public.is_admin() or public.is_staff());

revoke all on public.submission_comments from anon;
grant select, insert, delete on public.submission_comments to authenticated;

-- 5) get_member_profile — 미션 한 줄에 사진·좋아요·댓글 정보 추가 ------------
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
  v_uid          uuid := auth.uid();
begin
  if not (public.is_approved() or v_admin) then
    raise exception '승인된 회원만 프로필을 볼 수 있습니다.' using errcode = '42501';
  end if;

  select * into v_profile from public.profiles where id = p_user_id;
  if not found then
    raise exception '회원을 찾을 수 없습니다.';
  end if;

  v_is_self := (p_user_id = v_uid);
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
           'completed_at', s.completed_at,
           'image_path',   s.image_path,
           'memo',         s.memo,
           'like_count',   s.like_count,
           'comment_count', s.comment_count,
           'liked_by_me',  exists (
             select 1 from public.submission_likes sl
              where sl.submission_id = s.id and sl.user_id = v_uid
           )) order by s.completed_at desc), '[]'::jsonb)
    into v_missions
  from (
    select sub.id,
           sub.quest_id,
           q.title as quest_title,
           q.points as quest_points,
           coalesce(sub.reviewed_at, sub.created_at) as completed_at,
           sub.image_path,
           sub.memo,
           sub.like_count,
           sub.comment_count,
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

revoke all on function public.get_member_profile(uuid) from public, anon;
grant execute on function public.get_member_profile(uuid) to authenticated;

-- 내부 트리거 함수는 회원이 직접 부를 수 없게 닫습니다.
revoke all on function public.sync_submission_comment_count() from public, anon, authenticated;
revoke all on function public.notify_submission_comment() from public, anon, authenticated;
