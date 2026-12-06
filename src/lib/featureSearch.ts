/**
 * 기능 검색 카탈로그 (v1.3.3)
 *
 * 앱 안의 기능이 많아져서 "건의함이 어디 있지?", "알림 설정은?" 하는 분들이
 * 홈/헤더의 검색창에서 바로 찾아 이동할 수 있게 한 목록입니다.
 *
 * - title/description/keywords 를 모두 뒤져서 점수를 매깁니다.
 * - roles 가 있는 항목은 해당 권한(admin/super_admin/staff)에게만 노출됩니다.
 * - 새 기능이 생기면 여기에 한 줄 추가하면 웹·앱 검색창에 함께 나타납니다.
 */

import { isStaffRole, type UserRole } from './types';

export type FeatureGroup = 'main' | 'my' | 'admin';

export interface FeatureItem {
  id: string;
  /** 검색 결과에 보이는 기능 이름 */
  title: string;
  /** 어디에 있는지 한 줄 설명 */
  description: string;
  icon: string;
  /** 동의어·오타·관련 낱말 */
  keywords: string[];
  /** 이동할 주소 */
  href: string;
  group: FeatureGroup;
  /** 카테고리 칩 (예: 홈, 마이페이지, 관리자) */
  location: string;
  /** 빈 검색창에서 보여 줄 자주 찾는 기능 */
  popular?: boolean;
  /** 지정하면 이 권한에게만 노출 */
  roles?: UserRole[];
  /** 이동 뒤에 모달을 열어야 하는 기능 (이용 가이드 · 패치노트) */
  openEvent?: 'guide' | 'patchnotes';
}

export const FEATURE_GROUP_LABEL: Record<FeatureGroup, string> = {
  main: '둘러보기',
  my: '마이페이지',
  admin: '관리자 콘솔',
};

export const FEATURE_GROUP_ORDER: FeatureGroup[] = ['main', 'my', 'admin'];

const ADMIN_ROLES: UserRole[] = ['admin', 'super_admin'];
const STAFF_ROLES: UserRole[] = ['staff', 'admin', 'super_admin'];

