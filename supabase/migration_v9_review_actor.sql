-- ============================================================================
-- v1.3.8 · 검수 처리자(아이디) · 처리 시각 표시
-- ----------------------------------------------------------------------------
-- 승인/반려/승인취소 내역의 사유 아래칸에 "누가 · 언제" 처리했는지 보여 주기 위해
--  1) submissions.revoked_by / revoked_at 을 따로 남깁니다.
--     (reviewed_by / reviewed_at 은 승인·반려한 사람을 그대로 보존)
--  2) 승인·반려·취소 RPC 가 그 값을 채우도록 바꿉니다.
--  3) 활동 피드의 "승인 취소 · 포인트 회수" 글 metadata 에도 처리자 스냅샷을 남깁니다.
-- Supabase 프로젝트: ykxzavzxqcvutjtuyerh
-- ============================================================================

-- 1) 취소 처리자·시각 컬럼 ------------------------------------------------
alter table public.submissions
  add column if not exists revoked_by uuid references public.profiles(id) on delete set null,
  add column if not exists revoked_at timestamptz;

create index if not exists submissions_revoked_by_idx on public.submissions (revoked_by);

comment on column public.submissions.revoked_by is 'v1.3.8 · 승인 취소를 처리한 운영진 (reviewed_by 는 승인자를 보존)';
comment on column public.submissions.revoked_at is 'v1.3.8 · 승인 취소 처리 시각';

-- 예전 취소 건: 그때는 reviewed_by / reviewed_at 을 취소자가 덮어썼으므로
-- 그 값을 취소 이력으로 옮겨 담습니다. (승인자는 이미 유실 — 표시는 취소 처리자만)
update public.submissions
   set revoked_by = reviewed_by,
       revoked_at = coalesce(reviewed_at, updated_at, created_at)
 where status = 'revoked'
   and revoked_by is null
   and reviewed_by is not null;

-- 2) 승인 RPC — 이전 취소 흔적을 지우고 승인자를 기록 ----------------------
CREATE OR REPLACE FUNCTION public.approve_submission(p_submission_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
         reviewed_at = now(),
         revoked_by = null,
         revoked_at = null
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

  -- 활동 피드 자동 기록 (submission_id 를 남겨 취소·회수 때 이 글을 정확히 찾습니다)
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
                        'stamp_awarded', v_stamp_new, 'season_id', v_quest.season_id,
                        'submission_id', v_sub.id::text));

  perform public.sync_quest_feed_post(v_sub.id);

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
end $function$;

