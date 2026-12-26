type ReqLike = {
  query?: Record<string, string | string[] | undefined>;
  headers?: Record<string, string | string[] | undefined>;
};

type ResLike = {
  status: (code: number) => ResLike;
  setHeader: (key: string, value: string) => void;
  send: (body: string) => void;
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getHeader(headers: ReqLike['headers'], key: string): string {
  const val = headers?.[key.toLowerCase()];
  if (Array.isArray(val)) return val[0] || '';
  return val || '';
}

export default async function handler(req: ReqLike, res: ResLike) {
  const rawRoom = req.query?.room;
  const roomId = String(Array.isArray(rawRoom) ? rawRoom[0] : rawRoom || '').replace(/[^a-zA-Z0-9_-]/g, '');

  const host = getHeader(req.headers, 'x-forwarded-host') || getHeader(req.headers, 'host') || 'www.maoouj.space';
  const proto = getHeader(req.headers, 'x-forwarded-proto') || 'https';
  const origin = `${proto}://${host}`;
  const shareUrl = roomId ? `${origin}/r/${encodeURIComponent(roomId)}` : `${origin}/`;
  const targetUrl = roomId ? `${origin}/?room=${encodeURIComponent(roomId)}` : `${origin}/`;

  let title = 'موج لايف — غرف دردشة صوتية عربية وهدايا VIP';
  let description =
    'انضم إلى أروع المجالس والغرف الصوتية المباشرة، تحدث مع الأصدقاء، وأرسل الهدايا المتحركة على موج لايف.';
  let imageUrl = `${origin}/logo.jpg`;

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;

  if (roomId && supabaseUrl && supabaseKey) {
    try {
      const apiUrl = `${supabaseUrl.replace(/\/$/, '')}/rest/v1/live_rooms?id=eq.${encodeURIComponent(roomId)}&select=title,host_name,cover_url,viewer_count&limit=1`;
      const r = await fetch(apiUrl, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
      });
      if (r.ok) {
        const rows = (await r.json()) as Array<{
          title?: string;
          host_name?: string;
          cover_url?: string;
          viewer_count?: number;
        }>;
        const room = rows[0];
        if (room?.title) {
          title = `🎙️ مباشر: ${room.title} | موج لايف`;
          const listeners = typeof room.viewer_count === 'number' ? room.viewer_count : 1;
          description = `بضيافة ${room.host_name || 'نجم موج لايف'} · ${listeners.toLocaleString('en-US')} مستمع الآن. اضغط للدخول إلى الغرفة الصوتية مباشرة!`;
          if (room.cover_url && /^https?:\/\//i.test(room.cover_url)) {
            imageUrl = room.cover_url;
          } else if (room.cover_url && room.cover_url.startsWith('/')) {
            imageUrl = `${origin}${room.cover_url}`;
          }
        }
      }
    } catch {
      // Fall back cleanly to default brand card
    }
  }

  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeImg = escapeHtml(imageUrl);
  const safeShareUrl = escapeHtml(shareUrl);
  const safeTargetUrl = escapeHtml(targetUrl);

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300');
  res.status(200).send(`<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <link rel="canonical" href="${safeShareUrl}" />

    <meta property="og:type" content="website" />
    <meta property="og:locale" content="ar_AR" />
    <meta property="og:site_name" content="موج لايف — Mawj Live" />
    <meta property="og:url" content="${safeShareUrl}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:image" content="${safeImg}" />
    <meta property="og:image:secure_url" content="${safeImg}" />
    <meta property="og:image:alt" content="${safeTitle}" />

    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImg}" />

    <meta http-equiv="refresh" content="0;url=${safeTargetUrl}" />
    <style>
      body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#090A0F;color:#fff;font-family:Cairo,system-ui,sans-serif;text-align:center;padding:24px}
      .card{max-width:420px;width:100%;padding:28px;border-radius:24px;background:#11131B;border:1px solid rgba(255,255,255,.1)}
      img{width:88px;height:88px;border-radius:22px;object-fit:cover;margin-bottom:14px;border:2px solid rgba(245,158,11,.5)}
      a{display:inline-block;margin-top:16px;padding:12px 24px;border-radius:14px;background:linear-gradient(90deg,#F59E0B,#F43F5E);color:#fff;text-decoration:none;font-weight:700}
    </style>
  </head>
  <body>
    <div class="card">
      <img src="${safeImg}" alt="${safeTitle}" />
      <h1 style="font-size:18px;margin:0 0 8px">${safeTitle}</h1>
      <p style="font-size:13px;color:#CBD5E1;margin:0">${safeDesc}</p>
      <a href="${safeTargetUrl}">دخول الغرفة الآن</a>
    </div>
    <script>window.location.replace(${JSON.stringify(targetUrl)});</script>
  </body>
</html>`);
}
