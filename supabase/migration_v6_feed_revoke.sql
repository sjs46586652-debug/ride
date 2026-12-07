-- ---------------------------------------------------------------------------
-- v1.3.4 · 승인 취소/포인트 회수를 활동 피드에 그대로 보이게
--
--   지금까지는 승인을 취소해 포인트를 회수해도 피드에는
--   "○○ 완료 (+1P)" 글만 남아 있어서 점수가 사라진 것을 알 수 없었습니다.
--   이 패치부터는
--     · revoke_submission 으로 승인을 취소하면 그 제출물이 만든 피드 글이
--       "○○ 승인 취소 / 승인 취소 · 포인트 회수 (-NP) · 사유: …" 로 바뀌고
--       metadata 에 revoked / revoked_points / revoked_reason 이 남습니다.
--     · update_quest_points 로 배점이 바뀌면 그 퀘스트를 완료한 회원의 피드 글
--       포인트 표기도 실제 지급 포인트로 다시 맞춰집니다.
--     · 업적(achievement) 글과 회원이 직접 쓴(manual) 글은 건드리지 않습니다.
--
--   실행: Supabase SQL Editor 또는 Management API (재실행해도 안전)
-- ---------------------------------------------------------------------------

-- 1) 제출물 하나의 피드 글을 현재 상태(승인/회수)에 맞춰 다시 씁니다. ----------
create or replace function public.sync_quest_feed_post(p_submission_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_sub    public.submissions;
  v_quest  public.quests;
  v_post   public.activity_posts;
  v_earned integer := 0;
  v_before integer := 0;
  v_reason text := '';
  v_title  text;
  v_body   text;
  v_badge  text;
  v_meta   jsonb;
begin
  select * into v_sub from public.submissions where id = p_submission_id;
  if not found then
    return false;
  end if;

  select * into v_quest from public.quests where id = v_sub.quest_id;
  v_reason := coalesce(nullif(btrim(coalesce(v_sub.reject_reason, '')), ''), '');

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
                 'revoked_at', coalesce(v_sub.reviewed_at, now()),
                 'points', v_earned);
  else
    v_title := coalesce(v_quest.title, '퀘스트') || ' 완료';
    v_body  := coalesce(v_quest.title, '퀘스트') || ' 퀘스트를 완료했습니다.'
               || case when v_earned > 0 then ' (+' || v_earned || 'P)' else '' end;
    v_badge := '🏁';
    v_meta  := (v_meta - 'revoked' - 'revoked_points' - 'revoked_points_before'
                      - 'revoked_reason' - 'revoked_at')
               || jsonb_build_object('revoked', false, 'points', v_earned);
  end if;

  update public.activity_posts
     set title = v_title,
         body = v_body,
         badge = v_badge,
         metadata = v_meta
   where id = v_post.id;

  return true;
end $$;

-- 내부용 함수 — 회원이 직접 호출하지 않도록 실행 권한을 닫습니다.
revoke all on function public.sync_quest_feed_post(uuid) from public;
do $$
begin
  execute 'revoke all on function public.sync_quest_feed_post(uuid) from anon, authenticated';
exception when others then null;
end $$;

-- 2) 승인 취소 — 취소한 뒤 피드 글도 회수 표시로 바꿉니다. ----------------------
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
    -- 예전에 취소됐지만 피드 글이 그대로인 경우도 여기서 회수 표시로 맞춥니다.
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
end $$;

-- 3) 퀘스트 배점 수정 — 바뀐 포인트를 피드 글에도 반영합니다. -------------------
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

      -- 피드 글의 포인트 표기도 실제 지급 포인트로 다시 맞춤
      perform public.sync_quest_feed_post(r.submission_id);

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

-- 4) 승인 — 새로 만드는 피드 글에 제출물 id 를 남겨 나중에 정확히 찾습니다. ------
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
end $$;

-- 5) 이미 취소된 제출물의 피드 글 정리 (부평동 깡통시장 가보기 건 포함) ---------
--    · 회수된 제출물만 대상입니다. 업적 글(첫 시동 등)은 type 이 달라 건드리지 않습니다.
do $$
declare
  r record;
begin
  for r in select id from public.submissions where status = 'revoked' loop
    perform public.sync_quest_feed_post(r.id);
  end loop;
end $$;
