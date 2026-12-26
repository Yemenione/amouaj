import { getStorageAdapter } from './storageAdapter';

/**
 * Client-side photo validation & compression helper.
 * Routes every image upload through the decoupled StorageAdapter so you can
 * switch to any external storage provider (R2 / S3 / Bunny / custom API) later
 * without changing any UI component.
 */

export interface CompressOptions {
  maxWidth?: number;
  maxHeight?: number;
  maxSide?: number;
  quality?: number;
  maxBytes?: number;
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function isValidImageSrc(url?: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('https://') ||
    url.startsWith('http://') ||
    url.startsWith('/') ||
    url.startsWith('preset:') ||
    url.startsWith('data:image/')
  );
}

export async function compressImageFile(
  file: File,
  options: CompressOptions = {},
): Promise<string> {
  if (file.type.startsWith('video/')) {
    throw new Error('غير مسموح برفع الفيديوهات — يُسمح برفع الصور فقط.');
  }
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error('صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WebP.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('حجم الصورة كبير جداً (الحد الأقصى 15 ميجابايت قبل الضغط).');
  }

  const adapter = getStorageAdapter();
  const result = await adapter.uploadImage(file, options, () => compressImageInline(file, options));
  return result.url;
}

async function compressImageInline(
  file: File,
  options: CompressOptions = {},
): Promise<string> {
  const maxWidth = options.maxWidth ?? options.maxSide ?? 900;
  const maxHeight = options.maxHeight ?? options.maxSide ?? 900;
  const initialQuality = options.quality ?? 0.72;
  const maxBytes = options.maxBytes ?? 220_000;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
    el.src = dataUrl;
  });

  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;
  const ratio = Math.min(1, maxWidth / width, maxHeight / height);
  width = Math.max(1, Math.round(width * ratio));
  height = Math.max(1, Math.round(height * ratio));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر معالجة الصورة في المتصفح.');

  const tryEncode = (w: number, h: number, q: number, mime: string) => {
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(mime, q);
  };

  let out = tryEncode(width, height, initialQuality, 'image/webp');
  if (!out.startsWith('data:image/webp')) {
    out = tryEncode(width, height, initialQuality, 'image/jpeg');
  }

  let q = initialQuality - 0.14;
  let w = width;
  let h = height;
  while (out.length > maxBytes && q >= 0.32) {
    w = Math.max(320, Math.round(w * 0.84));
    h = Math.max(320, Math.round(h * 0.84));
    out = tryEncode(w, h, q, out.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg');
    q -= 0.12;
  }

  if (out.length > maxBytes * 1.25) {
    throw new Error('تعذر ضغط الصورة بما يكفي، يرجى اختيار صورة أصغر.');
  }
  return out;
}
