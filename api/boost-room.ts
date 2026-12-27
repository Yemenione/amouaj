import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceRoleKey) {
    return sendJson(res, 503, { error: 'إعدادات الخادم غير مكتملة.' });
  }

  const base = supabaseUrl.replace(/\/$/, '');
  const adminHeaders = {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  };

  try {
    // Load live trend settings controlled from Admin Portal
    const setRes = await fetch(
      `${base}/rest/v1/app_settings?key=eq.trend_boost&select=value&limit=1`,
      { headers: adminHeaders },
    );
    const setRows = setRes.ok
      ? ((await setRes.json()) as Array<{ value?: { priceCoins?: number; durationMinutes?: number } }>)
      : [];
    const cfg = setRows[0]?.value || {};
    const priceCoins = Math.max(50, Number(cfg.priceCoins || 500));
    const durationMinutes = Math.max(5, Number(cfg.durationMinutes || 30));

    if (req.method === 'GET') {
      return sendJson(res, 200, { priceCoins, durationMinutes });
    }

    // Authenticated POST
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return sendJson(res, 401, { error: 'يلزم تسجيل الدخول.' });
    }
    const accessToken = authHeader.slice(7).trim();
    const authRes = await fetch(`${base}/auth/v1/user`, {
      headers: { apikey: serviceRoleKey, Authorization: `Bearer ${accessToken}` },
    });
    if (!authRes.ok) {
      return sendJson(res, 401, { error: 'انتهت الجلسة. سجّل الدخول مجدداً.' });
    }
    const authUser = (await authRes.json()) as { id?: string };
    const uid = authUser.id;
    if (!uid) {
      return sendJson(res, 401, { error: 'تعذر التحقق من هوية الحساب.' });
    }

    const roomId = String(req.body?.roomId || '').trim();
    if (!roomId) {
      return sendJson(res, 400, { error: 'معرّف الغرفة مطلوب.' });
    }

    const mode = String(req.body?.mode || 'buy');

    // Mode 1: Admin free custom-duration trend boost / remove
    if (mode === 'admin-boost') {
      const adminCheck = await fetch(
        `${base}/rest/v1/app_admins?user_id=eq.${encodeURIComponent(uid)}&select=user_id&limit=1`,
        { headers: adminHeaders },
      );
      const adminRows = adminCheck.ok ? ((await adminCheck.json()) as Array<{ user_id: string }>) : [];
      if (adminRows.length === 0) {
        return sendJson(res, 403, { error: 'هذه الصلاحية للمدير فقط.' });
      }
      const minutes = Math.max(0, Math.floor(Number(req.body?.minutes ?? durationMinutes)));
      const trendingUntil = minutes > 0 ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
      await fetch(`${base}/rest/v1/live_rooms?id=eq.${encodeURIComponent(roomId)}`, {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=minimal' },
        body: JSON.stringify({
          trending_until: trendingUntil,
          is_featured: minutes > 0,
          updated_at: new Date().toISOString(),
        }),
      });
      return sendJson(res, 200, { boosted: true, trendingUntil, minutes });
    }

    // Mode 2: Paid 30-min (or admin-configured duration) Trend Boost
    const userRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,display_name,coins&limit=1`,
      { headers: adminHeaders },
    );
    const userRows = userRes.ok
      ? ((await userRes.json()) as Array<{ id: string; display_name?: string; coins?: number }>)
      : [];
    const user = userRows[0];
    if (!user) {
      return sendJson(res, 404, { error: 'لم يتم العثور على الحساب.' });
    }

    const currentCoins = Number(user.coins || 0);
    if (currentCoins < priceCoins) {
      return sendJson(res, 400, {
        error: `رصيدك غير كافٍ. المطلوب ${priceCoins.toLocaleString('en-US')} عملة لرفع الغرفة ترند.`,
      });
    }

    const roomRes = await fetch(
      `${base}/rest/v1/live_rooms?id=eq.${encodeURIComponent(roomId)}&select=id,title,trending_until&limit=1`,
      { headers: adminHeaders },
    );
    const roomRows = roomRes.ok
      ? ((await roomRes.json()) as Array<{ id: string; title?: string; trending_until?: string | null }>)
      : [];
    const room = roomRows[0];
    if (!room) {
      return sendJson(res, 404, { error: 'الغرفة غير موجودة.' });
    }

    const existingMs = room.trending_until ? Date.parse(room.trending_until) : 0;
    const baseMs = existingMs > Date.now() ? existingMs : Date.now();
    const trendingUntil = new Date(baseMs + durationMinutes * 60_000).toISOString();
    const nextCoins = currentCoins - priceCoins;

    // Atomic conditional deduction prevents double-spend on concurrent requests
    const coinRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&coins=gte.${priceCoins}`,
      {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({ coins: nextCoins, updated_at: new Date().toISOString() }),
      },
    );
    const updatedCoins = coinRes.ok ? ((await coinRes.json()) as Array<{ id: string }>) : [];
    if (!coinRes.ok || updatedCoins.length === 0) {
      return sendJson(res, 409, { error: 'رصيدك غير كافٍ أو تم تنفيذ طلب مشابه للتو.' });
    }

    await fetch(`${base}/rest/v1/live_rooms?id=eq.${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        trending_until: trendingUntil,
        is_featured: true,
        updated_at: new Date().toISOString(),
      }),
    });

    await fetch(`${base}/rest/v1/transactions`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: `trend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        owner_id: uid,
        owner_name: user.display_name || 'عضو',
        type: 'vip',
        amount_coins: -priceCoins,
        amount_usd: 0,
        description: `رفع غرفة ترند (${durationMinutes} دقيقة): ${room.title || roomId}`,
        status: 'completed',
      }),
    });

    // Global live broadcast announcement visible to all users (warm, inviting — no raw "trend" wording)
    await fetch(`${base}/rest/v1/app_notifications`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: `trd-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        target_uid: null,
        sender_label: 'إدارة موج لايف',
        title: `🎙️ ${user.display_name || 'عضو'} يبث الآن في «${room.title || 'مجلس صوتي'}»`,
        body: `مجلسه الصوتي مباشر الآن — انضم وشاركه الأجواء والدردشة لمدة ${durationMinutes} دقيقة! ✨`,
        kind: 'trend',
      }),
    });

    return sendJson(res, 200, {
      boosted: true,
      trendingUntil,
      durationMinutes,
      priceCoins,
      coins: nextCoins,
    });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء رفع الغرفة ترند.' });
  }
}