export const FEATURES: FeatureItem[] = [
  // ── 둘러보기 ────────────────────────────────────────────────
  {
    id: 'home',
    title: '홈 대시보드',
    description: '오늘의 시즌 진행률·내 포인트·마감 임박 퀘스트를 한눈에',
    icon: '🏠',
    keywords: ['홈', '대시보드', '메인', '시작', '오늘', '요약'],
    href: '/',
    group: 'main',
    location: '홈',
  },
  {
    id: 'quests',
    title: '퀘스트 목록',
    description: '지역·테마로 미션을 골라 사진 인증에 도전',
    icon: '📍',
    keywords: ['퀘스트', '미션', '코스', '스탬프투어', '지역', '테마', '라이딩', '부산', '경남'],
    href: '/quests',
    group: 'main',
    location: '퀘스트 탭',
  },
  {
    id: 'ranking',
    title: '랭킹',
    description: '이번 시즌 순위·라이벌·월간 포인트 확인',
    icon: '🏆',
    keywords: ['랭킹', '순위', '등수', '라이벌', '포인트', '1위', '경쟁'],
    href: '/ranking',
    group: 'main',
    location: '랭킹 탭',
  },
  {
    id: 'achievements',
    title: '업적',
    description: '배지를 모으고 칭호를 장착',
    icon: '🏅',
    keywords: ['업적', '배지', '칭호', '달성', '훈장'],
    href: '/achievements',
    group: 'main',
    location: '업적 탭',
  },
  {
    id: 'hall',
    title: '명예의 전당',
    description: '역대 월간 우승자와 이벤트 수상자를 시상대에서',
    icon: '👑',
    keywords: ['명예', '전당', '역대', '우승', '수상', '1위', '랭킹'],
    href: '/hall-of-fame',
    group: 'main',
    location: '명예의 전당',
    popular: true,
  },
  {
    id: 'stamps',
    title: '스탬프 도감',
    description: '모은 스탬프를 도감에서 확인하고 빈 칸을 채우기',
    icon: '🗂️',
    keywords: ['도감', '스탬프', '배지', '수집', '완성률', '빈칸'],
    href: '/stamps',
    group: 'main',
    location: '스탬프 도감',
    popular: true,
  },
  {
    id: 'feed',
    title: '활동 피드',
    description: '라이더들의 인증샷·좋아요·댓글로 소통',
    icon: '📸',
    keywords: ['피드', '소통', '좋아요', '댓글', '사진', '게시글', '라이딩', '공유'],
    href: '/feed',
    group: 'main',
    location: '활동 피드',
  },
  {
    id: 'guide',
    title: '이용 가이드',
    description: '처음이라면 4단계 — 퀘스트 → 인증 → 검수 → 랭킹',
    icon: '❓',
    keywords: ['가이드', '도움말', '사용법', '설명서', '처음', '튜토리얼', '초보', '방법'],
    href: '/?open=guide',
    group: 'main',
    location: '홈 · 마이페이지',
    popular: true,
    openEvent: 'guide',
  },
  {
    id: 'patchnotes',
    title: '패치노트',
    description: '버전별 새 기능과 업데이트 내역 (현재 버전 확인)',
    icon: '📋',
    keywords: ['패치', '업데이트', '버전', '신기능', '릴리스', '변경', '내역'],
    href: '/?open=patchnotes',
    group: 'main',
    location: '홈 최상단',
    openEvent: 'patchnotes',
  },
  {
    id: 'notices',
    title: '공지사항',
    description: '운영진이 올린 시즌·이벤트 안내',
    icon: '📢',
    keywords: ['공지', '안내', '운영진', '이벤트', '소식'],
    href: '/#notices',
    group: 'main',
    location: '홈 아래',
  },

  // ── 마이페이지 ──────────────────────────────────────────────
  {
    id: 'my-profile',
    title: '내 프로필 · 프로필 수정',
    description: '닉네임·기종·프로필 사진과 공개 범위 바꾸기',
    icon: '👤',
    keywords: ['프로필', '닉네임', '기종', '사진', '공개', '수정', '내정보', '마이'],
    href: '/mypage?section=profile',
    group: 'my',
    location: '마이페이지',
  },
  {
    id: 'my-push',
    title: '푸시 알림 설정',
    description: '승인·반려·댓글 소식을 폰 상단 알림으로',
    icon: '🔔',
    keywords: ['알림', '푸시', '상단', '소리', '브라우저', '켜기', '끄기', '설정'],
    href: '/mypage?section=push',
    group: 'my',
    location: '마이페이지',
    popular: true,
  },
  {
    id: 'my-notifications',
    title: '알림 목록',
    description: '내가 받은 알림을 최근 순으로 확인',
    icon: '📥',
    keywords: ['알림', '소식', '읽음', '안읽음', '목록'],
    href: '/mypage?section=notifications',
    group: 'my',
    location: '마이페이지',
  },
  {
    id: 'my-submissions',
    title: '내 제출 내역',
    description: '검수중·승인·반려된 인증 사진과 반려 사유',
    icon: '📷',
    keywords: ['제출', '인증', '검수', '반려', '사진', '재제출', '내역', '기록', '로그'],
    href: '/mypage?section=submissions',
    group: 'my',
    location: '마이페이지',
  },
  {
    id: 'my-missions',
    title: '완료한 미션 · 획득 점수',
    description: '언제 어떤 미션으로 몇 점을 받았는지',
    icon: '✅',
    keywords: ['완료', '미션', '점수', '포인트', '기록', '인증카드'],
    href: '/mypage?section=missions',
    group: 'my',
    location: '마이페이지',
  },
  {
    id: 'my-points',
    title: '포인트 내역',
    description: '적립·회수된 포인트와 잔액 흐름',
    icon: '🪙',
    keywords: ['포인트', '적립', '회수', '내역', '잔액', 'P'],
    href: '/mypage?section=points',
    group: 'my',
    location: '마이페이지',
  },
  {
    id: 'feedback',
    title: '건의함',
    description: '버그·불편·기능 제안을 남기고 운영진 답변 확인',
    icon: '🐞',
    keywords: ['건의', '제보', '버그', '문의', '피드백', '고객센터', '불편', '오류', '신고', '제안'],
    href: '/mypage?section=feedback',
    group: 'my',
    location: '마이페이지',
    popular: true,
  },
  {
    id: 'password-help',
    title: '비밀번호를 잊었을 때',
    description: '운영진에게 문의해 임시 비밀번호를 받습니다 (건의함)',
    icon: '🔑',
    keywords: ['비밀번호', '패스워드', '재설정', '초기화', '아이디', '로그인', '문의', '잠김', '분실'],
    href: '/mypage?section=feedback',
    group: 'my',
    location: '마이페이지 · 운영진',
  },
  {
    id: 'my-app',
    title: '앱 설치 · 로그아웃',
    description: '홈 화면에 앱으로 설치하고, 내 정보 인쇄·로그아웃',
    icon: '📲',
    keywords: ['앱', '설치', '홈화면', '로그아웃', '인쇄', '버전', 'PWA'],
    href: '/mypage?section=app',
    group: 'my',
    location: '마이페이지',
  },

  // ── 관리자 콘솔 (권한별) ────────────────────────────────────
  {
    id: 'admin-overview',
    title: '관리자 대시보드',
    description: '가입 승인·검수·신고·건의 대기 건수 한눈에',
    icon: '📊',
    keywords: ['관리자', '대시보드', '현황', '요약', '운영'],
    href: '/admin?tab=overview',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-reviews',
    title: '사진 검수',
    description: '제출된 인증 사진을 승인하거나 반려',
    icon: '🖼️',
    keywords: ['검수', '사진', '승인', '반려', '인증', '검수함'],
    href: '/admin?tab=reviews',
    group: 'admin',
    location: '관리자 콘솔',
    roles: STAFF_ROLES,
  },
  {
    id: 'admin-members',
    title: '회원 관리',
    description: '가입 승인·포인트 조정·권한 변경',
    icon: '👥',
    keywords: ['회원', '가입', '승인', '포인트', '권한', '스태프', '정지', '관리', '비밀번호', '초기화', '재설정'],
    href: '/admin?tab=members',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-content',
    title: '콘텐츠 · 퀘스트 관리',
    description: '퀘스트·스탬프·시즌·공지를 추가하고 수정',
    icon: '🗺️',
    keywords: ['콘텐츠', '퀘스트', '추가', '스탬프', '시즌', '공지', '관리'],
    href: '/admin?tab=content',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-achievements',
    title: '업적 관리',
    description: '업적 조건과 칭호를 만들고 수정',
    icon: '🏅',
    keywords: ['업적', '칭호', '배지', '관리'],
    href: '/admin?tab=achievements',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-hall',
    title: '명예의 전당 관리',
    description: '월간 우승자·이벤트 수상자 등록',
    icon: '🏆',
    keywords: ['명예', '전당', '우승', '수상', '등록', '관리'],
    href: '/admin?tab=hall',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-social',
    title: '소셜 · 신고 관리',
    description: '피드 신고 처리와 게시글 관리',
    icon: '💬',
    keywords: ['소셜', '신고', '피드', '게시글', '차단', '관리'],
    href: '/admin?tab=social',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-feedback',
    title: '건의함 답변',
    description: '회원이 남긴 건의·버그 제보에 답변하고 상태 변경',
    icon: '🐞',
    keywords: ['건의', '답변', '제보', '버그', '문의', '피드백', '처리', '관리자'],
    href: '/admin?tab=feedback',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-settle',
    title: '시즌 결산 · CSV',
    description: '순위·포인트·스탬프를 엑셀용 CSV로 내려받기',
    icon: '📄',
    keywords: ['결산', '시즌', 'CSV', '엑셀', '내려받기', '정산'],
    href: '/admin?tab=settle',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
  {
    id: 'admin-logs',
    title: '관리 로그',
    description: '운영진이 처리한 승인·조정 기록',
    icon: '📜',
    keywords: ['로그', '기록', '이력', '감사', '관리'],
    href: '/admin?tab=logs',
    group: 'admin',
    location: '관리자 콘솔',
    roles: ADMIN_ROLES,
  },
];

/** 로그인한 사람의 권한에 보이는 항목만 */
export function visibleFeatures(role?: UserRole | null): FeatureItem[] {
  return FEATURES.filter((item) => (item.roles ? isStaffRole(role) && item.roles.includes(role as UserRole) : true));
}

export const POPULAR_FEATURE_IDS = ['feedback', 'guide', 'hall', 'my-push', 'stamps'];

export function popularFeatures(role?: UserRole | null): FeatureItem[] {
  const visible = visibleFeatures(role);
  return POPULAR_FEATURE_IDS.map((id) => visible.find((item) => item.id === id)).filter(
    (item): item is FeatureItem => Boolean(item)
  );
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/\s+/g, '');
}

