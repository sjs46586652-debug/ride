// RIDE QUEST 공용 타입 — supabase/schema.sql 과 1:1 대응

export type UserRole = 'member' | 'staff' | 'admin' | 'super_admin';
export type UserStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export type QuestType = 'visit' | 'special_photo' | 'completion' | 'cumulative' | 'event';
export type QuestStatus = 'upcoming' | 'active' | 'completed' | 'ended';

export type SubmissionStatus = 'pending' | 'approved' | 'rejected' | 'revoked';
export type PointLogType = 'earn' | 'revoke' | 'adjust';

export type NotificationType =
  | 'submission_approved'
  | 'submission_rejected'
  | 'submission_revoked'
  | 'member_approved'
  | 'member_rejected'
  | 'quest_completed'
  | 'achievement'
  | 'notice'
  | 'system'
  | 'post_like'
  | 'post_comment'
  | 'ranking_finalized'
  | 'mention'
  | 'rival_chase';

export interface Profile {
  id: string;
  username: string;
  nickname: string;
  bike_model: string | null;
  avatar_url: string | null;
  role: UserRole;
  status: UserStatus;
  points: number;
  reject_reason: string | null;
  is_profile_public: boolean;
  equipped_title?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Season {
  id: string;
  title: string;
  description: string | null;
  start_date: string;
  end_date: string;
  is_current: boolean;
  cover_url: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Stamp {
  id: string;
  code: string;
  name: string;
  description: string | null;
  icon: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  season_id: string | null;
  sort_order: number;
  created_at: string;
}

export interface Quest {
  id: string;
  season_id: string | null;
  title: string;
  description: string | null;
  type: QuestType;
  status: QuestStatus;
  points: number;
  stamp_id: string | null;
  max_submissions: number;
  target_count: number | null;
  is_public: boolean;
  cover_url: string | null;
  region?: string | null;
  sub_region?: string | null;
  theme?: string | null;
  location_name?: string | null;
  /** v1.3.9 · 지도 검색용 장소명 (행동 서술 제거) */
  place?: string | null;
  /** v1.3.9 · 미션 장소 위도 — 없으면 거리 표시 안 함 */
  lat?: number | null;
  /** v1.3.9 · 미션 장소 경도 */
  lng?: number | null;
  /** v1.3.12 · 카드 아이콘 키 (없으면 테마 기본 아이콘) */
  icon_key?: string | null;
  sort_order: number;
  starts_at: string | null;
  ends_at: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  stamp?: Stamp | null;
  season?: Season | null;
}

export interface Submission {
  id: string;
  user_id: string;
  quest_id: string;
  image_path: string;
  memo: string | null;
  status: SubmissionStatus;
  reject_reason: string | null;
  like_count?: number;
  reviewed_by: string | null;
  reviewed_at: string | null;
  /** v1.3.8 · 승인 취소를 처리한 운영진 (reviewed_by 는 승인자) */
  revoked_by?: string | null;
  /** v1.3.8 · 승인 취소 처리 시각 */
  revoked_at?: string | null;
  created_at: string;
  updated_at: string;
  quest?: Quest | null;
  profile?: Profile | null;
  /** v1.3.8 · 승인·반려한 운영진 (submissions_reviewed_by_fkey 조인) */
  reviewer?: Pick<Profile, 'id' | 'nickname' | 'username'> | null;
  /** v1.3.8 · 승인 취소한 운영진 (submissions_revoked_by_fkey 조인) */
  revoker?: Pick<Profile, 'id' | 'nickname' | 'username'> | null;
}

export interface UserStamp {
  id: string;
  user_id: string;
  stamp_id: string;
  quest_id: string | null;
  submission_id: string | null;
  acquired_at: string;
  stamp?: Stamp | null;
}

export type AchievementTier = 'bronze' | 'silver' | 'gold' | 'platinum' | 'legend';
export type AchievementCategory = 'quest' | 'stamp' | 'point' | 'social' | 'event' | 'special';
export type AchievementCondition = 'stamps' | 'points' | 'quests' | 'streak' | 'event';

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string | null;
  icon: string;
  condition_type: AchievementCondition;
  threshold: number;
  points_reward: number;
  sort_order: number;
  tier: AchievementTier;
  image_url: string | null;
  category: AchievementCategory;
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface AchievementProgress {
  achievement_id: string;
  code: string;
  current_value: number;
  threshold: number;
  achieved_at: string | null;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  achievement_id: string;
  awarded_at: string;
  achievement?: Achievement | null;
}

export interface PointLog {
  id: string;
  user_id: string;
  type: PointLogType;
  amount: number;
  balance_after: number | null;
  reason: string | null;
  quest_id: string | null;
  submission_id: string | null;
  season_id: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Notice {
  id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  author_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface AdminLog {
  id: string;
  actor_id: string | null;
  action: string;
  target_user_id: string | null;
  target_submission_id: string | null;
  detail: Record<string, unknown>;
  created_at: string;
  actor?: Profile | null;
  target?: Profile | null;
}

export interface AppNotification {
  id: string;
  user_id: string;
  type: NotificationType;
  title: string;
  body: string | null;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface RankingRow {
  rank_no: number;
  dense_rank_no: number;
  user_id: string;
  nickname: string;
  avatar_url: string | null;
  bike_model: string | null;
  points: number;
  monthly_points: number;
  stamp_count: number;
  quest_count: number;
  prev_rank: number | null;
  rank_delta: number | null;
  is_new_entry: boolean;
  profile_public: boolean;
  equipped_title?: string | null;
  is_rival?: boolean;
  gap_to_above?: number | null;
  /** v1.3.0 · 연속 라이딩 인증 주 수 (🔥 N주 연속) */
  streak_weeks?: number | null;
}

// ── v1.3.0 추가 기능 ─────────────────────────────────────────

/** 연속 인증 스트릭 (get_my_streak / get_member_profile.streak) */
export interface StreakInfo {
  week_streak: number;
  month_streak: number;
  this_week_count: number;
  this_month_count: number;
  last_approved_at: string | null;
}

/** v1.4.1 · 홈 “최근 클리어” 한 줄 — get_recent_clears() 가 돌려주는 공개 요약 (사진 경로·메모 없음) */
export interface RecentClear {
  submission_id: string;
  user_id: string;
  nickname: string;
  avatar_url: string | null;
  equipped_title: string | null;
  quest_id: string | null;
  quest_title: string | null;
  quest_type: string | null;
  icon_key: string | null;
  points_earned: number;
  cleared_at: string;
}

/** 라이더 한줄 팁 (quest_tips) */
export type QuestTipType = 'parking' | 'holiday' | 'route' | 'general';

export interface QuestTip {
  id: string;
  quest_id: string;
  user_id: string;
  tip_type: QuestTipType;
  content: string;
  created_at: string;
  nickname: string;
  avatar_url: string | null;
  equipped_title: string | null;
  is_mine: boolean;
}

export const QUEST_TIP_LABEL: Record<QuestTipType, string> = {
  parking: '주차',
  holiday: '휴무',
  route: '노면·코스',
  general: '기타',
};

export const QUEST_TIP_ICON: Record<QuestTipType, string> = {
  parking: '🅿️',
  holiday: '🚫',
  route: '🛣️',
  general: '💬',
};

/** 1:1 버그 제보·건의함 (feedback_reports) */
export type FeedbackCategory = 'bug' | 'feature' | 'etc';
export type FeedbackStatus = 'open' | 'in_progress' | 'resolved';

export interface FeedbackReport {
  id: string;
  user_id: string;
  category: FeedbackCategory;
  title: string;
  content: string;
  app_version: string | null;
  platform: string | null;
  status: FeedbackStatus;
  admin_reply: string | null;
  replied_by: string | null;
  replied_at: string | null;
  created_at: string;
  updated_at?: string;
  profile?: { id: string; nickname: string; avatar_url: string | null } | null;
}

export const FEEDBACK_CATEGORY_LABEL: Record<FeedbackCategory, string> = {
  bug: '버그 신고',
  feature: '기능 건의',
  etc: '기타 문의',
};

export const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = {
  open: '접수',
  in_progress: '확인 중',
  resolved: '답변 완료',
};

// ── 소셜 (활동 피드) ─────────────────────────────────────────
export type ActivityPostType = 'manual' | 'quest_approved' | 'achievement' | 'ranking' | 'stamp';

export interface FeedAuthor {
  id: string;
  nickname: string;
  avatar_url: string | null;
  bike_model?: string | null;
  equipped_title?: string | null;
}

export interface PostComment {
  id: string;
  post_id: string;
  user_id: string;
  content: string;
  parent_id?: string | null;
  created_at: string;
  profile?: FeedAuthor | null;
  post?: { id: string; title: string } | null;
}

export interface ActivityPost {
  id: string;
  user_id: string;
  type: ActivityPostType;
  title: string;
  body: string | null;
  image_url: string | null;
  badge: string | null;
  quest_id: string | null;
  achievement_id: string | null;
  metadata: Record<string, unknown>;
  is_auto: boolean;
  is_hidden: boolean;
  like_count: number;
  comment_count: number;
  created_at: string;
  profile?: FeedAuthor | null;
  likes?: Array<{ user_id: string }>;
  comments?: PostComment[];
}

export interface ContentReport {
  id: string;
  reporter_id: string | null;
  target_type: 'post' | 'comment';
  target_id: string;
  post_id: string | null;
  reason: string;
  detail: string | null;
  status: 'pending' | 'reviewed' | 'actioned' | 'dismissed';
  action_taken: string | null;
  handled_by: string | null;
  handled_at: string | null;
  created_at: string;
  reporter?: FeedAuthor | null;
}

// ── 명예의 전당 ──────────────────────────────────────────────
export type HallCategory = 'monthly' | 'event' | 'achievement' | 'special';

export interface HallOfFameEntry {
  id: string;
  category: HallCategory;
  period_label: string;
  title: string;
  user_id: string | null;
  nickname_snapshot: string;
  avatar_snapshot: string | null;
  rank_no: number;
  points: number;
  badge: string | null;
  achievement_code: string | null;
  memo: string | null;
  is_visible: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface HallOfFameLog {
  id: string;
  hall_id: string | null;
  action: 'create' | 'update' | 'delete';
  actor_id: string | null;
  snapshot: Record<string, unknown>;
  created_at: string;
  actor?: { id: string; nickname: string } | null;
}

// ── 회원 프로필 (RPC 응답) ───────────────────────────────────
export interface MemberProfileResult {
  is_public: boolean;
  is_self?: boolean;
  profile: {
    id: string;
    nickname: string;
    avatar_url: string | null;
    bike_model?: string | null;
    role?: UserRole;
    created_at?: string;
    points?: number;
    equipped_title?: string | null;
  };
  stats?: {
    rank_no: number | null;
    stamp_count: number;
    quest_count: number;
    achievement_count: number;
    /** v1.3.0 · 연속 인증 (🔥 N주 연속) */
    week_streak?: number;
    month_streak?: number;
    this_week_count?: number;
    last_approved_at?: string | null;
  };
  /** v1.3.0 · 스트릭 상세 */
  streak?: StreakInfo;
  achievements?: Array<{
    code: string;
    title: string;
    icon: string;
    tier: AchievementTier;
    image_url: string | null;
    awarded_at: string;
  }>;
  /** 승인된 제출 기준 완료한 미션 내역 (최신순 최대 50건, 비공개 타인은 빈 배열) */
  completed_missions?: CompletedMission[];
}

/** get_member_profile 이 돌려주는 "언제 · 무슨 미션 · 몇 점" 한 줄 */
export interface CompletedMission {
  submission_id: string;
  quest_id: string;
  quest_title: string;
  points_earned: number;
  completed_at: string;
  /** v1.3.7 · 인증 사진(비공개 버킷 경로) · 메모 · 좋아요/댓글 */
  image_path?: string | null;
  memo?: string | null;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
}

export const TIER_LABEL: Record<AchievementTier, string> = {
  bronze: '브론즈',
  silver: '실버',
  gold: '골드',
  platinum: '플래티넘',
  legend: '레전드',
};

export const TIER_RING: Record<AchievementTier, string> = {
  bronze: 'from-amber-700/30 to-amber-500/10 border-amber-600/30 text-amber-300',
  silver: 'from-slate-400/25 to-slate-200/5 border-slate-300/30 text-slate-200',
  gold: 'from-amber-400/25 to-amber-200/5 border-amber-300/40 text-amber-300',
  platinum: 'from-sky-300/20 to-teal-200/5 border-sky-200/30 text-sky-200',
  legend: 'from-ember-500/30 to-fuchsia-400/10 border-ember-400/40 text-ember-300',
};

export const TIER_TONE: Record<AchievementTier, 'gray' | 'blue' | 'ember' | 'purple'> = {
  bronze: 'gray',
  silver: 'blue',
  gold: 'ember',
  platinum: 'blue',
  legend: 'purple',
};

export const CATEGORY_LABEL: Record<AchievementCategory, string> = {
  quest: '퀘스트',
  stamp: '스탬프',
  point: '포인트',
  social: '커뮤니티',
  event: '이벤트',
  special: '특별',
};

export const HALL_CATEGORY_LABEL: Record<HallCategory, string> = {
  monthly: '월간 랭킹',
  event: '특별 이벤트',
  achievement: '특별 업적',
  special: '특별 시상',
};

/** 업적 조건을 사람이 읽는 문장으로 */
export function achievementConditionText(
  condition: AchievementCondition,
  threshold: number
): string {
  switch (condition) {
    case 'quests':
      return `퀘스트 ${threshold}개 완료`;
    case 'stamps':
      return `스탬프·배지 ${threshold}개 획득`;
    case 'points':
      return `누적 ${threshold.toLocaleString('ko-KR')}P 달성`;
    case 'streak':
      return `${threshold}주 연속 활동`;
    case 'event':
      return `특별 이벤트 퀘스트 ${threshold}개 완료`;
    default:
      return `${threshold} 달성`;
  }
}

// ── 화면 라벨 ────────────────────────────────────────────────
export const QUEST_TYPE_LABEL: Record<QuestType, string> = {
  visit: '방문 인증',
  special_photo: '특별 사진',
  completion: '완주 보너스',
  cumulative: '누적 달성',
  event: '이벤트',
};

export const QUEST_TYPE_ICON: Record<QuestType, string> = {
  visit: '📍',
  special_photo: '📸',
  completion: '🏁',
  cumulative: '🔥',
  event: '🎪',
};

export const QUEST_STATUS_LABEL: Record<QuestStatus, string> = {
  upcoming: '오픈 예정',
  active: '진행 중',
  completed: '완료',
  ended: '종료',
};

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  pending: '검수 대기',
  approved: '승인 완료',
  rejected: '반려',
  revoked: '승인 취소',
};

export const ROLE_LABEL: Record<UserRole, string> = {
  member: '회원',
  staff: '스태프',
  admin: '관리자',
  super_admin: '최고 관리자',
};

export const STATUS_LABEL: Record<UserStatus, string> = {
  pending: '승인 대기',
  approved: '승인 완료',
  rejected: '가입 거절',
  suspended: '이용 정지',
};

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'admin' || role === 'super_admin';
}

export function isStaffRole(role?: UserRole | null): boolean {
  return role === 'staff' || role === 'admin' || role === 'super_admin';
}

/** 지역·테마 필터 (v1.2.0) */
export const QUEST_REGIONS = ['부산', '울산', '대구', '경남', '경북', '전국/기타'] as const;
export const QUEST_THEMES = ['명소·전망', '맛집·먹거리', '카페', '체험·사찰', '라이딩'] as const;

/** 기본 칭호 (DB default_titles() 와 동일) */
export const DEFAULT_TITLES = [
  '낭만라이더',
  '유유자적',
  '바람의 라이더',
  '새벽의 질주자',
  '길 위의 철학자',
  '초보탈출',
  '주말전사',
  '묵묵한 라이더',
  // v1.4.2 · 라이딩 유머 칭호 5종 + 동호회 유머 칭호 (4종 이름 변경)
  '커브의 제왕',
  '주유소 VIP',
  '우중바리 단골',
  '장거리 라이더',
  '길치인데 용감함',
  '바없찐',
];

export function isSuperAdminRole(role?: UserRole | null): boolean {
  return role === 'super_admin';
}
