export type AdminTab =
  | 'overview'
  | 'members'
  | 'reviews'
  | 'content'
  | 'achievements'
  | 'hall'
  | 'social'
  | 'feedback'
  | 'settle'
  | 'logs';

export const ADMIN_ACTION_LABEL: Record<string, string> = {
  approve_submission: '사진 승인',
  reject_submission: '사진 반려',
  revoke_submission: '승인 취소',
  approve_member: '가입 승인',
  reject_member: '가입 거절',
  set_member_status: '회원 상태 변경',
  set_member_role: '역할 변경',
  handle_content_report: '신고 처리',
  reply_feedback: '건의함 답변',
};

export const STATUS_TONE: Record<string, 'green' | 'blue' | 'red' | 'gray' | 'ember'> = {
  pending: 'blue',
  approved: 'green',
  rejected: 'red',
  revoked: 'gray',
  suspended: 'red',
};
