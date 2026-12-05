// RIDE QUEST 공용 타입 — supabase/schema.sql 과 1:1 대응

export type UserRole = 'member' | 'admin' | 'super_admin';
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
  | 'system';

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
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
  quest?: Quest | null;
  profile?: Profile | null;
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

export interface Achievement {
  id: string;
  code: string;
  title: string;
  description: string | null;
  icon: string;
  condition_type: 'stamps' | 'points' | 'quests';
  threshold: number;
  points_reward: number;
  sort_order: number;
  created_at: string;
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
  user_id: string;
  nickname: string;
  avatar_url: string | null;
  bike_model: string | null;
  points: number;
  stamp_count: number;
  quest_count: number;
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

export function isSuperAdminRole(role?: UserRole | null): boolean {
  return role === 'super_admin';
}
