-- ============================================================================
--  Team Yuja v1.4.0 · 미션 즐겨찾기 + 근접 알림 기준 목록
--  대상: public.quest_favorites 신규 테이블 + RLS
--  적용: 2026-12-12 (Supabase Management API 로 실행 완료)
--  재실행해도 안전하도록 작성했습니다.
--
--  · 본인 즐겨찾기만 조회·추가·삭제할 수 있습니다 (타인 즐겨찾기 비공개).
--  · 추가는 승인된 회원만 (public.is_approved()) — 가입 대기·정지 계정 차단.
--  · 근접 알림(즐겨찾기 미션이 1km 안으로 들어오면 상단 배너)의 기준 목록입니다.
--    알림 on/off·기준거리는 기기 저장(rq_near_alert_v1)이라 DB에 두지 않습니다.
-- ============================================================================

begin;

-- 1) 테이블 ---------------------------------------------------------------
create table if not exists public.quest_favorites (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  quest_id   uuid not null references public.quests   (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, quest_id)
);

comment on table public.quest_favorites is '미션 즐겨찾기 (v1.4.0). 본인만 조회 가능. 근접 알림 기준 목록으로 쓰임.';

create index if not exists quest_favorites_quest_idx
  on public.quest_favorites (quest_id);

-- 2) RLS ------------------------------------------------------------------
alter table public.quest_favorites enable row level security;

drop policy if exists quest_favorites_select_own on public.quest_favorites;
create policy quest_favorites_select_own on public.quest_favorites
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists quest_favorites_insert_own on public.quest_favorites;
create policy quest_favorites_insert_own on public.quest_favorites
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_approved());

drop policy if exists quest_favorites_delete_own on public.quest_favorites;
create policy quest_favorites_delete_own on public.quest_favorites
  for delete to authenticated
  using (user_id = auth.uid());

-- 3) 권한 -----------------------------------------------------------------
revoke all on public.quest_favorites from anon;
revoke all on public.quest_favorites from authenticated;
grant select, insert, delete on public.quest_favorites to authenticated;

commit;

-- 확인용
-- select count(*) from public.quest_favorites;
-- select * from pg_policies where tablename = 'quest_favorites';
