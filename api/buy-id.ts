import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

const GOLDEN_ID_PRICES: Record<string, number> = {
  '7777': 12000,
  '9999': 10000,
  '8888': 9500,
  '1111': 9000,
  '5555': 7500,
  '2222': 6500,
  '1000': 5500,
  '99999': 4200,
  '77777': 3900,
  '12345': 3200,
  '50505': 2400,
  '80808': 2200,
  '10000': 1800,
};

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function generateShortVipId(): string {
  // Random 5-digit VIP ID between 20000 and 89999 (distinct from curated golden catalog)
  return String(Math.floor(20000 + Math.random() * 69999));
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
    // Public GET: return list of already-taken golden IDs
    if (req.method === 'GET') {
      const catalogIds = Object.keys(GOLDEN_ID_PRICES).join(',');
      const takenRes = await fetch(
        `${base}/rest/v1/users?numeric_id=in.(${catalogIds})&select=numeric_id,display_name`,
        { headers: adminHeaders },
      );
      const rows = takenRes.ok
        ? ((await takenRes.json()) as Array<{ numeric_id: string; display_name?: string }>)
        : [];
      return sendJson(res, 200, {
        taken: rows.map((r) => ({ id: r.numeric_id, ownerName: r.display_name || 'عضو' })),
      });
    }

    // Authenticated POST: buy golden ID or auto-assign short 5-digit VIP ID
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

    const userRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&select=id,display_name,coins,vip_tier,numeric_id&limit=1`,
      { headers: adminHeaders },
    );
    const userRows = userRes.ok
      ? ((await userRes.json()) as Array<{
          id: string;
          display_name?: string;
          coins?: number;
          vip_tier?: string;
          numeric_id?: string | null;
        }>)
      : [];
    const user = userRows[0];
    if (!user) {
      return sendJson(res, 404, { error: 'لم يتم العثور على الحساب.' });
    }

    const mode = String(req.body?.mode || 'buy');

    // Mode 1: Free Short 5-Digit ID for active VIP members
    if (mode === 'vip-assign') {
      if (!user.vip_tier || user.vip_tier === 'none') {
        return sendJson(res, 403, { error: 'هذه الميزة متاحة لمشتركي VIP فقط.' });
      }
      if (user.numeric_id && user.numeric_id.length <= 5) {
        return sendJson(res, 200, { assigned: true, numericId: user.numeric_id, alreadyShort: true });
      }
      for (let attempt = 0; attempt < 8; attempt++) {
        const candidate = generateShortVipId();
        const checkRes = await fetch(
          `${base}/rest/v1/users?numeric_id=eq.${encodeURIComponent(candidate)}&select=id&limit=1`,
          { headers: adminHeaders },
        );
        const existing = checkRes.ok ? ((await checkRes.json()) as Array<{ id: string }>) : [];
        if (existing.length === 0) {
          const patchRes = await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
            method: 'PATCH',
            headers: { ...adminHeaders, Prefer: 'return=minimal' },
            body: JSON.stringify({ numeric_id: candidate, updated_at: new Date().toISOString() }),
          });
          if (patchRes.ok) {
            return sendJson(res, 200, { assigned: true, numericId: candidate });
          }
        }
      }
      return sendJson(res, 500, { error: 'تعذر تخصيص رقم قصير الآن. حاول مجدداً.' });
    }

    // Mode 2: Purchase a Golden / Royal ID from the catalog
    const requestedId = String(req.body?.numericId || '').trim();
    const price = GOLDEN_ID_PRICES[requestedId];
    if (!price) {
      return sendJson(res, 400, { error: 'هذا الرقم غير متاح في متجر الأيديهات الذهبية.' });
    }

    if (user.numeric_id === requestedId) {
      return sendJson(res, 400, { error: 'أنت تمتلك هذا الرقم بالفعل!' });
    }

    const takenCheck = await fetch(
      `${base}/rest/v1/users?numeric_id=eq.${encodeURIComponent(requestedId)}&select=id&limit=1`,
      { headers: adminHeaders },
    );
    const takenRows = takenCheck.ok ? ((await takenCheck.json()) as Array<{ id: string }>) : [];
    if (takenRows.length > 0) {
      return sendJson(res, 409, { error: 'عذراً، تم شراء هذا الرقم من قِبل عضو آخر.' });
    }

    const currentCoins = Number(user.coins || 0);
    if (currentCoins < price) {
      return sendJson(res, 400, { error: `رصيدك غير كافٍ. المطلوب ${price.toLocaleString('en-US')} عملة.` });
    }

    const nextCoins = currentCoins - price;
    const patchRes = await fetch(`${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}`, {
      method: 'PATCH',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        coins: nextCoins,
        numeric_id: requestedId,
        updated_at: new Date().toISOString(),
      }),
    });

    if (!patchRes.ok) {
      return sendJson(res, 409, { error: 'تعذر إتمام الشراء؛ ربما حجزه عضو آخر للتو.' });
    }

    await fetch(`${base}/rest/v1/transactions`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: `gid-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        owner_id: uid,
        owner_name: user.display_name || 'عضو',
        type: 'vip',
        amount_coins: -price,
        amount_usd: 0,
        description: `شراء ID ذهبي: ${requestedId}`,
        status: 'completed',
      }),
    });

    return sendJson(res, 200, {
      purchased: true,
      numericId: requestedId,
      coins: nextCoins,
    });
  } catch {
    return sendJson(res, 500, { error: 'حدث خطأ أثناء معالجة طلب الـ ID الذهبي.' });
  }
}
