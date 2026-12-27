import type { IncomingMessage, ServerResponse } from 'http';

interface Req extends IncomingMessage {
  body?: Record<string, unknown>;
}

interface GoldenIdRow {
  id: string;
  price_coins: number;
  tier: 'royal' | 'golden';
  label: string;
  active: boolean;
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function generateShortVipId(): string {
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
    // Load live Golden IDs catalog controlled from Admin Portal
    const catalogRes = await fetch(
      `${base}/rest/v1/golden_ids?select=id,price_coins,tier,label,active&order=price_coins.desc`,
      { headers: adminHeaders },
    );
    const catalogRows = catalogRes.ok ? ((await catalogRes.json()) as GoldenIdRow[]) : [];

    // Public GET: return live catalog + taken owners
    if (req.method === 'GET') {
      const idsList = catalogRows.map((r) => r.id).filter((id) => /^\d{2,6}$/.test(id));
      let takenRows: Array<{ numeric_id: string; display_name?: string }> = [];
      if (idsList.length > 0) {
        const takenRes = await fetch(
          `${base}/rest/v1/users?numeric_id=in.(${idsList.join(',')})&select=numeric_id,display_name`,
          { headers: adminHeaders },
        );
        takenRows = takenRes.ok
          ? ((await takenRes.json()) as Array<{ numeric_id: string; display_name?: string }>)
          : [];
      }
      return sendJson(res, 200, {
        items: catalogRows.map((r) => ({
          id: r.id,
          priceCoins: Number(r.price_coins),
          tier: r.tier,
          label: r.label,
          active: r.active,
        })),
        taken: takenRows.map((r) => ({ id: r.numeric_id, ownerName: r.display_name || 'عضو' })),
      });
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

    // Mode 2: Purchase a Golden / Royal ID using live Admin price
    const requestedId = String(req.body?.numericId || '').trim();
    const item = catalogRows.find((r) => r.id === requestedId && r.active);
    if (!item) {
      return sendJson(res, 400, { error: 'هذا الرقم غير متاح حالياً في متجر الأيديهات الذهبية.' });
    }
    const price = Number(item.price_coins);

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
    // Atomic conditional deduction prevents double-spend on concurrent clicks
    const patchRes = await fetch(
      `${base}/rest/v1/users?id=eq.${encodeURIComponent(uid)}&coins=gte.${price}`,
      {
        method: 'PATCH',
        headers: { ...adminHeaders, Prefer: 'return=representation' },
        body: JSON.stringify({
          coins: nextCoins,
          numeric_id: requestedId,
          updated_at: new Date().toISOString(),
        }),
      },
    );

    const updatedUsers = patchRes.ok ? ((await patchRes.json()) as Array<{ id: string }>) : [];
    if (!patchRes.ok || updatedUsers.length === 0) {
      return sendJson(res, 409, { error: 'تعذر إتمام الشراء؛ تحقق من رصيدك أو ربما حجزه عضو آخر للتو.' });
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

    // Global purchase celebration alert visible to all users
    await fetch(`${base}/rest/v1/app_notifications`, {
      method: 'POST',
      headers: { ...adminHeaders, Prefer: 'return=minimal' },
      body: JSON.stringify({
        id: `buy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        target_uid: null,
        sender_label: 'إدارة موج لايف',
        title: `🎉 اشترى ${user.display_name || 'عضو'} الرقم الذهبي ID: ${requestedId}`,
        body: `تهانينا! أصبح الرقم المميز ${requestedId} مملوكاً الآن.`,
        kind: 'purchase',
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
