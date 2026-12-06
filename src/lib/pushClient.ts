'use client';

/**
 * 푸시 발송 트리거 (v1.3.0 · 11번)
 *
 * 알림을 만든 화면(승인/반려·댓글·멘션 등)에서 fire-and-forget 으로 부릅니다.
 * - 관리자 승인/반려는 서버 액션이 아니라 DB RPC 라서, RPC 직후 이 함수가 큐를 깨웁니다.
 * - 실패해도 화면 동작에는 영향이 없고, 다음 호출 때 밀린 알림이 함께 나갑니다.
 */
export function triggerPushDispatch(): void {
  if (typeof window === 'undefined') return;
  try {
    void fetch('/api/push/send', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      keepalive: true,
    }).catch(() => {
      /* 무시 */
    });
  } catch {
    /* 무시 */
  }
}
