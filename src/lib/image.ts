// Shrink a photo/screenshot on the phone before it goes into the database (Spark plan: no file storage).
// Full size ≈ 1600 px on the long edge (marks stay readable on the projector), thumbnail ≈ 640 px.
import {LIMITS} from './types.ts';

/** Photos up to 100 MB (Mew, 25 Dec 2026; it was 40). Only the shrunk picture is uploaded. */
export const MAX_PHOTO_BYTES = 100 * 1024 * 1024;

export class ImageError extends Error {}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageError('unreadable'));
    };
    img.src = url;
  });
}

/** Drawn once at the size we keep: a 100 MB photo must not be decoded again for every try. */
function draw(src: CanvasImageSource, w0: number, h0: number, longEdge: number): HTMLCanvasElement {
  const scale = Math.min(1, longEdge / Math.max(w0, h0));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageError('canvas');
  ctx.fillStyle = '#ffffff'; // transparent PNG screenshots → white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toJpeg(src: HTMLCanvasElement, longEdge: number, quality: number, maxChars: number): string {
  let edge = longEdge;
  let q = quality;
  for (let attempt = 0; attempt < 20; attempt++) {
    const canvas = draw(src, src.width, src.height, edge);
    const url = canvas.toDataURL('image/jpeg', q);
    canvas.width = canvas.height = 0; // free the memory on older phones
    if (!url.startsWith('data:image/jpeg')) throw new ImageError('canvas');
    if (url.length <= maxChars) return url;
    if (q > 0.55) q -= 0.1;
    else edge = Math.round(Math.min(edge, Math.max(src.width, src.height)) * 0.85);
  }
  throw new ImageError('unreadable');
}

/** Returns JPEG data URLs for the full picture and its thumbnail. */
/** `card` = an introduction card's portrait: smaller, because 55 phones each load up to 55 of them. */
export async function prepareImage(file: Blob, card = false): Promise<{full: string; thumb: string}> {
  if (file.size > MAX_PHOTO_BYTES) throw new ImageError('too-big');
  const img = await loadImage(file); // iPhone Safari hands over HEIC photos as JPEG; others decode what they can
  if (!img.naturalWidth || !img.naturalHeight) throw new ImageError('unreadable');
  const edge = card ? 1200 : 1600;
  const small = draw(img, img.naturalWidth, img.naturalHeight, edge);
  img.src = '';
  const full = toJpeg(small, edge, 0.82, LIMITS.photoChars - 1000);
  const thumb = toJpeg(small, card ? 440 : 640, 0.72, card ? 70_000 : 130_000); // phones load every thumbnail after the reveal: keep them light
  return {full, thumb};
}
