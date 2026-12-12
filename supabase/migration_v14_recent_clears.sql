-- ---------------------------------------------------------------------------
-- v1.4.1 · 홈 “최근 클리어 5건” — 승인 회원이면 누구나 읽는 공개 요약
--
--   지금 RLS 상태
--     · submissions  : 본인 것 + 관리자·스태프 + (승인 회원이면서 프로필이 공개인
--                      회원의 'approved' 제출물) 까지 SELECT 허용
--     · point_logs   : 본인 것 + 관리자만 (남의 획득 점수는 못 읽음)
--     · profiles     : 승인 회원이면 승인된 회원의 프로필은 읽을 수 있음
--
--   그래서 홈에서 남의 클리어 내역을 보려면 submissions 만으로는 “몇 점을 받았는지”를
--   알 수 없습니다. 이 함수는 그 부분만 서버(SECURITY DEFINER)에서 계산해,
--   공개해도 되는 필드만 골라 돌려줍니다.
--
--   돌려주는 필드 (민감 정보 없음 — 닉네임·아바타·미션 제목·획득 점수·시각뿐)
--     submission_id, user_id, nickname, avatar_url, equipped_title,
--     quest_id, quest_title, quest_type, icon_key, points_earned, cleared_at
--
--   노출 규칙
--     · status = 'approved' 이고 승인 취소(revoked_at) 되지 않은 제출물만
--     · 회원 상태가 approved 이고 프로필이 공개(is_profile_public)인 경우만
--     · 미션 제목·아이콘만 쓰고 인증 사진 경로(image_path)·메모는 절대 넣지 않음
--     · 승인된 회원(또는 관리자·스태프)만 호출 가능
--
--   실행: Supabase SQL Editor 또는 Management API (재실행해도 안전)
-- ---------------------------------------------------------------------------

create or replace function public.get_recent_clears(p_limit integer default 5)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 5), 1), 20);
  v_rows  jsonb;
begin
  if not (public.is_approved() or public.is_admin() or public.is_staff()) then
    raise exception '승인된 회원만 최근 클리어를 볼 수 있습니다.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(x.row order by x.cleared_at desc), '[]'::jsonb)
    into v_rows
  from (
    select s.cleared_at,
           jsonb_build_object(
             'submission_id',  s.id,
             'user_id',        s.user_id,
             'nickname',       p.nickname,
             'avatar_url',     p.avatar_url,
             'equipped_title', p.equipped_title,
             'quest_id',       q.id,
             'quest_title',    q.title,
             'quest_type',     q.type,
             'icon_key',       q.icon_key,
             'points_earned',  s.points_earned,
             'cleared_at',     s.cleared_at
           ) as row
      from (
        select sub.id,
               sub.user_id,
               sub.quest_id,
               coalesce(sub.reviewed_at, sub.created_at) as cleared_at,
               (
                 select coalesce(sum(l.amount), 0)::int
                   from public.point_logs l
                  where l.submission_id = sub.id
                    and l.type in ('earn', 'adjust')
               ) as points_earned
          from public.submissions sub
          join public.profiles up on up.id = sub.user_id
         where sub.status = 'approved'
           and sub.revoked_at is null
           and up.status = 'approved'
           and coalesce(up.is_profile_public, true)
         order by coalesce(sub.reviewed_at, sub.created_at) desc
         limit v_limit
      ) s
      join public.profiles p on p.id = s.user_id
      left join public.quests q on q.id = s.quest_id
     order by s.cleared_at desc
  ) x;

  return coalesce(v_rows, '[]'::jsonb);
end $$;

revoke all on function public.get_recent_clears(integer) from public, anon;
grant execute on function public.get_recent_clears(integer) to authenticated;

-- PostgREST 스키마 캐시에 새 함수를 바로 알립니다.
notify pgrst, 'reload schema';
