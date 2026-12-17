-- ============================================================================
-- migration_v15_riding_titles.sql
-- v1.4.2 · 기본 칭호 6종 추가 (라이딩 유머 칭호 5종 + "바없찐")
--
-- 배경
--   기본 칭호(default_titles)는 8종뿐이라 회원이 고를 칭호가 금방 겹쳤습니다.
--   라이딩과 관련된 독특한 칭호 5종과 동호회 유머 칭호 "바없찐"을 더합니다.
--
--   * get_available_titles() 는 이 배열을 그대로 돌려주므로 별도 수정이 없습니다.
--   * set_equipped_title() 도 이 배열을 검증 기준으로 쓰므로, 배열만 바꾸면
--     승인 회원 누구나 새 칭호를 바로 장착할 수 있습니다(기본 칭호 = 해금 조건 없음).
--   * profiles.equipped_title 길이 제한은 20자이고, 새 칭호는 모두 12자 이내입니다.
--
-- 적용: Supabase Management API (project ykxavzxqcvutjtuyerh) 로 그대로 실행
-- ============================================================================

create or replace function public.default_titles()
returns text[] language sql immutable as $$
  select array[
    '낭만라이더', '유유자적', '바람의 라이더', '새벽의 질주자', '길 위의 철학자',
    '초보탈출', '주말전사', '묵묵한 라이더',
    -- v1.4.2 추가: 라이딩 유머 칭호
    '커브에서 웃는 자', '주유소 단골', '빗길 귀신', '시동 걸면 300km', '길치인데 용감함',
    '바없찐'
  ];
$$;

comment on function public.default_titles() is
  '기본(누구나 장착 가능) 칭호 목록 — v1.4.2에서 라이딩 유머 칭호 6종 추가';

-- 확인용
-- select public.default_titles();
-- select t.title, char_length(t.title) from unnest(public.default_titles()) as t(title);
