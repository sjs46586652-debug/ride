-- 2026-12-07 기존 회원 profiles.bike_model 값 정규화 ("제조사 / 기종")
-- 규칙: src/lib/bikeModel.ts 의 splitBikeModel + joinBikeModel 과 동일
--   " / " 가 있으면 그대로 두고, 없으면 브랜드 접두어(YAMAHA/BMW/혼다 ...)를 떼어 제조사를 채운다.
--   브랜드를 알 수 없는 값(예: '슈퍼커브')은 값이 사라지지 않도록 그대로 둔다.
-- 적용: Supabase Management API (project ykxzavzxqcvutjtuyerh)

begin;

-- 박창환: BMW R1250RT -> BMW / R1250RT
update public.profiles
   set bike_model = 'BMW / R1250RT'
 where id = 'ae41ba2f-dc3f-419c-9740-6c58668a9113'
   and bike_model = 'BMW R1250RT';

-- 박하은: YAMAHA MT-03 -> 야마하 / MT-03
update public.profiles
   set bike_model = '야마하 / MT-03'
 where id = 'e3dd7588-1b96-4e7d-80c5-1c0e1641b3ec'
   and bike_model = 'YAMAHA MT-03';

commit;
