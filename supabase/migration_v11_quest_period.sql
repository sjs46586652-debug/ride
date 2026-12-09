-- ────────────────────────────────────────────────────────────────
-- v1.3.10 · 배포된 미션(퀘스트)의 기간 수정 RPC
--   · 관리자 콘텐츠 탭에서 이미 배포된 미션의 시작일·종료일을 바꾼다
--   · 기간에 맞춰 상태(오픈 예정 / 진행 중 / 종료)를 자동으로 정리한다
--   · 변경 내역은 admin_logs 에 남긴다 (누가·언제·무엇을)
-- 실행: Supabase Management API database/query 또는 SQL Editor
-- ────────────────────────────────────────────────────────────────

create or replace function public.update_quest_period(
  p_quest_id    uuid,
  p_starts_at   timestamptz,
  p_ends_at     timestamptz,
  p_reason      text    default null,
  p_sync_status boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_quest      public.quests;
  v_actor      uuid := auth.uid();
  v_reason     text := btrim(coalesce(p_reason, ''));
  v_status_old public.quest_status;
  v_status_new public.quest_status;
  v_changed    boolean := false;
begin
  if not public.is_admin() then
    raise exception '관리자만 미션 기간을 수정할 수 있습니다.' using errcode = '42501';
  end if;

  if p_starts_at is not null and p_ends_at is not null and p_ends_at <= p_starts_at then
    raise exception '종료일이 시작일보다 빠르거나 같습니다. 기간을 다시 확인해 주세요.';
  end if;

  select * into v_quest from public.quests where id = p_quest_id for update;
  if not found then
    raise exception '미션을 찾을 수 없습니다.';
  end if;

  v_status_old := v_quest.status;
  v_status_new := v_status_old;
  v_changed := (v_quest.starts_at is distinct from p_starts_at)
            or (v_quest.ends_at   is distinct from p_ends_at);

  -- 상태 자동 정리: '완료'는 운영진이 직접 정한 값이라 건드리지 않는다
  if p_sync_status and v_status_old in ('upcoming', 'active', 'ended') then
    if p_starts_at is not null and p_starts_at > now() then
      v_status_new := 'upcoming';       -- 아직 시작 전
    elsif p_ends_at is not null and p_ends_at < now() then
      v_status_new := 'ended';          -- 기간이 지나 마감
    else
      v_status_new := 'active';         -- 지금 인증 받는 중
    end if;
  end if;

  if not v_changed and v_status_new = v_status_old then
    return jsonb_build_object(
      'success', true, 'changed', false,
      'quest_id', v_quest.id, 'quest', v_quest.title,
      'starts_at', v_quest.starts_at, 'ends_at', v_quest.ends_at,
      'status_old', v_status_old, 'status_new', v_status_old);
  end if;

  update public.quests
     set starts_at = p_starts_at,
         ends_at   = p_ends_at,
         status    = v_status_new
   where id = v_quest.id;

  insert into public.admin_logs (actor_id, action, detail)
  values (v_actor, 'update_quest_period',
          jsonb_build_object(
            'quest_id',      v_quest.id,
            'quest',         v_quest.title,
            'old_starts_at', v_quest.starts_at,
            'old_ends_at',   v_quest.ends_at,
            'new_starts_at', p_starts_at,
            'new_ends_at',   p_ends_at,
            'status_old',    v_status_old,
            'status_new',    v_status_new,
            'sync_status',   p_sync_status,
            'reason',        v_reason));

  return jsonb_build_object(
    'success', true, 'changed', true,
    'quest_id', v_quest.id, 'quest', v_quest.title,
    'starts_at', p_starts_at, 'ends_at', p_ends_at,
    'status_old', v_status_old, 'status_new', v_status_new);
end $$;

revoke all on function public.update_quest_period(uuid, timestamptz, timestamptz, text, boolean) from public;
grant execute on function public.update_quest_period(uuid, timestamptz, timestamptz, text, boolean) to authenticated;
