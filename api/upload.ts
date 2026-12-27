import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 4 * 1024 * 1024; // 4 MB safety ceiling

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function extFromType(mime: string): string {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'jpg';
}

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) {
    return sendJson(res, 503, { error: 'BLOB_NOT_CONFIGURED' });
  }

  const body = req.body || {};
  const dataUrl = String(body.dataUrl || '');
  const rawFolder = String(body.folder || 'media').replace(/[^a-zA-Z0-9/_-]/g, '').slice(0, 40) || 'media';

  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return sendJson(res, 400, { error: 'صيغة الصورة غير صالحة.' });
  }

  const contentType = match[1].toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) {
    return sendJson(res, 400, { error: 'نوع الملف غير مدعوم. يُسمح بالصور فقط.' });
  }

  let buffer: Buffer;
  try {
    buffer = Buffer.from(match[2], 'base64');
  } catch {
    return sendJson(res, 400, { error: 'تعذر قراءة بيانات الصورة.' });
  }

  if (buffer.length === 0 || buffer.length > MAX_BYTES) {
    return sendJson(res, 413, { error: 'حجم الصورة يتجاوز الحد المسموح (4MB).' });
  }

  const key = `${rawFolder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extFromType(contentType)}`;

  try {
    const blobRes = await fetch(`https://blob.vercel-storage.com/${key}`, {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': contentType,
        'x-add-random-suffix': '1',
      },
      body: new Uint8Array(buffer),
    });

    if (!blobRes.ok) {
      return sendJson(res, 502, { error: 'تعذر رفع الصورة إلى Vercel Blob.' });
    }

    const result = (await blobRes.json()) as { url?: string; pathname?: string };
    if (!result.url) {
      return sendJson(res, 502, { error: 'استجابة التخزين لا تحتوي على رابط.' });
    }

    return sendJson(res, 200, {
      url: result.url,
      key: result.pathname || key,
      provider: 'vercel-blob',
    });
  } catch {
    return sendJson(res, 500, { error: 'خطأ مؤقت أثناء رفع الصورة.' });
  }
}
