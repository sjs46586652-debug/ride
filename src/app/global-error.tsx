'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ko">
      <body style={{ background: '#0B0D10', color: '#F5F7FA', fontFamily: 'sans-serif', margin: 0 }}>
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            textAlign: 'center',
          }}
        >
          <p style={{ fontSize: 44, margin: 0 }}>🔧</p>
          <h1 style={{ fontSize: 20, fontWeight: 800, marginTop: 16 }}>잠시 문제가 생겼습니다</h1>
          <p style={{ fontSize: 13, color: '#8A93A3', marginTop: 8, maxWidth: 320, lineHeight: 1.6 }}>
            {error.message || '알 수 없는 오류입니다. 잠시 후 다시 시도해 주세요.'}
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 24,
              background: '#F97316',
              color: '#0B0D10',
              border: 0,
              borderRadius: 12,
              padding: '12px 20px',
              fontWeight: 800,
              fontSize: 13,
            }}
          >
            다시 시도
          </button>
        </div>
      </body>
    </html>
  );
}
