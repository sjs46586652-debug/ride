/**
 * 앱 버전과 패치노트 — 홈 최상단 "패치노트" 배너/모달이 이 파일 하나만 읽습니다.
 *
 * 새 버전을 배포할 때는
 *   1) APP_VERSION 을 올리고 (예: '1.1.2')
 *   2) PATCH_NOTES 맨 위에 같은 version 의 항목을 추가하면 끝입니다.
 * 날짜는 'YYYY-MM-DD' 로 적고, 목록은 항상 최신순으로 정렬해 두세요.
 */

export const APP_VERSION = '1.1.2';

export const APP_NAME = 'Team Yuja';

export interface PatchNoteEntry {
  /** 앱 버전 (app.json / package.json 의 version 과 같게) */
  version: string;
  /** 배포일 YYYY-MM-DD */
  date: string;
  /** 한 줄 제목 */
  title: string;
  /** 이번 버전의 변경 사항 */
  highlights: string[];
}

/** 최신 버전이 맨 위 */
export const PATCH_NOTES: PatchNoteEntry[] = [
  {
    version: '1.1.2',
    date: '2026-12-06',
    title: '회원 프로필에 완료한 미션 · 획득 점수',
    highlights: [
      '회원 프로필에 “완료한 미션 · 획득 점수” 추가 — 언제 · 무슨 미션을 깨서 몇 점을 받았는지 최신순으로 보여줍니다 (최대 50건)',
      '마이 탭 “내 활동”에도 같은 내역 — 내가 받은 점수를 한눈에 확인',
      '실제 지급된 포인트로 표시 — 퀘스트 점수를 나중에 수정했거나 보너스 조정이 있었으면 실제 받은 점수로 표시',
      '비공개 프로필 보호 — 프로필을 비공개로 둔 회원의 미션 내역은 본인과 운영진만 볼 수 있습니다',
      '(DB) get_member_profile 업데이트 — 운영진이 SQL 패치를 실행하면 적용됩니다',
    ],
  },
  {
    version: '1.1.1',
    date: '2026-12-06',
    title: 'Team Yuja 브랜딩과 포인트·업적 정리',
    highlights: [
      'Team Yuja 브랜딩 · 유자 로고 적용 — 앱 이름·아이콘·색을 팀 정체성에 맞췄습니다',
      '포인트 회수 모달 오류 표시 · 멱등 처리 — 회수 실패 사유가 그대로 보이고, 같은 인증을 다시 회수해도 오류가 나지 않습니다',
      '업적 포인트 미지급(0P) 전환 — 업적은 배지와 명예로만 남고 포인트는 중복 지급되지 않습니다',
      '배포된 퀘스트 점수 수정 · 완료 회원 자동 반영 — 퀘스트 포인트를 바꾸면 이미 완료한 회원 점수에도 함께 반영됩니다',
      '홈 패치노트 추가 — 이 화면입니다. 앞으로 업데이트마다 여기에 기록됩니다',
    ],
  },
  {
    version: '1.1.0',
    date: '2026-12-06',
    title: '랭킹 고도화 · 업적 · 명예의 전당 · 활동 피드',
    highlights: [
      '랭킹 고도화 — 지난 순위 대비 ▲▼ 변동, 바로 위 회원과 점수 차, 월간 포인트',
      '업적 8종 · 달성 축하 팝업 — 조건을 채우면 배지가 열리고 축하 팝업이 뜹니다',
      '명예의 전당 — 역대 월간 1~3위와 이벤트 우승자를 시상대에 모았습니다',
      '활동 피드 — 좋아요 · 댓글 · 신고로 라이더들과 소통',
      '회원 프로필 공개 설정 — 프로필·포인트·기종 공개 범위를 직접 고를 수 있습니다',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-12-05',
    title: 'Team Yuja(구 RIDE QUEST) 스탬프투어 오픈',
    highlights: [
      'Team Yuja(구 RIDE QUEST) 스탬프투어 오픈',
      '퀘스트 사진 인증 · 관리자 검수 — 현장 사진을 올리면 운영진이 확인하고 포인트를 지급합니다',
      '스탬프 도감 · 랭킹 — 모은 스탬프를 도감에 채우고 랭킹으로 경쟁합니다',
    ],
  },
];

export const LATEST_PATCH_NOTE: PatchNoteEntry | null = PATCH_NOTES[0] ?? null;

export function patchNoteFor(version: string): PatchNoteEntry | null {
  return PATCH_NOTES.find((note) => note.version === version) ?? null;
}
