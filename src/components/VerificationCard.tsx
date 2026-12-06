'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal } from './ui';

/**
 * 인증 카드 (v1.3.0 · 15번)
 * 승인된 미션을 다크+오렌지 Team Yuja 카드 이미지(PNG, 1080×1350)로 만들어
 * 단톡방·인스타에 바로 공유하거나 저장합니다. (HTML5 Canvas · 서버 업로드 없음)
 */

export interface VerificationCardData {
  nickname: string;
  title?: string | null;
  questTitle: string;
  region?: string | null;
  points: number;
  completedAt?: string | null;
  stampName?: string | null;
}

const W = 1080;
const H = 1350;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let line = '';
  for (const char of chars) {
    const next = line + char;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = char;
      if (lines.length === maxLines) break;
    } else {
      line = next;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines) {
    const joined = lines.join('');
    if (joined.length < text.length) {
      let last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
      lines[maxLines - 1] = `${last}…`;
    }
  }
  return lines;
}

function formatKoreanDate(value?: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`;
}

async function loadLogo(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = '/brand-yuja.png';
  });
}

export async function renderVerificationCard(data: VerificationCardData): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이미지를 만들 수 없습니다.');

  // 배경
  ctx.fillStyle = '#0B0D10';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, -60, 40, W * 0.85, -60, 900);
  glow.addColorStop(0, 'rgba(249,115,22,0.38)');
  glow.addColorStop(0.55, 'rgba(249,115,22,0.10)');
  glow.addColorStop(1, 'rgba(11,13,16,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 테두리
  ctx.strokeStyle = 'rgba(249,115,22,0.35)';
  ctx.lineWidth = 4;
  roundRect(ctx, 28, 28, W - 56, H - 56, 40);
  ctx.stroke();

  // 상단 로고 + 브랜드
  const logo = await loadLogo();
  if (logo) {
    ctx.save();
    roundRect(ctx, 84, 96, 128, 128, 30);
    ctx.clip();
    ctx.drawImage(logo, 84, 96, 128, 128);
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 3;
    roundRect(ctx, 84, 96, 128, 128, 30);
    ctx.stroke();
  } else {
    ctx.fillStyle = '#F97316';
    roundRect(ctx, 84, 96, 128, 128, 30);
    ctx.fill();
    ctx.fillStyle = '#0B0D10';
    ctx.font = '900 54px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('유자', 148, 162);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 54px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText('TEAM YUJA', 248, 166);
  ctx.fillStyle = 'rgba(251,146,60,0.95)';
  ctx.font = '800 26px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText('RIDE QUEST · STAMP TOUR', 250, 210);

  // MISSION CLEAR
  ctx.fillStyle = '#FB923C';
  ctx.font = '900 34px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText('MISSION CLEAR', 84, 372);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(84, 396, W - 168, 3);

  // 미션 제목
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '900 76px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const titleLines = wrapText(ctx, data.questTitle, W - 168, 2);
  let y = 500;
  for (const line of titleLines) {
    ctx.fillText(line, 84, y);
    y += 92;
  }

  // 지역 · 스탬프
  const meta = [data.region, data.stampName ? `🎫 ${data.stampName}` : null].filter(Boolean).join('  ·  ');
  if (meta) {
    ctx.fillStyle = 'rgba(245,246,247,0.65)';
    ctx.font = '700 34px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    ctx.fillText(meta, 84, y + 10);
  }

  // 포인트 박스
  const boxY = 720;
  const boxH = 210;
  const boxGradient = ctx.createLinearGradient(84, boxY, W - 84, boxY + boxH);
  boxGradient.addColorStop(0, 'rgba(249,115,22,0.28)');
  boxGradient.addColorStop(1, 'rgba(249,115,22,0.06)');
  ctx.fillStyle = boxGradient;
  roundRect(ctx, 84, boxY, W - 168, boxH, 34);
  ctx.fill();
  ctx.strokeStyle = 'rgba(249,115,22,0.45)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '800 28px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText('획득 포인트', 132, boxY + 66);
  ctx.fillStyle = '#FDBA74';
  ctx.font = '900 104px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText(`+${data.points.toLocaleString('ko-KR')}P`, 128, boxY + 172);

  // 닉네임 · 완료일
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '900 44px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const nameLine = data.title ? `${data.nickname}  ${data.title}` : data.nickname;
  const nameLines = wrapText(ctx, nameLine, W - 168, 1);
  ctx.fillText(nameLines[0] ?? data.nickname, 84, 1070);

  ctx.fillStyle = 'rgba(245,246,247,0.55)';
  ctx.font = '700 30px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText(`완료일 ${formatKoreanDate(data.completedAt)}`, 84, 1122);

  // 하단 브랜드 라인
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.fillRect(84, 1176, W - 168, 2);
  ctx.fillStyle = 'rgba(251,146,60,0.9)';
  ctx.font = '800 28px system-ui, -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  ctx.fillText('team-yuja · ride-ride18.vercel.app', 84, 1240);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('이미지 변환에 실패했습니다.'));
    }, 'image/png');
  });
}

export function VerificationCardModal({
  open,
  data,
  onClose,
}: {
  open: boolean;
  data: VerificationCardData | null;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (!open || !data) return;
    let alive = true;
    setUrl(null);
    setError(null);
    setNotice(null);
    void renderVerificationCard(data)
      .then((blob) => {
        if (!alive) return;
        blobRef.current = blob;
        setUrl(URL.createObjectURL(blob));
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof Error ? err.message : '카드 생성에 실패했습니다.');
      });
    return () => {
      alive = false;
    };
  }, [open, data]);

  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);

  const fileName = `team-yuja-${(data?.questTitle ?? 'mission').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 24)}-${formatKoreanDate(data?.completedAt).replace(/\./g, '')}.png`;

  const download = useCallback(() => {
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setNotice('이미지를 저장했습니다. 단톡방·인스타에 올려 보세요!');
  }, [url, fileName]);

  const share = useCallback(async () => {
    const blob = blobRef.current;
    if (!blob) return;
    const file = new File([blob], fileName, { type: 'image/png' });
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    if (nav && typeof nav.share === 'function' && typeof nav.canShare === 'function' && nav.canShare({ files: [file] })) {
      try {
        await nav.share({
          files: [file],
          title: 'Team Yuja 인증 카드',
          text: `${data?.questTitle ?? '미션'} 완료! ${data?.points ?? 0}P 적립 🏍️`,
        });
        return;
      } catch {
        return; // 사용자가 공유 취소
      }
    }
    download();
    setNotice('이 브라우저는 이미지 공유를 지원하지 않아 파일로 저장했습니다.');
  }, [data, fileName, download]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="🖼️ 인증 카드"
      size="md"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={download} disabled={!url} className="btn-ghost flex-1 py-2.5 text-[12.5px] disabled:opacity-40">
            ⬇️ 저장
          </button>
          <button type="button" onClick={() => void share()} disabled={!url} className="btn-primary flex-1 py-2.5 text-[12.5px] disabled:opacity-40">
            📤 공유
          </button>
        </div>
      }
    >
      {error ? (
        <p className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-2.5 text-[12px] text-rose-200">{error}</p>
      ) : url ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={url} alt="인증 카드 미리보기" className="w-full rounded-2xl border border-white/10" />
      ) : (
        <div className="skeleton aspect-[4/5] w-full rounded-2xl" />
      )}
      {notice ? <p className="mt-2 text-center text-[11px] font-semibold text-emerald-300">{notice}</p> : null}
      <p className="mt-2 text-center text-[10.5px] leading-relaxed text-steel">
        카드를 길게 눌러 저장해도 됩니다. 인스타 스토리·단톡방에 바로 올려 보세요.
      </p>
    </Modal>
  );
}

/** 완료한 미션 옆에 붙는 "🖼️ 인증 카드 저장" 버튼 */
export function CertCardButton({
  data,
  className,
  label = '인증 카드',
}: {
  data: VerificationCardData;
  className?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        className={
          className ??
          'inline-flex items-center gap-1 rounded-lg border border-ember-500/30 bg-ember-500/10 px-2 py-1 text-[10.5px] font-extrabold text-ember-200 transition hover:bg-ember-500/20'
        }
      >
        🖼️ {label}
      </button>
      <VerificationCardModal open={open} data={data} onClose={() => setOpen(false)} />
    </>
  );
}
