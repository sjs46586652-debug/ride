# 🏍️ RIDE QUEST

> 오토바이 동호회 전용 **스탬프투어 웹앱** — 라이딩하며 스탬프를 모으고, 포인트·랭킹·업적을 쌓는 모바일 퍼스트 PWA.

Next.js 14 (App Router) + TypeScript + Tailwind CSS + Supabase(Auth / PostgreSQL / Storage) 로 만든 **실제 배포 가능한 풀스택 코드베이스**입니다.
운영진이 이 문서만 따라 하면 30분 안에 동호회 전용 앱을 열 수 있습니다.

---

## 목차

1. [이 앱으로 할 수 있는 것](#1-이-앱으로-할-수-있는-것)
2. [기술 스택과 폴더 구조](#2-기술-스택과-폴더-구조)
3. [준비물](#3-준비물)
4. [빠른 시작 (10분 요약)](#4-빠른-시작-10분-요약)
5. [1단계 · Supabase 프로젝트 만들기](#5-1단계--supabase-프로젝트-만들기)
6. [2단계 · 데이터베이스 구축 (schema.sql)](#6-2단계--데이터베이스-구축-schemasql)
7. [3단계 · 인증(Auth) 설정](#7-3단계--인증auth-설정)
8. [4단계 · Storage 확인](#8-4단계--storage-확인)
9. [5단계 · 최고 관리자 지정과 샘플 데이터](#9-5단계--최고-관리자-지정과-샘플-데이터)
10. [6단계 · 로컬에서 실행](#10-6단계--로컬에서-실행)
11. [7단계 · Vercel 배포](#11-7단계--vercel-배포)
12. [8단계 · PWA 설치와 확인](#12-8단계--pwa-설치와-확인)
13. [운영 매뉴얼 (관리자)](#13-운영-매뉴얼-관리자)
14. [DB 구조](#14-db-구조)
15. [보안 설계](#15-보안-설계)
16. [문제 해결 (FAQ)](#16-문제-해결-faq)
17. [커스터마이징](#17-커스터마이징)
18. [v2 업데이트 (6대 기능)](#18-v2-업데이트-6대-기능)

---

## 1. 이 앱으로 할 수 있는 것

### 회원
| 기능 | 설명 |
| --- | --- |
| 아이디 로그인 | 이메일 없이 `아이디 / 비밀번호` 로 가입·로그인 (운영진 승인제) |
| 시즌 퀘스트 | 진행 중 / 오픈 예정 / 종료 퀘스트를 유형별로 탐색 |
| 퀘스트 찾기 | 퀘스트명·장소·설명 검색, 상태 필터(미완료/검수중/완료/반려), 마감순·포인트순 정렬 |
| 길찾기 | 퀘스트 상세에서 **카카오맵 / 네이버지도**로 목적지 검색·길찾기 (장소 복사 지원) |
| 사진 인증 | 카메라 촬영 또는 앨범 선택 → **자동 800KB 압축** → Supabase Storage 업로드 |
| 반려 후 재제출 | 홈·퀘스트 목록 상단의 반려 배너에서 **원터치 재제출**, 반려 사유 즉시 확인 |
| 내 진행 상황 | 대시보드에서 반려·검수 대기 현황, 달성률, 포인트, 랭킹, 마감 임박 퀘스트 확인 |
| 스탬프 도감 | 시즌별 스탬프 수집 현황과 업적 배지, 미획득 스탬프 → **획득 퀘스트로 바로 이동** |
| 랭킹 | 전체 누적 / 시즌별 랭킹, **내 순위 카드**(누적·이번 달 포인트), **바로 위·아래 회원과 점수 차**, **지난달 대비 ▲/▼/신규 진입**, 공동 순위, 라이더·기종 검색 |
| 업적 | 하단 **업적 탭** — 전체/달성/미달성 필터, 달성률·진행률 게이지, 등급·조건·달성일, 잠금 UI, **업적 달성 축하 팝업** |
| 명예의 전당 | 역대 월간 1~3위 · 이벤트 우승자 · 특별 업적 달성자 시상대, 수상 횟수·배지, 탈퇴 회원 기록 보존 |
| 활동 피드 | 시간순 활동 피드(퀘스트 승인·업적 자동 기록 + 회원 사진 글), **좋아요·댓글**, 신고, 홈에서 3건 미리보기 |
| 회원 프로필 | `/members/[id]` — 프로필 사진·닉네임·가입일·보유 업적·누적 포인트·현재 랭킹·완료 퀘스트·기종 (공개 범위 설정 존중) |
| 마이페이지 | 프로필 수정, **프로필 공개 범위 설정**, 제출 이력(상태 필터·사진 전체화면), 포인트 변동, 좋아요·댓글·업적·월간랭킹 알림 |
| 사진 크게 보기 | 인증 사진 썸네일을 탭하면 화면 가득 확대 |
| 라이딩 팁 | 홈에서 겨울 라이딩·정비·안전 팁을 하루 단위로 제공 |
| PWA | 홈 화면에 설치하면 전체 화면 앱처럼 실행, 오프라인 셸 제공 |

### 관리자 (운영진)
| 기능 | 설명 |
| --- | --- |
| 가입 승인/거절 | 대기 회원 목록에서 원터치 승인, 사유와 함께 거절, 정지/해제 |
| 사진 검수함 | 썸네일 → **확대 모달**, **일괄 승인**, 반려 사유 입력, **승인 취소 + 포인트/스탬프 회수** |
| 콘텐츠 관리 | 시즌 · 스탬프 · 퀘스트 · 공지 생성/삭제, 퀘스트 상태 전환, 현재 시즌 지정 |
| 업적 관리 | 업적 생성/수정, 조건·기준값·보상 포인트·등급(tier)·분류·배지 이미지 설정, 사용 중지 |
| 명예의 전당 관리 | 수상 기록 직접 등록/수정/삭제(이력 자동 보존), **월간 스냅샷 집계 실행**, 집계 결과 미리보기 |
| 소셜 관리 | 신고 내역 확인 → 숨김/삭제/기각 처리, 게시물·댓글 숨김·삭제, 회원 정지(회원 탭) |
| CSV 내보내기 | 회원 명단, 제출 내역, 관리자 로그를 엑셀에서 바로 열리는 CSV로 저장 |
| 감사 로그 | 승인·반려·취소·상태 변경 등 모든 관리자 작업 자동 기록 |
| 역할 관리 | 최고 관리자가 다른 회원을 관리자/최고 관리자로 임명 |

### 포인트 규칙
- 퀘스트 승인 시 **퀘스트 포인트 + 스탬프**가 한 번만 지급됩니다(DB 유니크 인덱스로 이중 지급 차단).
- `cumulative`(누적 N회) / `completion`(스탬프 완성) 퀘스트는 조건 달성 시 **자동 지급**됩니다.
- 업적 달성 시 보너스 포인트가 자동 지급됩니다. 업적은 서버(`grant_achievements`)가 조건을 검사하며, 같은 업적은 두 번 지급되지 않습니다.
- 승인 취소 시 지급된 포인트와 스탬프가 정확히 회수되고 `point_logs` 에 음수 이력이 남습니다.

---

## 2. 기술 스택과 폴더 구조

- **Next.js 14.2** App Router · React 18 · TypeScript 5 (strict)
- **Tailwind CSS 3.4** — 다크 차콜(`#0B0D10` / `#14171D`) + 오렌지(`#F97316`) 테마
- **Supabase** — Auth(이메일/비밀번호), PostgreSQL(RLS + RPC), Storage, Realtime
- **PWA** — `manifest.json` + 서비스 워커(`public/sw.js`)

```
ride-quest/
├── supabase/
│   ├── schema.sql          # 테이블 12개 · RLS · RPC 3종 · Storage 버킷 (필수)
│   └── seed.sql            # 샘플 시즌/스탬프/퀘스트/업적/공지 (선택)
├── public/
│   ├── manifest.json       # PWA 매니페스트
│   ├── sw.js               # 서비스 워커 (앱 셸 캐시 · 오프라인 폴백)
│   └── icons/              # 192/512/maskable/apple-touch 아이콘
├── src/
│   ├── app/
│   │   ├── layout.tsx      # 루트 레이아웃 (TopBar + 하단 5탭 + PWA 등록)
│   │   ├── globals.css     # 디자인 토큰 · 공통 컴포넌트 클래스
│   │   ├── page.tsx        # 홈 대시보드
│   │   ├── auth/page.tsx   # 로그인 / 회원가입 / 승인 대기·거절
│   │   ├── quests/page.tsx # 퀘스트 목록 (시즌·유형 필터)
│   │   ├── quests/[id]/page.tsx  # 퀘스트 상세 · 사진 촬영 · 압축 · 제출
│   │   ├── ranking/page.tsx
│   │   ├── stamps/page.tsx
│   │   ├── mypage/page.tsx
│   │   ├── admin/page.tsx  # 관리자 콘솔 (5개 탭)
│   │   ├── error.tsx / not-found.tsx
│   ├── components/
│   │   ├── AuthProvider.tsx    # 세션·프로필 전역 상태
│   │   ├── RequireAuth.tsx     # 로그인/승인/관리자 가드
│   │   ├── TopBar.tsx · BottomNav.tsx
│   │   ├── ui.tsx              # Card · Badge · Modal · ProgressRing 등
│   │   ├── QuestCard.tsx
│   │   ├── icons.tsx
│   │   └── admin/              # 관리자 탭별 컴포넌트
│   └── lib/
│       ├── supabase.ts     # 클라이언트 · 업로드 · 서명 URL · 에러 메시지
│       ├── compressImage.ts# Canvas 기반 800KB 자동 압축
│       ├── types.ts        # DB 타입 · 라벨 맵
│       └── utils.ts        # 날짜·포인트·CSV·D-day
├── package.json · tsconfig.json · next.config.mjs
├── tailwind.config.ts · postcss.config.mjs
└── .env.example
```

---

## 3. 준비물

| 준비물 | 비고 |
| --- | --- |
| Supabase 계정 | 무료 플랜으로 충분 (월 500MB DB / 1GB Storage) |
| Vercel 계정 | 무료 Hobby 플랜 가능 (동호회 내부용) |
| GitHub 계정 | Vercel 배포용 저장소 |
| Node.js 20 이상 | 로컬 실행 시 (Vercel은 자동) |
| 동호회 로고(선택) | `public/icons/` 의 PNG를 교체 |

> **비용**: 회원 100명 · 사진 월 500장 기준으로도 Supabase/Vercel 무료 한도 안에서 운영됩니다. 사진은 800KB 이하로 압축되므로 1GB에 약 1,200장이 저장됩니다.

---

## 4. 빠른 시작 (10분 요약)

```text
① supabase.com → New project (리전: Northeast Asia · Seoul)
② SQL Editor → supabase/schema.sql 전체 실행
③ SQL Editor → supabase/seed.sql 실행 (샘플 데이터, 선택)
④ Authentication → Users → Add user 로 본인 계정 생성
   (이메일: 내아이디@ridequest.local / 비밀번호 / Auto Confirm 체크)
⑤ SQL Editor → update profiles set role='super_admin', status='approved' where username='내아이디';
⑥ .env.local 에 URL / ANON KEY 입력 → npm install → npm run dev
⑦ GitHub push → Vercel Import → 환경변수 2개 입력 → Deploy
⑧ 배포 주소에서 로그인 → 관리자(방패 아이콘) → 가입 승인 → 운영 시작
```

---

## 5. 1단계 · Supabase 프로젝트 만들기

1. <https://supabase.com> 접속 → **Start your project** → GitHub 로 로그인.
2. **New project** 클릭.
   - **Name**: `ride-quest`
   - **Database Password**: 안전한 비밀번호 (따로 보관)
   - **Region**: `Northeast Asia (Seoul)` — 부산/경남 사용자에게 가장 빠릅니다.
   - **Plan**: Free
3. 프로젝트 생성에 1~2분 걸립니다. 완료되면 대시보드로 이동합니다.
4. 왼쪽 **Project Settings → API** 에서 아래 두 값을 복사해 둡니다.
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` 키 → `NEXT_PUBLIC_SUPABASE_ANON_KEY`

> ⚠️ `service_role` 키는 절대 브라우저 코드나 GitHub에 넣지 마세요. 이 앱은 anon 키 + RLS 만으로 동작하므로 service_role 키가 필요 없습니다.

---

## 6. 2단계 · 데이터베이스 구축 (schema.sql)

1. Supabase 왼쪽 메뉴 → **SQL Editor** → **New query**.
2. 이 저장소의 `supabase/schema.sql` 파일 내용을 **전부 복사**해서 붙여 넣고 **Run**(Ctrl+Enter).
3. "Success. No rows returned" 가 나오면 성공입니다. (여러 번 실행해도 안전합니다.)
4. 왼쪽 **Table Editor** 에서 아래 12개 테이블이 보이는지 확인하세요.

| 테이블 | 역할 |
| --- | --- |
| `profiles` | 회원 (auth.users 와 1:1, 승인 상태·역할·포인트) |
| `seasons` | 시즌(투어 기간) |
| `quests` | 퀘스트 (방문/특별사진/완주/누적/이벤트) |
| `stamps` | 도감 스탬프 |
| `user_stamps` | 회원이 획득한 스탬프 |
| `submissions` | 사진 인증 제출 (대기/승인/반려/취소) |
| `achievements` | 업적 정의 |
| `user_achievements` | 회원이 달성한 업적 |
| `point_logs` | 포인트 적립·회수 이력 |
| `notices` | 공지사항 |
| `admin_logs` | 관리자 작업 감사 로그 |
| `notifications` | 회원 알림 |

`schema.sql` 이 함께 만들어 주는 것:
- **RLS 정책**: 승인된 회원만 조회/제출, `admin` 계열 테이블은 관리자만.
- **RPC 함수**: `approve_submission`, `reject_submission`, `revoke_submission` + 회원 승인/거절/상태·역할 변경, 재제출, 랭킹.
- **Storage 버킷**: `quest-proofs`(비공개), `avatars`(공개) + 접근 정책.

### 샘플 데이터 넣기 (선택)

1. **SQL Editor** → New query → `supabase/seed.sql` 전체 실행.
2. 현재 시즌 1개, 스탬프 8종, 퀘스트 10개, 업적 5개, 공지 1개가 생성됩니다.
3. 실제 운영 시에는 관리자 콘솔에서 자유롭게 수정/삭제할 수 있습니다.

### v2 업데이트 적용 (기존 운영 중인 앱 · 1회)

이미 RIDE QUEST를 운영하고 있다면, 기존 데이터를 지우지 않고 v2 기능을 더하는 마이그레이션을 **한 번** 실행하세요.

1. **SQL Editor** → New query.
2. `supabase/migration_v2.sql` 내용을 **전부 복사**해 붙여 넣고 **Run**.
3. "Success. No rows returned" 가 나오면 성공입니다. (여러 번 실행해도 안전합니다.)
4. 확인: `select code, title, tier from public.achievements order by sort_order;` → 기본 업적 8종이 보이면 정상.

추가되는 것: 프로필 공개 설정, 업적 등급·분류·이미지, 월간 랭킹 스냅샷, 명예의 전당(+이력), 활동 피드·좋아요·댓글·신고, `get_ranking_v2` / `get_member_profile` / `get_achievement_progress` RPC, `feed-images` 버킷.

### v1.3.0 업데이트 적용 (푸시 · 한줄 팁 · 스트릭 · 인증 카드 · 가이드 · 건의함)

1. **SQL Editor** → New query → `supabase/migration_v4.sql` 전체 실행 (또는 통합본 `ride-quest-fix-patch.sql` 를 다시 실행).
2. Vercel → **Settings → Environment Variables** 에 아래를 추가하고 **Redeploy** 하면 폰 푸시까지 켜집니다.
   - `SUPABASE_SERVICE_ROLE_KEY` : Supabase → Project Settings → API → `service_role` (절대 공개 금지)
   - `PUSH_DISPATCH_SECRET` (선택) : 아무 긴 문자열. 넣으면 `/api/push/send` 호출 시 `x-push-secret` 헤더가 필요합니다.
   - `NEXT_PUBLIC_SITE_URL` (선택) : 예) `https://ride-ride18.vercel.app` — 알림을 눌렀을 때 열 주소
3. 발송 확인: 브라우저에서 `GET /api/push/send` → `{ pending: N }`, `POST /api/push/send` → `{ sent, skipped, failed }`.
   서비스 롤 키가 없으면 `skipped: "no-service-role-key"` 만 돌려주고 **아무 것도 보내지 않습니다**(앱은 정상).
4. 알림 큐는 `notifications` INSERT 시 DB 트리거가 자동으로 쌓습니다. 앱이 잠깐 꺼져 있어도 다음 호출 때 밀린 알림이 나갑니다.

> 웹(PWA)은 브라우저 알림 권한을 허용하면 **앱을 켜 둔 동안** 새 알림을 시스템 알림으로 띄웁니다.
> 폰 상단 푸시(앱이 꺼져 있어도)는 **Team Yuja 앱(APK) v1.3.0 새 빌드**에서 동작합니다. 기존 APK는 OTA 패치 후에도
> 푸시 모듈이 없어 "새 APK 필요" 안내만 보이며 크래시하지 않습니다.

---

## 7. 3단계 · 인증(Auth) 설정

이 앱은 **이메일 주소 없이 아이디로 가입**합니다.
내부적으로 `아이디@ridequest.local` 형태의 가상 이메일을 사용하므로, **이메일 확인 기능을 꺼야** 합니다.

### 7-1. 이메일 확인 끄기 (필수)

1. **Authentication → Providers → Email**
2. **Enable email provider** : 켜짐
3. **Confirm email** : **꺼짐(OFF)** ← 반드시
4. **Save**

### 7-2. URL 설정

1. **Authentication → URL Configuration**
2. **Site URL**: 배포 주소 (예: `https://ride-quest.vercel.app`)
3. **Redirect URLs** 에 아래를 추가
   - `http://localhost:3000/**` (로컬 개발)
   - `https://내도메인/**` (운영)
4. **Save**

### 7-3. 비밀번호 정책

**Authentication → Providers → Email → Minimum password length** 를 `6` 이상으로 설정하세요. (앱도 6자 이상을 검사합니다.)

### 7-4. 첫 관리자 계정 만들기

운영진 1명이 먼저 가입해야 합니다.

**방법 A — 앱에서 가입 (권장)**
1. 로컬 또는 배포된 앱에서 **회원가입** → 아이디/비밀번호/닉네임/기종 입력.
2. Supabase **Table Editor → profiles** 에서 방금 만든 행의 `status` 를 `approved`, `role` 을 `super_admin` 으로 수정.
3. 앱에서 로그아웃 → 다시 로그인하면 관리자 콘솔이 열립니다.

**방법 B — SQL 로 한 번에**
```sql
update public.profiles
   set role = 'super_admin', status = 'approved'
 where username = '내아이디';
```

> 이후 가입하는 회원은 모두 `pending` 상태로 들어오고, 관리자 콘솔 → **회원** 탭에서 승인하면 됩니다.

---

## 8. 4단계 · Storage 확인

`schema.sql` 이 아래 버킷을 자동 생성합니다. **Storage** 메뉴에서 확인하세요.

| 버킷 | 공개 여부 | 용도 | 제한 |
| --- | --- | --- | --- |
| `quest-proofs` | 비공개 | 퀘스트 인증 사진 | 8MB, jpg/png/webp |
| `avatars` | 공개 | 프로필 사진 | 2MB, jpg/png/webp |

정책(RLS)이 함께 설정되어
- 회원은 **자기 폴더**(`{user_id}/...`)에만 업로드
- 본인 사진과 관리자만 조회 (비공개 버킷은 **서명 URL** 로 표시)
- 관리자는 검수함에서 모든 사진 조회

> 버킷이 보이지 않으면 SQL Editor 에서 schema.sql 을 다시 실행하세요. (idempotent)

---

## 9. 5단계 · 최고 관리자 지정과 샘플 데이터

- 샘플 데이터: `supabase/seed.sql` 실행 (선택)
- 최고 관리자: 위 [7-4](#7-4-첫-관리자-계정-만들기) 참고

관리자 콘솔은 앱 우상단 **방패 아이콘** 또는 **마이페이지 → 관리자** 버튼으로 들어갑니다.

---

## 10. 6단계 · 로컬에서 실행

```bash
# 1) 의존성 설치
npm install

# 2) 환경 변수 파일 생성
cp .env.example .env.local
#   → NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY 값 입력

# 3) 개발 서버
npm run dev
#   → http://localhost:3000

# 4) (선택) 타입 검사 · 프로덕션 빌드 확인
npm run typecheck
npm run build
```

`.env.local` 예시:
```env
NEXT_PUBLIC_SUPABASE_URL=https://abcdefghijk.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....
```

> 환경 변수는 **빌드 시점에 포함**됩니다. 값을 바꾼 뒤에는 개발 서버를 재시작하고, Vercel에서는 **Redeploy** 해야 반영됩니다.

---

## 11. 7단계 · Vercel 배포

### 11-1. GitHub 에 올리기

```bash
git init
git add .
git commit -m "feat: RIDE QUEST 초기 구축"
git branch -M main
git remote add origin https://github.com/내계정/ride-quest.git
git push -u origin main
```

`.gitignore` 에 `.env.local` 이 포함되어 있어 키가 올라가지 않습니다. 커밋 전에 `git status` 로 확인하세요.

### 11-2. Vercel 에서 Import

1. <https://vercel.com/new> → **Import Git Repository** → `ride-quest` 선택.
2. **Framework Preset**: Next.js (자동 감지)
3. **Root Directory**: 저장소 루트 그대로 (`./`)
4. **Environment Variables** 에 2개 추가

   | Name | Value |
   | --- | --- |
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon public 키 |

5. **Deploy** 클릭 → 1~2분 후 `https://ride-quest-xxxx.vercel.app` 주소가 나옵니다.

### 11-3. 배포 후 마무리

1. Supabase **Authentication → URL Configuration** 의 **Site URL** 을 Vercel 주소로 변경.
2. **Redirect URLs** 에 `https://ride-quest-xxxx.vercel.app/**` 추가.
3. 앱에서 회원가입 → 승인 → 정상 동작 확인.
4. (선택) **Settings → Domains** 에서 `ride.example.com` 같은 커스텀 도메인 연결.

### 11-4. 업데이트 배포

```bash
git add .
git commit -m "fix: 문구 수정"
git push
```
→ Vercel 이 자동으로 다시 배포합니다. (환경 변수를 바꾼 경우에만 Redeploy 필요)

---

## 12. 8단계 · PWA 설치와 확인

- **Android(Chrome)**: 주소창 오른쪽 메뉴 → **앱 설치** 또는 **홈 화면에 추가**
- **iPhone(Safari)**: 공유 버튼 → **홈 화면에 추가**
- 설치하면 주소창 없이 전체 화면으로 실행되고, 하단 5탭 내비게이션이 앱처럼 동작합니다.
- 서비스 워커는 **운영 빌드(`next start` / Vercel)** 에서만 등록됩니다.

**체크리스트**
- [ ] 홈 화면 아이콘이 보인다
- [ ] 앱 실행 시 상단 테마가 차콜색이다
- [ ] 비행기 모드에서 "오프라인 상태입니다" 안내가 뜬다 (흰 화면이 아님)

---

## 13. 운영 매뉴얼 (관리자)

### 13-1. 신규 회원 승인
1. 관리자 콘솔 → **회원** 탭 → `승인 대기` 필터
2. **승인** 또는 **거절**(사유 입력 → 회원에게 알림 전송)
3. 승인되면 회원은 즉시 퀘스트 참여 가능 (재로그인 불필요)

### 13-2. 사진 검수
1. **사진 검수** 탭 → `검수 대기` (오래된 순)
2. 썸네일 클릭 → **확대 모달**에서 번호판/현장 확인
3. **승인** → 포인트·스탬프 즉시 지급, 회원에게 알림
4. 여러 건은 체크박스로 선택 → **일괄 승인**
5. 반려 시 **사유 필수** — 회원은 홈 상단 반려 배너에서 사유를 보고 **원터치로 재제출**할 수 있습니다.

### 13-3. 승인 취소 (부정 인증)
1. **사진 검수** 탭 → `승인` 필터 → 해당 건 **승인 취소 · 포인트 회수**
2. 사유 입력 → 확정
3. 지급된 포인트와 스탬프가 정확히 회수되고, `point_logs` 에 `revoke` 이력이 남습니다. (되돌릴 수 없음)

### 13-4. 시즌 운영
1. **콘텐츠 → 시즌**: 이름·기간 입력 → "만든 즉시 현재 시즌으로 지정" 체크
2. **콘텐츠 → 스탬프**: 이모지·이름·희귀도 등록
3. **콘텐츠 → 퀘스트**: 유형(방문/특별사진/누적/완주/이벤트), 포인트, 스탬프, 제출 한도, 마감일 설정
4. 시즌이 끝나면 퀘스트 상태를 `종료` 로 바꾸고 새 시즌을 지정

> `누적 달성` 은 `누적 목표` 개수만큼 승인되면, `완주 보너스` 는 해당 시즌 스탬프를 모두 모으면 **자동 지급**됩니다. 별도 제출이 필요 없습니다.

### 13-4-1. 퀘스트 장소(길찾기) 적는 법
회원 화면의 **카카오맵 / 네이버지도 길찾기** 버튼은 퀘스트 장소를 다음 순서로 찾습니다.

1. **퀘스트 설명에 적힌 장소** — 설명 칸에 아래처럼 적으면 그대로 목적지가 됩니다. (한 줄 입력이라 문장 끝에 붙여도 됩니다)
   - `절 입구 주차장 인증. 📍 부산 해운대구 용궁길 86`
   - `장소: 부산 기장군 기장읍 시랑리`
   - `주소: 부산광역시 중구 중앙대로 1`
2. **스탬프 이름** — 설명이 없으면 연결된 스탬프 이름을 장소로 사용합니다. (예: `해동용궁사`, `감천문화마을`)
3. **퀘스트 이름** — 둘 다 없으면 퀘스트 이름에서 `방문 인증`, `야간 라이딩` 같은 꼬리말을 떼어 검색합니다.

> 장소가 전혀 없으면 상세 화면에 `장소 미등록` 으로 표시되고, 퀘스트 이름으로 지도 검색만 제공됩니다. 스탬프 이름을 실제 장소명으로 등록해 두면 대부분 해결됩니다.

### 13-5. 명단 백업
- **회원** 탭 → **CSV** : 아이디/닉네임/기종/역할/상태/포인트/가입일
- **사진 검수** 탭 → **CSV** : 제출/검수/반려 사유 전체
- **로그** 탭 → **CSV** : 관리자 작업 감사 기록
- 엑셀에서 바로 열립니다(UTF-8 BOM).

### 13-6. 비밀번호를 잊은 회원
가상 이메일을 쓰기 때문에 "비밀번호 재설정 메일"은 도착하지 않습니다. 운영진이 Supabase SQL Editor 에서 직접 재설정합니다.

```sql
-- pgcrypto 확장은 schema.sql 에서 이미 활성화되어 있습니다.
update auth.users
   set encrypted_password = crypt('임시비밀번호1234', gen_salt('bf'))
 where email = 'rider_kim@ridequest.local';
```
회원에게 임시 비밀번호를 전달하고, 로그인 후 마이페이지에서 변경하도록 안내하세요.

---

## 14. DB 구조

### 14-1. 테이블 관계

```
auth.users 1──1 profiles
profiles 1──N submissions N──1 quests N──1 seasons
profiles 1──N user_stamps N──1 stamps
quests   N──1 stamps            (완료 시 지급할 스탬프)
submissions 1──N point_logs     (승인/회수 이력)
profiles 1──N notifications
profiles 1──N admin_logs (actor / target)
```

### 14-2. 주요 컬럼

**profiles**
| 컬럼 | 타입 | 설명 |
| --- | --- | --- |
| `id` | uuid PK | `auth.users.id` 참조 |
| `username` | text UNIQUE | 아이디 (영문 소문자/숫자/`_` 3~20자) |
| `nickname` | text | 랭킹·도감 표시 이름 |
| `bike_model` | text | 오토바이 기종 |
| `avatar_url` | text | 프로필 사진 URL |
| `role` | enum | `member` / `admin` / `super_admin` |
| `status` | enum | `pending` / `approved` / `rejected` / `suspended` |
| `points` | int | 누적 포인트 (0 이상) |

**quests**
| 컬럼 | 설명 |
| --- | --- |
| `type` | `visit`(방문) · `special_photo`(특별사진) · `completion`(완주) · `cumulative`(누적) · `event`(이벤트) |
| `status` | `upcoming` / `active` / `completed` / `ended` |
| `points` | 승인 시 지급 포인트 |
| `stamp_id` | 승인 시 함께 지급할 스탬프 |
| `max_submissions` | 회원당 제출 가능 횟수 |
| `target_count` | 누적/완주 목표 수 |
| `is_public` | 회원 공개 여부 |
| `starts_at` / `ends_at` | 참여 가능 기간 |

**submissions**
| 컬럼 | 설명 |
| --- | --- |
| `image_path` | Storage 경로 (`{user_id}/{quest_id}/{timestamp}.jpg`) |
| `status` | `pending` / `approved` / `rejected` / `revoked` |
| `reject_reason` | 반려·취소 사유 |
| `reviewed_by` / `reviewed_at` | 검수 관리자·시각 |

### 14-3. RPC 함수

| 함수 | 권한 | 동작 |
| --- | --- | --- |
| `approve_submission(uuid)` | 관리자 | 상태 승인 → 스탬프 지급 → 포인트 적립 → `point_logs`·`admin_logs`·`notifications` 기록 → 자동 퀘스트/업적 판정 |
| `reject_submission(uuid, text)` | 관리자 | 반려 + 사유 필수 + 알림 |
| `revoke_submission(uuid, text)` | 관리자 | 승인 취소 → 포인트 정확 회수(음수 로그) → 스탬프 삭제 → 알림 |
| `resubmit_submission(uuid, text)` | 본인 | 반려된 제출물만 재제출 |
| `approve_member` / `reject_member` | 관리자 | 가입 승인/거절 + 알림 |
| `set_member_status` / `set_member_role` | 관리자 / 최고 관리자 | 상태·역할 변경 |
| `get_ranking(uuid)` | 승인 회원 | 시즌/전체 랭킹 계산 |
| `mark_notifications_read(uuid[])` | 본인 | 알림 읽음 처리 |

모든 관리자 RPC 는 함수 내부에서 `is_admin()` 을 재검사하므로, 클라이언트를 조작해도 권한을 넘을 수 없습니다.

---

## 15. 보안 설계

1. **RLS 전면 적용** — 12개 테이블 모두 `enable row level security`.
   - 승인된 회원(`status='approved'`)만 퀘스트/스탬프/공지 조회
   - 제출물은 본인 + 관리자만 조회
   - `admin_logs` 는 관리자만 SELECT
2. **민감 컬럼 보호** — `profiles` 의 `role`/`status`/`points` 는 컬럼 권한 + 트리거로 직접 수정 불가. 관리자 RPC 로만 변경.
3. **중복 보상 원천 차단**
   - `point_logs(submission_id) where type='earn'` 유니크 인덱스
   - `point_logs(submission_id) where type='revoke'` 유니크 인덱스 (이중 회수 차단)
   - `submissions(user_id, quest_id) where status in ('pending','approved')` 유니크 인덱스
   - RPC 내부 `FOR UPDATE` 행 잠금 + 상태 검사
4. **Storage 격리** — 비공개 버킷, 경로 첫 세그먼트가 본인 `auth.uid()` 인 경우에만 쓰기. 조회는 서명 URL(1시간).
5. **권한 상승 방지** — 역할 변경은 `super_admin` 만, 본인 역할/상태는 변경 불가.
6. **감사 추적** — 모든 관리자 조작이 `admin_logs` 에 actor/target/detail 로 기록.

---

## 16. 문제 해결 (FAQ)

**Q. 로그인하면 "아이디 또는 비밀번호가 올바르지 않습니다"**
- 아이디는 영문 소문자로 변환되어 저장됩니다. 대문자로 입력해도 자동 소문자 변환됩니다.
- Supabase **Authentication → Providers → Email → Confirm email** 이 꺼져 있는지 확인하세요. 켜져 있으면 가입 후 로그인이 막힙니다.
- Table Editor → profiles 에 해당 아이디 행이 있는지 확인. 없으면 `handle_new_user` 트리거가 생성되지 않은 것이므로 schema.sql 을 다시 실행하세요.

**Q. 가입 직후 "프로필을 불러오지 못했습니다"**
- schema.sql 의 트리거(`on_auth_user_created`)가 없을 수 있습니다. SQL Editor 에서 schema.sql 전체를 다시 실행하세요.
- 이미 만들어진 계정이면 profiles 에 행을 수동 추가:
  ```sql
  insert into public.profiles (id, username, nickname, status)
  select id, split_part(email,'@',1), split_part(email,'@',1), 'pending'
  from auth.users
  on conflict (id) do nothing;
  ```

**Q. 사진 업로드가 실패합니다**
- Storage 에 `quest-proofs` 버킷이 있는지, 파일이 8MB 이하인지 확인하세요. (앱이 800KB로 압축하지만 원본 형식이 HEIC면 브라우저가 읽지 못할 수 있습니다 → iPhone 설정 → 카메라 → 포맷 → **높은 호환성**)
- 한글 파일명은 자동으로 안전한 이름으로 변환됩니다.

**Q. 관리자 콘솔이 안 보입니다**
- profiles 의 `role` 이 `admin`/`super_admin` 이고 `status` 가 `approved` 여야 합니다. 변경 후 **로그아웃 → 로그인** 하면 반영됩니다.

**Q. 랭킹이 비어 있습니다**
- 승인된 회원이 1명 이상이어야 합니다. 시즌을 선택한 경우 해당 시즌에 적립된 포인트만 집계됩니다.

**Q. "new row violates row-level security policy"**
- 승인 상태가 아닌 계정으로 제출했거나, 본인 폴더가 아닌 경로에 업로드한 경우입니다. 관리자 콘솔에서 승인 상태를 확인하세요.

**Q. Vercel 배포 후 화면이 하얗습니다**
- 환경 변수 이름 오타(`NEXT_PUBLIC_` 누락) 또는 값 미입력이 가장 흔합니다. Vercel → Settings → Environment Variables 확인 후 **Redeploy**.

**Q. 사진이 안 보이고 "이미지를 불러올 수 없습니다"**
- 서명 URL 만료(1시간)입니다. 새로고침하면 재발급됩니다.

**Q. 무료 플랜 한도를 넘었습니다**
- Storage 1GB: 사진 약 1,200장. 오래된 시즌의 제출 사진은 Storage 에서 정리하고, 필요하면 `submissions` CSV 를 보관하세요.

---

## 17. 커스터마이징

### 색상 바꾸기
`tailwind.config.ts` 의 `charcoal` / `ember` 팔레트만 바꾸면 전체 UI 가 따라옵니다.
```ts
ember: { 500: '#F97316', ... }   // 포인트 색
charcoal: { 950: '#0B0D10', 900: '#14171D', ... }
```
`src/app/globals.css` 의 CSS 변수·그라디언트도 함께 조정하세요.

### 앱 이름·아이콘
- `src/app/layout.tsx` 의 `metadata` (title, description)
- `public/manifest.json` 의 `name`, `short_name`, `theme_color`
- `public/icons/*.png` 교체 (512·192·maskable·apple-touch)

### 로그인 도메인
`src/lib/supabase.ts` 의 `AUTH_EMAIL_DOMAIN` 을 바꾸면 가상 이메일 도메인이 바뀝니다. **이미 가입한 회원의 이메일도 함께 바꿔야** 하므로 운영 중에는 변경하지 마세요.

```sql
update auth.users set email = replace(email, '@ridequest.local', '@새도메인.local');
```

### 문구·포인트 정책
- 퀘스트 포인트/제출 한도는 관리자 콘솔에서 퀘스트별로 설정
- 업적 기준은 `achievements` 테이블에서 수정 (`condition_type`: `stamps`/`points`/`quests`)

---

## 라이선스

동호회 내부 운영 용도로 자유롭게 사용·수정하세요. 외부 공개 시 출처를 남겨 주세요.

---

## 18. v2 업데이트 (6대 기능)

### 18-1. 한눈에 보기

| 영역 | 화면 | 핵심 동작 |
| --- | --- | --- |
| 랭킹 고도화 | `/ranking` | 내 순위 카드, 위·아래 회원과 점수 차, 지난달 대비 변동, 공동 순위 |
| 업적 | `/achievements` (하단 탭) | 전체/달성/미달성, 진행률, 등급·조건·달성일, 달성 축하 팝업 |
| 명예의 전당 | `/hall-of-fame` | 역대 월간 1~3위·이벤트·특별 업적, 수상 횟수, 기록 보존 |
| 소셜 | `/feed`, `/members/[id]` | 활동 피드, 좋아요·댓글, 신고, 회원 프로필(공개 범위) |
| 알림 | 상단 종 · 마이페이지 | 좋아요·댓글·업적·월간랭킹 확정 알림 + 읽음 구분 |
| 관리자 | `/admin` | 업적 · 명예의 전당 · 소셜(신고/게시물/댓글) 관리 |

### 18-2. 월간 랭킹 자동 집계

- 처음 랭킹을 열 때 **지난달 집계가 없으면 자동으로 한 번** 생성됩니다(`ensure_last_month_snapshot`).
- 운영진은 관리자 → **명예의 전당 → 집계 실행**에서 원하는 달(`YYYY-MM`)을 다시 집계할 수 있습니다.
- 집계 결과는 `monthly_rankings` 에 보존되고 1~3위는 `hall_of_fame` 에 자동 등록됩니다(같은 달 재실행해도 중복 없음).
- 순위 기준: 그 달 획득 포인트 → 스탬프 수 → 가입일. 공동 순위는 `rank()` 로 처리합니다.

### 18-3. 업적 지급 흐름

1. 관리자 콘솔에서 업적(조건·기준값·보상·등급)을 만듭니다.
2. 퀘스트 승인(`approve_submission`) 시 서버가 `grant_achievements` 로 조건을 검사합니다.
3. 조건 충족 시 `user_achievements` 에 **한 번만** 기록 + 보상 포인트 + 알림 + 활동 피드 자동 글.
4. 앱은 아직 보지 않은 업적을 축하 팝업으로 보여줍니다(서버 지급 기록 기준).

조건 유형: `quests`(완료 퀘스트 수) · `stamps`(스탬프·배지 수) · `points`(누적 포인트) · `streak`(연속 활동 주) · `event`(이벤트 퀘스트 완료 수).

### 18-4. 신규 테이블 · 관계

```
profiles 1──N activity_posts 1──N post_likes
                            1──N post_comments
profiles 1──N content_reports (신고자)
profiles 1──N monthly_rankings (월별 스냅샷)
profiles 1──N hall_of_fame (수상 기록, 탈퇴 시 user_id=NULL·이름/사진 스냅샷 유지)
hall_of_fame 1──N hall_of_fame_logs (등록·수정·삭제 이력)
```

| 테이블 | 역할 |
| --- | --- |
| `monthly_rankings` | 월별 순위 스냅샷 (`unique(year_month, user_id)`) |
| `hall_of_fame` | 명예의 전당 기록 (닉네임·사진 스냅샷) |
| `hall_of_fame_logs` | 수정·삭제 이력(트리거 자동 기록) |
| `activity_posts` | 활동 피드 (자동/수동, 사진·배지·메타데이터, 좋아요·댓글 수) |
| `post_likes` | 좋아요 (`unique(post_id, user_id)`) |
| `post_comments` | 댓글 |
| `content_reports` | 게시물·댓글 신고 및 처리 이력 |

### 18-5. v2 RPC

| 함수 | 권한 | 동작 |
| --- | --- | --- |
| `get_ranking_v2(uuid)` | 승인 회원 | 누적/이번달 포인트, 지난달 순위·변동, 공동 순위(rank/dense_rank) |
| `get_achievement_progress(uuid)` | 본인/관리자 | 업적별 현재 값·기준값·달성일 |
| `get_member_profile(uuid)` | 승인 회원 | 프로필 통계·보유 업적 (비공개면 최소 정보만) |
| `snapshot_monthly_ranking(text)` | 관리자 | 지정 달 월간 집계 + 명예의 전당 등록 + 확정 알림 |
| `ensure_last_month_snapshot()` | 승인 회원 | 지난달 집계가 없을 때만 1회 생성 |
| `handle_content_report(uuid, text, text, boolean)` | 관리자 | 신고 상태·조치 기록, 대상 숨김/삭제 |
| `grant_achievements(uuid)` | 내부 | 업적 조건 검증·중복 방지·알림·피드 |

### 18-6. 보안 · 권한 요약

- 피드 글은 **본인 이름으로만** 작성할 수 있고, 자동 기록(`is_auto`)은 서버 함수만 만들 수 있습니다.
- 남의 글·댓글 수정/삭제는 차단되며, 삭제는 **작성자 본인(수동 글) 또는 관리자**만 가능합니다.
- 좋아요는 `unique(post_id, user_id)` 로 중복이 차단되고, 숨김 게시물은 작성자·관리자만 볼 수 있습니다.
- 포인트·역할·상태는 여전히 클라이언트에서 직접 바꿀 수 없습니다(컬럼 권한 + 트리거).
- 비공개 프로필은 `get_member_profile` 이 닉네임·사진만 반환합니다.
- 신고 처리·삭제·상태 변경은 `admin_logs` 와 `content_reports` 에 이력으로 남습니다.

### 18-7. PWA · 배포

- 서비스 워커 버전이 `ride-quest-v10` 으로 올라갔습니다. 배포 후 앱을 두 번 열면 새 셸로 교체됩니다.
- `git push origin main` → Vercel 자동 배포. DB는 위 `migration_v2.sql` 을 먼저 실행해야 새 화면에 실제 데이터가 보입니다.

**안전 장비 착용, 안전 운전 🏍️**