-- 3) 반려 RPC — 반려한 사람·시각 기록 -------------------------------------
CREATE OR REPLACE FUNCTION public.reject_submission(p_submission_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
         reviewed_at = now(),
         revoked_by = null,
         revoked_at = null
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
end $function$;

-- 4) 승인 취소 RPC — 취소한 사람·시각을 따로 기록 ---------------------------
--    reviewed_by / reviewed_at 은 "누가 승인했는지" 그대로 두고,
--    취소는 revoked_by / revoked_at 에 남깁니다.
CREATE OR REPLACE FUNCTION public.revoke_submission(p_submission_id uuid, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    -- 예전에 취소됐지만 처리자·피드 글이 비어 있는 경우도 여기서 맞춥니다.
    if v_sub.revoked_by is null then
      update public.submissions
         set revoked_by = v_actor,
             revoked_at = coalesce(v_sub.revoked_at, v_sub.reviewed_at, now())
       where id = v_sub.id;
    end if;
    perform public.sync_quest_feed_post(v_sub.id);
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
         revoked_by = v_actor,
         revoked_at = now()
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

  -- 활동 피드의 완료 글을 "승인 취소 · 포인트 회수 (-NP)" 로 갱신
  perform public.sync_quest_feed_post(v_sub.id);

  insert into public.notifications (user_id, type, title, body, link)
  values (v_sub.user_id, 'submission_revoked', '승인이 취소되었습니다',
          coalesce(v_quest.title, '퀘스트') || ' · 회수 포인트: ' || v_earned || 'P'
            || case when v_reason <> '' then ' · 사유: ' || v_reason else '' end,
          '/mypage');

  insert into public.admin_logs (actor_id, action, target_user_id, target_submission_id, detail)
  values (v_actor, 'revoke_submission', v_sub.user_id, v_sub.id,
          jsonb_build_object('points_revoked', v_earned, 'reason', v_reason,
                             'quest', v_quest.title, 'stamps_removed', v_stamp,
                             'feed_updated', true));

  return jsonb_build_object(
    'success', true,
    'already_revoked', false,
    'submission_id', v_sub.id,
    'points_revoked', v_earned,
    'stamps_removed', v_stamp,
    'balance', coalesce(v_balance, 0)
  );
end $function$;

-- 5) 활동 피드 동기화 — 취소 글 metadata 에 처리자 스냅샷 -------------------
CREATE OR REPLACE FUNCTION public.sync_quest_feed_post(p_submission_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_sub            public.submissions;
  v_quest          public.quests;
  v_post           public.activity_posts;
  v_earned         integer := 0;
  v_before         integer := 0;
  v_reason         text := '';
  v_title          text;
  v_body           text;
  v_badge          text;
  v_meta           jsonb;
  v_revoker_name   text;
  v_revoker_user   text;
begin
  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then
    return false;
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;
  v_reason := coalesce(nullif(btrim(coalesce(v_sub.reject_reason, '')), ''), '');

  -- 취소 처리자 닉네임·아이디 스냅샷 (v1.3.8)
  if v_sub.revoked_by is not null then
    select nickname, username into v_revoker_name, v_revoker_user
    from public.profiles where id = v_sub.revoked_by;
  end if;

  -- 이 제출물로 실제로 남아 있는 포인트 = 지급(earn) + 점수 조정(adjust)의 합
  select coalesce(sum(amount), 0)::int into v_earned
  from public.point_logs
  where submission_id = v_sub.id and type in ('earn', 'adjust');

  -- 이 제출물이 만든 퀘스트 완료 글 (metadata.submission_id 로 먼저 찾기)
  select * into v_post
  from public.activity_posts
  where user_id = v_sub.user_id
    and type = 'quest_approved'
    and metadata->>'submission_id' = v_sub.id::text
  order by created_at desc
  limit 1;

  -- 예전 글은 submission_id 가 없습니다 — 같은 회원·같은 퀘스트의 아직 회수되지 않은 글
  if not found then
    select * into v_post
    from public.activity_posts
    where user_id = v_sub.user_id
      and type = 'quest_approved'
      and quest_id = v_sub.quest_id
      and coalesce(metadata->>'revoked', 'false') <> 'true'
    order by created_at desc
    limit 1;
  end if;

  if not found then
    return false;
  end if;

  if (v_post.metadata->>'points') ~ '^-?[0-9]+$' then
    v_before := (v_post.metadata->>'points')::int;
  else
    v_before := v_earned;
  end if;

  v_meta := coalesce(v_post.metadata, '{}'::jsonb)
            || jsonb_build_object('submission_id', v_sub.id::text);

  if v_sub.status = 'revoked' then
    v_title := coalesce(v_quest.title, '퀘스트') || ' 승인 취소';
    v_body  := '승인 취소 · 포인트 회수 (-' || v_earned || 'P)'
               || case when v_reason <> '' then ' · 사유: ' || v_reason else '' end;
    v_badge := '↩️';
    v_meta  := v_meta || jsonb_build_object(
                 'revoked', true,
                 'revoked_points', v_earned,
                 'revoked_points_before', v_before,
                 'revoked_reason', v_reason,
                 'revoked_at', coalesce(v_sub.revoked_at, v_sub.reviewed_at, now()),
                 'revoked_by', v_sub.revoked_by,
                 'revoked_by_nickname', v_revoker_name,
                 'revoked_by_username', v_revoker_user,
                 'points', v_earned);
  else
    v_title := coalesce(v_quest.title, '퀘스트') || ' 완료';
    v_body  := coalesce(v_quest.title, '퀘스트') || ' 퀘스트를 완료했습니다.'
               || case when v_earned > 0 then ' (+' || v_earned || 'P)' else '' end;
    v_badge := '🏁';
    v_meta  := (v_meta - 'revoked' - 'revoked_points' - 'revoked_points_before'
                      - 'revoked_reason' - 'revoked_at' - 'revoked_by'
                      - 'revoked_by_nickname' - 'revoked_by_username')
               || jsonb_build_object('revoked', false, 'points', v_earned);
  end if;

  update public.activity_posts
     set title = v_title,
         body = v_body,
         badge = v_badge,
         metadata = v_meta
   where id = v_post.id;

  return true;
end $function$;

-- 6) 이미 취소된 피드 글에도 처리자 스냅샷 채우기 --------------------------
update public.activity_posts p
   set metadata = p.metadata
       || jsonb_build_object(
            'revoked_by', s.revoked_by,
            'revoked_by_nickname', pr.nickname,
            'revoked_by_username', pr.username,
            'revoked_at', coalesce(s.revoked_at, s.reviewed_at)
          )
  from public.submissions s
  left join public.profiles pr on pr.id = s.revoked_by
 where p.type = 'quest_approved'
   and p.metadata->>'revoked' = 'true'
   and p.metadata->>'submission_id' = s.id::text
   and coalesce(p.metadata->>'revoked_by', '') = ''
   and s.revoked_by is not null;

-- 7) PostgREST 스키마 캐시 갱신 (새 컬럼·FK 임베드 조회)
notify pgrst, 'reload schema';
