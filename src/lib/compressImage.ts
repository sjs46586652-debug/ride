/**
 * Canvas 기반 이미지 자동 압축 유틸
 * - 긴 변을 maxDimension(기본 1600px) 이내로 축소
 * - 품질을 단계적으로 낮추고, 그래도 크면 해상도를 줄여가며
 *   목표 용량(기본 800KB) 이하로 맞춥니다.
 * - EXIF 회전 정보를 반영해 세로 사진이 눕지 않게 처리합니다.
 */

export interface CompressOptions {
  /** 목표 최대 용량 (byte). 기본 800KB */
  maxBytes?: number;
  /** 긴 변 최대 픽셀. 기본 1600 */
  maxDimension?: number;
  /** 최저 JPEG 품질. 기본 0.42 */
  minQuality?: number;
  /** 결과 MIME. 기본 image/jpeg */
  mimeType?: 'image/jpeg' | 'image/webp';
}

export interface CompressResult {
  file: File;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
}

type Drawable = ImageBitmap | HTMLImageElement | HTMLCanvasElement;

const DEFAULT_MAX_BYTES = 800 * 1024; // 800KB
const DEFAULT_MAX_DIMENSION = 1600;

function isImage(file: File): boolean {
  return file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name);
}

async function loadDrawable(file: File): Promise<Drawable> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      /* Safari 구버전 등: fallback */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('이미지를 읽을 수 없습니다. 다른 사진을 선택해 주세요.'));
      img.src = url;
    });
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function drawToCanvas(source: Drawable, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('이 브라우저에서는 이미지 압축을 지원하지 않습니다.');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 투명 PNG 대비 흰 배경
  ctx.fillStyle = '#0B0D10';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('이미지 변환에 실패했습니다.'))),
      type,
      quality
    );
  });
}

function fitWithin(width: number, height: number, max: number) {
  const longest = Math.max(width, height);
  if (longest <= max) return { width, height };
  const ratio = max / longest;
  return { width: width * ratio, height: height * ratio };
}

function safeName(original: string, mime: string): string {
  const base = original.replace(/\.[^.]+$/, '').replace(/[^\w가-힣.-]+/g, '_').slice(0, 40);
  const ext = mime === 'image/webp' ? 'webp' : 'jpg';
  return `${base || 'ride-quest'}.${ext}`;
}

/**
 * 사진을 800KB 이하로 압축합니다. 이미 작으면 원본을 그대로 돌려줍니다.
 */
export async function compressImage(
  file: File,
  options: CompressOptions = {}
): Promise<CompressResult> {
  const {
    maxBytes = DEFAULT_MAX_BYTES,
    maxDimension = DEFAULT_MAX_DIMENSION,
    minQuality = 0.42,
    mimeType = 'image/jpeg',
  } = options;

  if (!isImage(file)) {
    throw new Error('이미지 파일만 업로드할 수 있습니다. (JPG/PNG/WebP)');
  }
  if (file.size === 0) {
    throw new Error('빈 파일입니다. 다른 사진을 선택해 주세요.');
  }

  const source = await loadDrawable(file);
  const naturalWidth = 'width' in source ? source.width : 0;
  const naturalHeight = 'height' in source ? source.height : 0;

  let { width, height } = fitWithin(naturalWidth, naturalHeight, maxDimension);
  let quality = 0.86;
  let canvas = drawToCanvas(source, width, height);
  let blob = await canvasToBlob(canvas, mimeType, quality);

  // 원본이 이미 충분히 작고 리사이즈도 필요 없으면 원본 유지
  const originalIsSmall = file.size <= maxBytes;
  const noResizeNeeded = naturalWidth <= maxDimension && naturalHeight <= maxDimension;
  if (originalIsSmall && noResizeNeeded && (file.type === 'image/jpeg' || file.type === 'image/png')) {
    if ('close' in source && typeof source.close === 'function') source.close();
    return {
      file,
      originalSize: file.size,
      compressedSize: file.size,
      width: naturalWidth,
      height: naturalHeight,
    };
  }

  let attempts = 0;
  while (blob.size > maxBytes && attempts < 10) {
    attempts += 1;
    if (quality > 0.5) {
      quality = Math.max(0.42, quality - 0.1);
    } else {
      width *= 0.85;
      height *= 0.85;
      canvas = drawToCanvas(source, width, height);
    }
    blob = await canvasToBlob(canvas, mimeType, quality);
  }

  if ('close' in source && typeof source.close === 'function') source.close();

  // 최후의 수단: 아주 큰 사진은 한 번 더 축소
  if (blob.size > maxBytes) {
    const smaller = fitWithin(canvas.width, canvas.height, Math.max(640, maxDimension / 2));
    canvas = drawToCanvas(canvas, smaller.width, smaller.height);
    blob = await canvasToBlob(canvas, mimeType, minQuality);
  }

  const outFile = new File([blob], safeName(file.name, mimeType), {
    type: mimeType,
    lastModified: Date.now(),
  });

  return {
    file: outFile,
    originalSize: file.size,
    compressedSize: outFile.size,
    width: canvas.width,
    height: canvas.height,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0KB';
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}
