-- ============================================================================
--  RIDE QUEST · 샘플 데이터 (선택)
--  schema.sql 실행 후 한 번 돌리면 바로 눈으로 확인할 수 있는 시드 데이터입니다.
--  실제 운영 전에 자유롭게 수정/삭제하세요.
-- ============================================================================

-- 1) 현재 시즌 -------------------------------------------------------------
insert into public.seasons (title, description, start_date, end_date, is_current)
select '2026 윈터 라이딩 챌린지',
       '추운 날씨에도 시동을 거는 라이더를 위한 겨울 시즌. 부산·경남 스탬프 8곳을 정복하세요.',
       date '2026-12-01', date '2027-02-28', true
where not exists (
  select 1 from public.seasons where title = '2026 윈터 라이딩 챌린지'
);

-- 2) 스탬프 8종 ------------------------------------------------------------
insert into public.stamps (code, name, description, icon, rarity, season_id, sort_order)
select v.code, v.name, v.description, v.icon, v.rarity, s.id, v.sort_order
from (
  values
    ('stamp_haedong',   '해동용궁사',   '바다를 등진 사찰 앞에서 한 장.',            '⛩️', 'common',    10),
    ('stamp_gamcheon',  '감천문화마을', '알록달록 골목의 언덕길.',                  '🎨', 'common',    20),
    ('stamp_gwangalli', '광안리 해변',  '광안대교가 보이는 밤바다.',                '🌉', 'common',    30),
    ('stamp_dadaepo',   '다대포 낙조',  '일몰 명소에서 노을 인증.',                 '🌅', 'rare',      40),
    ('stamp_taejong',   '태종대 유원지','케이블카 아래 해안도로.',                  '🚡', 'common',    50),
    ('stamp_songjeong', '송정 서핑비치','서퍼들의 성지, 모래사장 인증.',            '🏄', 'rare',      60),
    ('stamp_hwangnyeong', '황령산 봉수대', '부산 시내를 한눈에, 야경 스팟.',          '🌃', 'epic',      70),
    ('stamp_rider',     '라이더 성지',  '동호회 지정 라이더 성지 방문 인증.',        '🏁', 'legendary', 80)
) as v(code, name, description, icon, rarity, sort_order)
join public.seasons s on s.title = '2026 윈터 라이딩 챌린지'
on conflict (code) do nothing;

-- 3) 퀘스트 ---------------------------------------------------------------
insert into public.quests
  (season_id, title, description, type, status, points, stamp_id, max_submissions,
   target_count, is_public, sort_order, starts_at, ends_at)
select s.id, q.title, q.description, q.type::public.quest_type, q.status::public.quest_status,
       q.points, st.id, q.max_submissions, q.target_count, true, q.sort_order,
       timestamptz '2026-12-01 00:00:00+09', timestamptz '2027-02-28 23:59:59+09'
from (
  values
    ('해동용궁사 방문 인증', '절 입구 주차장에서 오토바이와 함께 사진을 남겨 주세요.', 'visit', 'active', 100, 'stamp_haedong', 1, null::integer, 10),
    ('감천문화마을 골목 탐방', '마을 안내소 앞에서 인증샷.', 'visit', 'active', 100, 'stamp_gamcheon', 1, null, 20),
    ('광안리 야간 라이딩', '광안대교가 보이는 해변에서 야경 인증.', 'visit', 'active', 120, 'stamp_gwangalli', 1, null, 30),
    ('다대포 노을 인증', '일몰 시간대(17~19시)에 촬영한 사진만 인정됩니다.', 'special_photo', 'active', 150, 'stamp_dadaepo', 2, null, 40),
    ('태종대 해안도로 완주', '태종대 입구 인증 후 자유롭게 인증샷.', 'visit', 'active', 100, 'stamp_taejong', 1, null, 50),
    ('송정 서핑비치 방문', '서핑보드 거치대 앞에서 인증.', 'visit', 'active', 100, 'stamp_songjeong', 1, null, 60),
    ('황령산 야경 스팟', '봉수대 전망대에서 부산 야경과 함께.', 'special_photo', 'active', 180, 'stamp_hwangnyeong', 2, null, 70),
    ('라이더 성지 순례', '동호회 공지에 올라온 성지 좌표를 확인하세요.', 'event', 'upcoming', 200, 'stamp_rider', 1, null, 80),
    ('스탬프 5개 완성', '이번 시즌 스탬프 5개를 모으면 자동 지급됩니다.', 'cumulative', 'active', 300, null, 1, 5, 90),
    ('시즌 완주 · 그랜드슬램', '이번 시즌 스탬프를 모두 모으면 자동 지급됩니다.', 'completion', 'active', 1000, null, 1, null, 100)
) as q(title, description, type, status, points, stamp_code, max_submissions, target_count, sort_order)
join public.seasons s on s.title = '2026 윈터 라이딩 챌린지'
left join public.stamps st on st.code = q.stamp_code
where not exists (select 1 from public.quests ex where ex.title = q.title);

-- 4) 업적 ----------------------------------------------------------------
insert into public.achievements (code, title, description, icon, condition_type, threshold, points_reward, sort_order)
values
  ('first_stamp',   '첫 스탬프',      '첫 번째 스탬프를 획득했습니다.',        '🥇', 'stamps', 1,  50,  10),
  ('stamp_5',       '주말 라이더',    '스탬프 5개를 모았습니다.',              '🔥', 'stamps', 5,  200, 20),
  ('stamp_all',     '시즌 정복자',    '시즌 스탬프를 모두 모았습니다.',        '👑', 'stamps', 8,  500, 30),
  ('point_1000',    '포인트 부자',    '누적 포인트 1,000P를 돌파했습니다.',    '💎', 'points', 1000, 100, 40),
  ('quest_10',      '퀘스트 헌터',    '퀘스트 10개를 승인받았습니다.',         '🎯', 'quests', 10, 300, 50)
on conflict (code) do nothing;

-- 5) 공지 ----------------------------------------------------------------
insert into public.notices (title, content, is_pinned)
select 'RIDE QUEST 오픈 안내', E'동호회 전용 스탬프투어 RIDE QUEST가 열렸습니다.\n\n· 가입 후 운영진 승인을 받으면 모든 퀘스트에 참여할 수 있습니다.\n· 사진은 촬영 즉시 자동으로 800KB 이하로 압축되어 업로드됩니다.\n· 승인된 퀘스트는 포인트와 스탬프가 함께 지급됩니다.\n· 반려된 사진은 사유를 확인하고 다시 제출할 수 있습니다.\n\n안전 운전, 즐거운 라이딩 되세요! 🏍️', true
where not exists (select 1 from public.notices where title = 'RIDE QUEST 오픈 안내');

-- 6) 최고 관리자 지정 (본인 아이디로 바꿔 실행) --------------------------
-- update public.profiles
--    set role = 'super_admin', status = 'approved'
--  where username = 'your_username';