function scoreTerm(item: FeatureItem, term: string): number {
  const title = normalize(item.title);
  const keywords = item.keywords.map(normalize);
  const description = normalize(item.description);
  const location = normalize(item.location);

  let score = 0;
  if (title === term) score = Math.max(score, 120);
  else if (title.startsWith(term)) score = Math.max(score, 100);
  else if (title.includes(term)) score = Math.max(score, 70);

  if (keywords.includes(term)) score = Math.max(score, 90);
  else if (keywords.some((word) => word.startsWith(term))) score = Math.max(score, 60);
  else if (keywords.some((word) => word.includes(term))) score = Math.max(score, 40);

  if (description.includes(term)) score = Math.max(score, 12);
  if (location.includes(term)) score = Math.max(score, 8);

  return score;
}

/** 검색어가 비어 있으면 권한에 맞는 전체 목록을 그대로 돌려줍니다. */
export function searchFeatures(query: string, role?: UserRole | null): FeatureItem[] {
  const items = visibleFeatures(role);
  const terms = query
    .trim()
    .split(/\s+/)
    .map(normalize)
    .filter(Boolean);

  if (terms.length === 0) return items;

  const scored: Array<{ item: FeatureItem; score: number }> = [];
  for (const item of items) {
    let total = 0;
    let matchedAll = true;
    for (const term of terms) {
      const score = scoreTerm(item, term);
      if (score === 0) {
        matchedAll = false;
        break;
      }
      total += score;
    }
    if (matchedAll) scored.push({ item, score: total });
  }

  return scored.sort((a, b) => b.score - a.score || a.item.title.length - b.item.title.length).map((row) => row.item);
}
