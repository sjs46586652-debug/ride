'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

type RatioMode = 'free' | '1:1' | '4:3';

interface ImageCropModalProps {
  file: File;
  defaultRatio?: RatioMode;
  title?: string;
  onCancel: () => void;
  onConfirm: (croppedFile: File) => void;
}

export function ImageCropModal({
  file,
  defaultRatio = '1:1',
  title = '보낼 범위 선택',
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const [ratio, setRatio] = useState<RatioMode>(defaultRatio);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    const img = new Image();
    img.onload = () => setImgEl(img);
    img.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file]);

  const handleRatioChange = (next: RatioMode) => {
    setRatio(next);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (ratio === 'free' && zoom <= 1) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setOffset({
      x: Math.max(-220, Math.min(220, dragRef.current.origX + dx)),
      y: Math.max(-220, Math.min(220, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  const handleConfirm = async () => {
    if (!imgEl) {
      onConfirm(file);
      return;
    }
    if (ratio === 'free' && zoom === 1 && offset.x === 0 && offset.y === 0) {
      onConfirm(file);
      return;
    }

    setBusy(true);
    try {
      const box = boxRef.current;
      const bw = box?.clientWidth || 300;
      const bh = box?.clientHeight || 300;

      const natW = imgEl.naturalWidth;
      const natH = imgEl.naturalHeight;

      // Base scale to fit/cover box
      const fitScale =
        ratio === 'free'
          ? Math.min(bw / natW, bh / natH)
          : Math.max(bw / natW, bh / natH);
      const totalScale = fitScale * zoom;

      const drawnW = natW * totalScale;
      const drawnH = natH * totalScale;
      const left = (bw - drawnW) / 2 + offset.x;
      const top = (bh - drawnH) / 2 + offset.y;

      // Map box [0..bw, 0..bh] back to source image coordinates
      const sx = Math.max(0, -left / totalScale);
      const sy = Math.max(0, -top / totalScale);
      const ex = Math.min(natW, (bw - left) / totalScale);
      const ey = Math.min(natH, (bh - top) / totalScale);
      const sw = Math.max(1, ex - sx);
      const sh = Math.max(1, ey - sy);

      const maxOut = 1600;
      const outScale = Math.min(1, maxOut / Math.max(sw, sh));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(sw * outScale));
      canvas.height = Math.max(1, Math.round(sh * outScale));
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        onConfirm(file);
        return;
      }
      ctx.drawImage(imgEl, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.9)
      );
      if (!blob) {
        onConfirm(file);
        return;
      }
      const cropped = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
        type: 'image/jpeg',
      });
      onConfirm(cropped);
    } finally {
      setBusy(false);
    }
  };

  const aspectClass =
    ratio === '1:1'
      ? 'aspect-square w-[min(72vw,280px)] max-h-full'
      : 'aspect-[4/3] w-[min(82vw,310px)] max-h-full';

  const modal = (
    <div className="fixed inset-0 z-[9999] flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-black px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-[max(16px,env(safe-area-inset-top))]">
      <div className="flex shrink-0 items-center justify-between">
        <div>
          <p className="text-sm font-extrabold text-white">{title}</p>
          <p className="text-[11px] text-steel">드래그해서 위치 이동 · 아래 슬라이더로 확대</p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-steel hover:text-white"
        >
          취소
        </button>
      </div>

      <div className="my-2 flex min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div
          ref={boxRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className={`${aspectClass} relative touch-none overflow-hidden rounded-2xl border-2 border-ember-500/80 bg-charcoal-950`}
        >
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewUrl}
              alt="자르기 미리보기"
              draggable={false}
              style={{
                transform: `translate(${offset.x}px, ${offset.y}px) scale(${zoom})`,
              }}
              className={`h-full w-full select-none ${ratio === 'free' ? 'object-contain' : 'object-cover'}`}
            />
          ) : null}
        </div>
      </div>

      <div className="shrink-0 space-y-2.5 rounded-2xl border border-white/10 bg-charcoal-900 p-3">
        <div className="flex items-center gap-2">
          {([
            ['free', '원본 전체'],
            ['1:1', '1:1 정사각'],
            ['4:3', '4:3 가로'],
          ] as Array<[RatioMode, string]>).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => handleRatioChange(mode)}
              className={`flex-1 rounded-xl py-2 text-[11.5px] font-bold transition ${
                ratio === mode
                  ? 'bg-ember-500 text-charcoal-950'
                  : 'border border-white/10 bg-white/[0.03] text-steel'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[11px] font-bold text-steel">확대</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-ember-500"
          />
          <span className="w-10 text-right text-[11px] font-bold text-ember-300">{zoom.toFixed(1)}x</span>
        </div>

        <button
          type="button"
          onClick={() => void handleConfirm()}
          disabled={busy}
          className="btn-primary w-full py-3 text-sm"
        >
          {busy ? '범위 적용 중…' : '이 범위로 선택 완료'}
        </button>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modal, document.body) : modal;
}
