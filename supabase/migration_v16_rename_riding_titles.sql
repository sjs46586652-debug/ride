-- ============================================================================
-- migration_v16_rename_riding_titles.sql
-- v1.4.2 후속 · 기본 칭호 4종 이름 변경 (사용자 요청)
--
--   커브에서 웃는 자  → 커브의 제왕
--   주유소 단골       → 주유소 VIP
--   빗길 귀신         → 우중바리 단골
--   시동 걸면 300km   → 장거리 라이더
--
--   * 나머지 '길치인데 용감함', '바없찐' + 기존 8종은 그대로 → 기본 칭호 총 14종 유지
--   * get_available_titles() / set_equipped_title() 은 public.default_titles() 를
--     기준으로 쓰므로 이 함수만 바꾸면 목록·장착 검증이 함께 반영됩니다.
--   * 이미 옛 이름을 장착한 회원이 있으면 새 이름으로 UPDATE 해 정합성을 맞춥니다.
--     (옛 이름은 default_titles() 에서 사라지므로 그대로 두면 장착 칭호가 유효하지 않게 됨)
--
-- 적용: Supabase Management API (project ykxavzxqcvutjtuyerh) 로 그대로 실행
-- ============================================================================

create or replace function public.default_titles()
returns text[] language sql immutable as $$
  select array[
    '낭만라이더', '유유자적', '바람의 라이더', '새벽의 질주자', '길 위의 철학자',
    '초보탈출', '주말전사', '묵묵한 라이더',
    -- v1.4.2 추가: 라이딩 유머 칭호 (v1.4.2 후속에서 4종 이름 변경)
    '커브의 제왕', '주유소 VIP', '우중바리 단골', '장거리 라이더', '길치인데 용감함',
    '바없찐'
  ];
$$;

comment on function public.default_titles() is
  '기본(누구나 장착 가능) 칭호 목록 — v1.4.2에서 라이딩 유머 칭호 6종 추가, 이후 4종 이름 변경';

-- 옛 이름을 장착하고 있던 회원을 새 이름으로 이관
update public.profiles set equipped_title = '커브의 제왕'
  where equipped_title = '커브에서 웃는 자';
update public.profiles set equipped_title = '주유소 VIP'
  where equipped_title = '주유소 단골';
update public.profiles set equipped_title = '우중바리 단골'
  where equipped_title = '빗길 귀신';
update public.profiles set equipped_title = '장거리 라이더'
  where equipped_title = '시동 걸면 300km';

-- 확인용
-- select public.default_titles();
-- select id, nickname, equipped_title from public.profiles where equipped_title is not null;
